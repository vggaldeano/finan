"use client";

import { useState, useTransition } from "react";
import { formatBRL } from "@/lib/money";
import { monthShortLabel, type MonthKey } from "@/lib/month";
import { endRecurrence, updateRecurrence } from "./actions";

export type RuleItem = {
  id: string;
  type: "INCOME" | "EXPENSE";
  description: string;
  amountCents: number;
  dueDay: number | null;
  paymentMethodId: string | null;
  paymentMethodName: string | null;
  startMonth: MonthKey;
  endMonth: MonthKey | null;
};

export function RuleList({
  rules,
  paymentMethods,
  emptyText,
}: {
  rules: RuleItem[];
  paymentMethods: { id: string; name: string }[];
  emptyText: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (rules.length === 0) return <p className="card px-4 py-6 text-center text-sm text-ink-3">{emptyText}</p>;
  return (
    <ul className="card divide-y divide-border">
      {rules.map((r) => (
        <li key={r.id}>
          <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${r.type === "INCOME" ? "bg-positive" : "bg-negative"}`}
              aria-label={r.type === "INCOME" ? "Receita" : "Despesa"}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{r.description}</p>
              <p className="text-xs text-ink-3">
                {r.dueDay ? `dia ${r.dueDay} · ` : ""}
                {r.paymentMethodName ? `${r.paymentMethodName} · ` : ""}
                desde {monthShortLabel(r.startMonth)}
                {r.endMonth ? ` até ${monthShortLabel(r.endMonth)}` : ""}
              </p>
            </div>
            <span className="tabular shrink-0 font-semibold">{formatBRL(r.amountCents)}</span>
          </button>
          {open === r.id ? <RuleEditor rule={r} paymentMethods={paymentMethods} onDone={() => setOpen(null)} /> : null}
        </li>
      ))}
    </ul>
  );
}

function RuleEditor({
  rule,
  paymentMethods,
  onDone,
}: {
  rule: RuleItem;
  paymentMethods: { id: string; name: string }[];
  onDone: () => void;
}) {
  const [description, setDescription] = useState(rule.description);
  const [amount, setAmount] = useState((rule.amountCents / 100).toFixed(2).replace(".", ","));
  const [dueDay, setDueDay] = useState(rule.dueDay ? String(rule.dueDay) : "");
  const [paymentMethodId, setPaymentMethodId] = useState(rule.paymentMethodId ?? "");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setError(null);
    startTransition(async () => {
      const r = await updateRecurrence({
        id: rule.id,
        description,
        amount,
        dueDay: dueDay ? Number(dueDay) : null,
        paymentMethodId: paymentMethodId || null,
      });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }
  function end() {
    startTransition(async () => {
      const r = await endRecurrence({ id: rule.id });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  return (
    <div className="flex flex-col gap-3 bg-surface-2 px-4 py-4">
      <input className="field" value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Descrição" />
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <input
          className="field tabular"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d,.]/g, ""))}
          aria-label="Valor"
        />
        <input
          className="field tabular"
          inputMode="numeric"
          value={dueDay}
          placeholder="Dia"
          onChange={(e) => setDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
          aria-label="Dia"
        />
      </div>
      <select className="field" value={paymentMethodId} onChange={(e) => setPaymentMethodId(e.target.value)} aria-label="Conta ou cartão">
        <option value="">— nenhum —</option>
        {paymentMethods.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <p className="text-xs text-ink-3">As mudanças valem do mês atual em diante (o que já foi pago não muda).</p>
      {error ? <p className="text-sm text-negative">{error}</p> : null}
      <div className="flex gap-2">
        <button onClick={save} disabled={pending} className="btn-primary h-11 flex-1">
          Salvar
        </button>
        {confirmEnd ? (
          <button onClick={end} disabled={pending} className="h-11 flex-1 rounded-xl bg-negative font-semibold text-white">
            Confirmar
          </button>
        ) : (
          <button onClick={() => setConfirmEnd(true)} className="btn-secondary h-11 flex-1 text-negative">
            Encerrar
          </button>
        )}
      </div>
    </div>
  );
}
