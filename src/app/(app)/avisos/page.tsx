import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { dateToMonthKey } from "@/lib/month";
import { NOTIFICATION_DAYS, notificationCutoff, syncDueNotifications } from "@/lib/notifications";
import { NotificationList } from "./notification-list";

export const metadata: Metadata = { title: "Notificações" };

const LIMIT = 200;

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
    <div>
      <h1 className="mb-3 text-xl font-semibold">Notificações</h1>
      <nav aria-label="Filtro" className="mb-3 flex gap-2">
        {[
          { href: "/avisos", label: "Todas", active: !onlyUnread },
          { href: "/avisos?filtro=nao-lidas", label: "Não lidas", active: onlyUnread },
        ].map((f) => (
          <Link
            key={f.href}
            href={f.href}
            aria-current={f.active ? "page" : undefined}
            className={`h-9 rounded-full border px-3.5 text-sm leading-9 font-medium ${
              f.active ? "border-brand bg-brand-soft text-brand" : "border-border text-ink-2"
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
          month: n.month ? dateToMonthKey(n.month) : null,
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
