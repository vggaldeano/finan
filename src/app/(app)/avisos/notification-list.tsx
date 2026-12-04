"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { IconClock, IconPencil } from "@/components/icons";
import { Empty, Message } from "@/components/ui";
import type { MonthKey } from "@/lib/month";
import { markAllRead, markRead } from "./actions";

type Item = {
  id: string;
  type: "DUE" | "CHANGE";
  title: string;
  detail: string | null;
  month: MonthKey | null;
  when: string;
  read: boolean;
};

export function NotificationList({ items, newest, emptyText }: { items: Item[]; newest: string | null; emptyText: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const hasUnread = items.some((i) => !i.read);

  function open(item: Item) {
    setError(null);
    startTransition(async () => {
      if (!item.read) {
        const r = await markRead({ id: item.id });
        if (!r.ok) return setError(r.error);
      }
      if (item.month) router.push(`/mes/${item.month}`);
    });
  }

  function readAll() {
    setError(null);
    startTransition(async () => {
      const r = await markAllRead({ upTo: newest });
      if (!r.ok) setError(r.error);
    });
  }

  if (items.length === 0) return <Empty>{emptyText}</Empty>;

  return (
    <div>
      {hasUnread ? (
        <div className="mb-1 flex justify-end">
          <button onClick={readAll} disabled={pending} className="h-11 px-2 text-sm font-semibold text-brand disabled:opacity-60">
            Marcar todas como lidas
          </button>
        </div>
      ) : null}
      {error ? (
        <div className="mb-3">
          <Message>{error}</Message>
        </div>
      ) : null}
      <ul className="card rows overflow-hidden">
        {items.map((n) => {
          const Icon = n.type === "DUE" ? IconClock : IconPencil;
          return (
            <li key={n.id}>
              <button onClick={() => open(n)} disabled={pending} className="flex w-full items-start gap-3 px-4 py-3.5 text-left">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                    n.type === "DUE" ? "bg-warning-soft text-warning" : "bg-info-soft text-info"
                  }`}
                >
                  <Icon width={20} height={20} />
                  <span className="sr-only">{n.type === "DUE" ? "Conta a vencer." : "Alteração."}</span>
                </span>
                <span className="min-w-0 flex-1">
                  {n.read ? null : <span className="sr-only">Não lida. </span>}
                  <span className={`block break-words ${n.read ? "text-ink-2" : "font-semibold"}`}>{n.title}</span>
                  {n.detail ? <span className="mt-0.5 block text-sm break-words whitespace-pre-line text-ink-2">{n.detail}</span> : null}
                  <span className="mt-1 block text-xs text-ink-3">{n.when}</span>
                </span>
                {n.read ? null : <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-brand" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
