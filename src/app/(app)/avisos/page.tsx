import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { dateToMonthKey } from "@/lib/month";
import { NOTIFICATION_DAYS, notificationCutoff, settlementKeyParts, syncDueNotifications } from "@/lib/notifications";
import { NotificationList } from "./notification-list";

export const metadata: Metadata = { title: "Notificações" };

const LIMIT = 200;

/** Aonde o aviso leva: o mês; no de acerto, o mês já filtrado pela pessoa. */
function notificationHref(type: string, month: Date | null, dedupeKey: string | null): string | null {
  const person = type === "SETTLEMENT" ? settlementKeyParts(dedupeKey) : null;
  if (person) return `/mes/${person.month}?de=${person.personId}`;
  return month ? `/mes/${dateToMonthKey(month)}` : null;
}

export default async function NotificationsPage({ searchParams }: PageProps<"/avisos">) {
  const user = await requireUser();
  const onlyUnread = (await searchParams).filtro === "nao-lidas";
  await syncDueNotifications(user.householdId);
  const rows = await db.notification.findMany({
    where: {
      userId: user.id,
      householdId: user.householdId,
      createdAt: { gte: notificationCutoff() },
      ...(onlyUnread ? { readAt: null } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: LIMIT,
  });
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

  return (
    <div className="lg:max-w-2xl">
      <PageHeader title="Notificações" />
      <nav aria-label="Filtro" className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-surface p-1">
        {[
          { href: "/avisos", label: "Todas", active: !onlyUnread },
          { href: "/avisos?filtro=nao-lidas", label: "Não lidas", active: onlyUnread },
        ].map((f) => (
          <Link
            key={f.href}
            href={f.href}
            aria-current={f.active ? "page" : undefined}
            className={`flex h-11 items-center justify-center rounded-xl text-sm font-medium transition-colors ${
              f.active ? "bg-brand text-on-brand" : "text-ink-2"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      <NotificationList
        items={rows.map((n) => ({
          id: n.id,
          type: n.type,
          title: n.title,
          detail: n.detail,
          href: notificationHref(n.type, n.month, n.dedupeKey),
          when: fmt.format(n.createdAt),
          read: n.readAt !== null,
        }))}
        newest={rows[0]?.createdAt.toISOString() ?? null}
        emptyText={onlyUnread ? "Nenhuma notificação não lida." : "Nenhuma notificação ainda."}
      />
      <p className="mt-3 text-center text-xs text-ink-3">As notificações ficam aqui por {NOTIFICATION_DAYS} dias.</p>
    </div>
  );
}
