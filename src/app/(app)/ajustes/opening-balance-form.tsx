"use client";

import { useState, useTransition } from "react";
import type { OpeningBalance } from "@/lib/balance";
import { formatBRL } from "@/lib/money";
import { monthLabel, type MonthKey } from "@/lib/month";
import { saveOpeningBalance } from "./actions";

export function OpeningBalanceForm({ opening, currentMonth }: { opening: OpeningBalance | null; currentMonth: MonthKey }) {
  const [month, setMonth] = useState(opening?.startMonth ?? currentMonth);
  const [amount, setAmount] = useState(opening ? (Math.abs(opening.cents) / 100).toFixed(2).replace(".", ",") : "");
  const [negative, setNegative] = useState((opening?.cents ?? 0) < 0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function save(input: { month: string; amount: string; negative: boolean } | null) {
    setMsg(null);
    startTransition(async () => {
      const r = await saveOpeningBalance(input);
      setMsg(r.ok ? { ok: true, text: input ? "Saldo inicial salvo." : "O saldo voltou a somar todo o histórico." } : { ok: false, text: r.error });
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({ month, amount, negative });
      }}
      className="card flex flex-col gap-3 p-4"
    >
      <p className="text-sm text-ink-2">
        {opening ? (
          <>
            Recomeça em {monthLabel(opening.startMonth)} com{" "}
            <span className="whitespace-nowrap">{formatBRL(opening.cents)}</span>.
          </>
        ) : (
          "Hoje soma todo o histórico. Para recomeçar, escolha o mês e o saldo inicial."
        )}
      </p>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-ink-2">A partir de</span>
        <input type="month" className="field" value={month} onChange={(e) => setMonth(e.target.value)} placeholder="AAAA-MM" required />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-ink-2">Saldo inicial (R$)</span>
        <input
          className="field tabular"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d,.]/g, ""))}
          placeholder="0,00"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: "Positivo", value: false },
          { label: "Negativo", value: true },
        ].map((o) => (
          <button
            type="button"
            key={o.label}
            onClick={() => setNegative(o.value)}
            aria-pressed={negative === o.value}
            className={`h-10 rounded-xl border text-sm font-medium ${
              negative === o.value ? "border-brand bg-brand-soft text-brand" : "border-border text-ink-2"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-3">
        É o saldo no começo do mês, antes dos lançamentos dele. Vale para toda a família, e nenhum lançamento é apagado.
      </p>
      {msg ? <p role="status" className={`text-sm ${msg.ok ? "text-positive" : "text-negative"}`}>{msg.text}</p> : null}
      <button type="submit" disabled={pending} className="btn-primary h-11">
        Salvar
      </button>
      {opening ? (
        <button type="button" disabled={pending} onClick={() => save(null)} className="btn-secondary h-11">
          Voltar a somar todo o histórico
        </button>
      ) : null}
    </form>
  );
}
