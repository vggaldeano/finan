import { db } from "@/lib/db";
import { ensureRecurrences, recurrenceHorizon } from "@/lib/finance";
import { currentMonthKey, dateToMonthKey, monthToDate } from "@/lib/month";
import { notificationCutoff, syncDueNotifications } from "@/lib/notifications";
import { pushConfig, sendPush } from "@/lib/push";
import { bearerMatches, duePayload } from "@/lib/push-policy";
import { billDates, dueWhen } from "@/lib/reminders";

/** Rotina diária (cron das 8h): cria os avisos do sino, envia aos celulares e limpa os antigos. */
export async function POST(request: Request) {
  if (!bearerMatches(request.headers.get("authorization"), process.env.CRON_SECRET ?? "")) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const now = new Date();
  const dates = billDates(now);
  const todayDate = new Date(`${dates.today}T00:00:00Z`);
  let sent = 0;
  let failed = 0;

  for (const { id: householdId } of await db.household.findMany({ select: { id: true } })) {
    await ensureRecurrences(householdId, recurrenceHorizon(currentMonthKey(now)));
    await syncDueNotifications(householdId, now);
    if (!pushConfig()) continue;

    const rows = await db.transaction.findMany({
      where: { householdId, type: "EXPENSE", status: "PENDING", month: { in: dates.months.map(monthToDate) } },
      select: { type: true, status: true, description: true, month: true, dueDay: true },
      orderBy: [{ month: "asc" }, { dueDay: "asc" }],
    });
    const names = { today: [] as string[], tomorrow: [] as string[] };
    for (const t of rows) {
      const when = dueWhen({ ...t, month: dateToMonthKey(t.month) }, dates);
      if (when) names[when].push(t.description);
    }
    // acertos de pessoas que apareceram no sino nas últimas 24h; o título não leva valores
    const settlements = await db.notification.findMany({
      where: { householdId, type: "SETTLEMENT", readAt: null, createdAt: { gte: new Date(now.getTime() - 864e5) } },
      select: { title: true },
      distinct: ["title"],
      orderBy: { title: "asc" },
    });
    const payload = duePayload(
      names.today,
      names.tomorrow,
      settlements.map((n) => n.title),
    );
    if (!payload) continue;

    const targets = await db.pushSubscription.findMany({
      where: { notifyDue: true, session: { expiresAt: { gt: now }, user: { memberships: { some: { householdId } } } } },
    });
    for (const t of targets) {
      // só quem conseguir marcar o dia envia: chamadas repetidas não duplicam o aviso
      const claim = await db.pushSubscription.updateMany({
        where: { id: t.id, OR: [{ lastNotifiedOn: null }, { lastNotifiedOn: { lt: todayDate } }] },
        data: { lastNotifiedOn: todayDate },
      });
      if (claim.count === 0) continue;
      if (await sendPush(t, payload)) sent++;
      else {
        failed++;
        // libera para uma nova chamada no mesmo dia tentar de novo
        await db.pushSubscription.updateMany({ where: { id: t.id }, data: { lastNotifiedOn: t.lastNotifiedOn } });
      }
    }
  }
  await db.notification.deleteMany({ where: { createdAt: { lt: notificationCutoff(now) } } });
  return Response.json({ ok: true, sent, failed }, { headers: { "Cache-Control": "no-store" } });
}
