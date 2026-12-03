"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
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

  if (items.length === 0) return <p className="card px-4 py-10 text-center text-sm text-ink-3">{emptyText}</p>;

  return (
    <div>
      {hasUnread ? (
        <div className="mb-2 flex justify-end">
          <button onClick={readAll} disabled={pending} className="btn-ghost h-10 text-sm text-brand disabled:opacity-60">
            Marcar todas como lidas
          </button>
        </div>
      ) : null}
      {error ? <p role="alert" className="mb-3 rounded-lg bg-negative-soft px-3 py-2 text-sm text-negative">{error}</p> : null}
      <ul className="card divide-y divide-border overflow-hidden">
        {items.map((n) => (
          <li key={n.id}>
            <button
              onClick={() => open(n)}
              disabled={pending}
              className={`flex w-full items-start gap-3 px-4 py-3 text-left ${n.read ? "" : "bg-brand-soft"}`}
            >
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-brand"}`} aria-hidden />
              <span className="min-w-0 flex-1">
                {n.read ? null : <span className="sr-only">Não lida. </span>}
                <span className={`block break-words ${n.read ? "text-ink-2" : "font-semibold"}`}>{n.title}</span>
                {n.detail ? <span className="mt-0.5 block text-sm break-words whitespace-pre-line text-ink-2">{n.detail}</span> : null}
                <span className="mt-1 flex items-center gap-2 text-xs text-ink-3">
                  <span className={`chip ${n.type === "DUE" ? "bg-warning-soft text-warning" : "bg-info-soft text-info"}`}>
                    {n.type === "DUE" ? "conta a vencer" : "alteração"}
                  </span>
                  {n.when}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
