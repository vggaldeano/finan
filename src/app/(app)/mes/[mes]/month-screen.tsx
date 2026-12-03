"use client";

import Link from "next/link";
import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { IconCheck, IconChevronLeft, IconChevronRight, IconClock, IconPencil, IconPlus } from "@/components/icons";
import type { EntryView, MonthView, TxStatus } from "@/lib/finance";
import { formatBRL } from "@/lib/money";
import { addMonths, compareMonths, monthLabel, monthShortLabel, type MonthKey } from "@/lib/month";
import { setEntryStatus } from "../../entry-actions";
import { EntrySheet, type PaymentOption } from "./entry-sheet";

type Props = { view: MonthView; paymentMethods: PaymentOption[]; currentMonth: MonthKey; today: number };
type Toast = { id: string; text: string; undoStatus: TxStatus } | null;

export function MonthScreen({ view, paymentMethods, currentMonth, today }: Props) {
  const [tab, setTab] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [sheet, setSheet] = useState<{ entry: EntryView | null } | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // mostra a mudança na hora; quando o servidor responde, vale o dado real
  const [entries, applyStatus] = useOptimistic(
    view.entries,
    (state, change: { id: string; status: TxStatus }) =>
      state.map((e) => (e.id === change.id ? { ...e, status: change.status } : e)),
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  const s = useMemo(() => {
    let income = 0, expense = 0, paid = 0, received = 0;
    for (const e of entries) {
      if (e.type === "INCOME") {
        income += e.amountCents;
        if (e.status === "PAID") received += e.amountCents;
      } else {
        expense += e.amountCents;
        if (e.status === "PAID") paid += e.amountCents;
      }
    }
    return { income, expense, paid, received, balance: income - expense };
  }, [entries]);

  const list = entries.filter((e) => e.type === tab);
  const isPastMonth = compareMonths(view.month, currentMonth) < 0;
  const isCurrentMonth = view.month === currentMonth;

  function changeStatus(e: EntryView, next: TxStatus) {
    const previous = e.status;
    setError(null);
    startTransition(async () => {
      applyStatus({ id: e.id, status: next });
      const r = await setEntryStatus({ id: e.id, status: next });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setToast({
        id: e.id,
        text: next === "PAID" ? (e.type === "INCOME" ? "Marcado como recebido" : "Marcado como pago") : "Marcado como pendente",
        undoStatus: previous,
      });
    });
  }

  function undo() {
    if (!toast) return;
    const { id, undoStatus } = toast;
    setToast(null);
    startTransition(async () => {
      applyStatus({ id, status: undoStatus });
      await setEntryStatus({ id, status: undoStatus });
    });
  }

  return (
    <div>
      <header className="mb-4 flex items-center justify-between">
        <Link href={`/mes/${addMonths(view.month, -1)}`} className="btn-ghost h-11 w-11 p-0" aria-label="Mês anterior">
          <IconChevronLeft />
        </Link>
        <div className="text-center">
          <h1 className="text-lg font-semibold">{monthLabel(view.month)}</h1>
          {!isCurrentMonth ? (
            <Link href={`/mes/${currentMonth}`} className="text-xs font-medium text-brand">
              Ir para o mês atual
            </Link>
          ) : null}
        </div>
        <Link href={`/mes/${addMonths(view.month, 1)}`} className="btn-ghost h-11 w-11 p-0" aria-label="Próximo mês">
          <IconChevronRight />
        </Link>
      </header>

      <section className="card mb-3 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-3">Saldo do mês</p>
        <p className={`tabular mt-1 text-3xl font-semibold ${s.balance < 0 ? "text-negative" : "text-ink-1"}`}>
          {formatBRL(s.balance)}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-positive-soft p-3">
            <p className="text-xs font-medium text-positive">Receitas</p>
            <p className="tabular mt-0.5 font-semibold">{formatBRL(s.income)}</p>
          </div>
          <div className="rounded-xl bg-negative-soft p-3">
            <p className="text-xs font-medium text-negative">Despesas</p>
            <p className="tabular mt-0.5 font-semibold">{formatBRL(s.expense)}</p>
          </div>
        </div>
        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs text-ink-3">
            <span>
              Pago <span className="tabular font-medium text-ink-2">{formatBRL(s.paid)}</span>
            </span>
            <span>
              A pagar <span className="tabular font-medium text-ink-2">{formatBRL(s.expense - s.paid)}</span>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{ width: `${s.expense > 0 ? Math.min(100, (s.paid / s.expense) * 100) : 0}%` }}
            />
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm">
          <span className="text-ink-3">Saldo acumulado</span>
          <span className={`tabular font-semibold ${view.previousBalanceCents + s.balance < 0 ? "text-negative" : ""}`}>
            {formatBRL(view.previousBalanceCents + s.balance)}
          </span>
        </div>
        {view.opening ? (
          <p className="mt-1 text-xs text-ink-3">
            desde {monthShortLabel(view.opening.startMonth)}, com saldo inicial de {formatBRL(view.opening.cents)}
          </p>
        ) : null}
      </section>

      <div className="mb-3 grid grid-cols-2 rounded-xl bg-surface-2 p-1" role="tablist">
        {(["EXPENSE", "INCOME"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`h-10 rounded-lg text-sm font-medium transition ${
              tab === t ? "bg-surface text-ink-1 shadow-sm" : "text-ink-3"
            }`}
          >
            {t === "EXPENSE" ? "Despesas" : "Receitas"} ({entries.filter((e) => e.type === t).length})
          </button>
        ))}
      </div>

      {error ? <p className="mb-3 rounded-lg bg-negative-soft px-3 py-2 text-sm text-negative">{error}</p> : null}

      {list.length === 0 ? (
        <p className="card px-4 py-10 text-center text-sm text-ink-3">
          Nenhuma {tab === "EXPENSE" ? "despesa" : "receita"} neste mês. Toque em + para lançar.
        </p>
      ) : (
        <ul className="card divide-y divide-border overflow-hidden">
          {list.map((e) => {
            const done = e.status === "PAID";
            const overdue =
              !done && (isPastMonth || (isCurrentMonth && e.dueDay !== null && e.dueDay < today));
            const dueToday = !done && isCurrentMonth && e.dueDay === today;
            return (
              <li key={e.id} className="flex items-center gap-3 px-3 py-3">
                <button
                  onClick={() => changeStatus(e, done ? "PENDING" : "PAID")}
                  aria-label={done ? `Marcar ${e.description} como pendente` : `Marcar ${e.description} como pago`}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition ${
                    done
                      ? "border-brand bg-brand text-white"
                      : e.status === "SCHEDULED"
                        ? "border-info text-info"
                        : "border-border text-transparent"
                  }`}
                >
                  {e.status === "SCHEDULED" && !done ? <IconClock width={18} height={18} /> : <IconCheck width={18} height={18} />}
                </button>
                <button onClick={() => setSheet({ entry: e })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-medium ${done ? "text-ink-3" : ""}`}>{e.description}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
                      {e.dueDay ? <span>dia {e.dueDay}</span> : null}
                      {e.installment ? (
                        <span className="chip bg-surface-2 text-ink-2">
                          {e.installment.number}/{e.installment.total}
                        </span>
                      ) : null}
                      {e.recurrenceRuleId ? <span className="chip bg-surface-2 text-ink-2">fixo</span> : null}
                      {e.paymentMethodName ? <span className="truncate">{e.paymentMethodName}</span> : null}
                      {overdue ? <span className="chip bg-negative-soft text-negative">vencida</span> : null}
                      {dueToday ? <span className="chip bg-warning-soft text-warning">vence hoje</span> : null}
                      {e.status === "SCHEDULED" ? <span className="chip bg-info-soft text-info">agendado</span> : null}
                    </div>
                  </div>
                  <span className={`tabular shrink-0 font-semibold ${done ? "text-ink-3" : ""}`}>
                    {formatBRL(e.amountCents)}
                  </span>
                  <span className="shrink-0 text-ink-3">
                    <span className="sr-only">Editar</span>
                    <IconPencil width={16} height={16} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <button
        onClick={() => setSheet({ entry: null })}
        className="btn-primary fixed right-[max(1rem,calc(50vw-14rem+1rem))] bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 h-14 w-14 rounded-full p-0 shadow-lg"
        aria-label="Novo lançamento"
      >
        <IconPlus width={26} height={26} />
      </button>

      {toast ? (
        <div className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-sm items-center justify-between rounded-xl bg-ink-1 px-4 py-3 text-sm text-bg shadow-lg">
          <span>{toast.text}</span>
          <button onClick={undo} className="font-semibold text-brand-soft underline-offset-2 hover:underline">
            Desfazer
          </button>
        </div>
      ) : null}

      {sheet ? (
        <EntrySheet
          entry={sheet.entry}
          defaultType={tab}
          month={view.month}
          paymentMethods={paymentMethods}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}
