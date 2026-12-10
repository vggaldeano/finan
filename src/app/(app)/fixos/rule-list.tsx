"use client";

import { useState, useTransition } from "react";
import { IconChevronRight } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Field, Segmented } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { monthShortLabel, type MonthKey } from "@/lib/month";
import type { Person } from "@/lib/owner";
import { endRecurrence, updateRecurrence } from "./actions";

export type RuleItem = {
  id: string;
  type: "INCOME" | "EXPENSE";
  description: string;
  amountCents: number;
  dueDay: number | null;
  paymentMethodId: string | null;
  paymentMethodName: string | null;
  ownerId: string | null;
  ownerName: string | null;
  startMonth: MonthKey;
  endMonth: MonthKey | null;
};

/** Selo com o nome da pessoa (ex.: "Mãe") em lançamentos que não são nossos. */
export function OwnerBadge({ name }: { name: string }) {
  return <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-2">{name}</span>;
}

export function RuleList({
  rules,
  paymentMethods,
  people,
}: {
  rules: RuleItem[];
  paymentMethods: { id: string; name: string }[];
  people: Person[];
}) {
  const [editing, setEditing] = useState<RuleItem | null>(null);
  return (
    <>
      <ul className="card rows overflow-hidden">
        {rules.map((r) => (
          <li key={r.id}>
            <button onClick={() => setEditing(r)} aria-haspopup="dialog" className="row">
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-medium">{r.description}</span>
                  {r.ownerName ? <OwnerBadge name={r.ownerName} /> : null}
                </span>
                <span className="block truncate text-sm text-ink-3">
                  {[r.dueDay ? `dia ${r.dueDay}` : null, r.endMonth ? `até ${monthShortLabel(r.endMonth)}` : null, r.paymentMethodName]
                    .filter(Boolean)
                    .join(" · ") || "sem dia definido"}
                </span>
              </span>
              <span className={`tabular shrink-0 font-semibold tracking-tight ${r.type === "INCOME" ? "text-positive" : ""}`}>
                {formatBRL(r.amountCents)}
              </span>
              <IconChevronRight width={18} height={18} className="-mr-1 shrink-0 text-ink-3" />
            </button>
          </li>
        ))}
      </ul>
      {editing ? <RuleEditor rule={editing} paymentMethods={paymentMethods} people={people} onDone={() => setEditing(null)} /> : null}
    </>
  );
}

function RuleEditor({
  rule,
  paymentMethods,
  people,
  onDone,
}: {
  rule: RuleItem;
  paymentMethods: { id: string; name: string }[];
  people: Person[];
  onDone: () => void;
}) {
  const [description, setDescription] = useState(rule.description);
  const [amount, setAmount] = useState((rule.amountCents / 100).toFixed(2).replace(".", ","));
  const [dueDay, setDueDay] = useState(rule.dueDay ? String(rule.dueDay) : "");
  const [paymentMethodId, setPaymentMethodId] = useState(rule.paymentMethodId ?? "");
  const [ownerId, setOwnerId] = useState(rule.ownerId ?? "");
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
        ownerId: ownerId || null,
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
    <Sheet
      title="Editar lançamento fixo"
      onClose={onDone}
      onSubmit={save}
      error={error}
      footer={
        confirmEnd ? (
          <>
            <button type="button" onClick={() => setConfirmEnd(false)} className="btn-secondary flex-1">
              Cancelar
            </button>
            <button type="button" onClick={end} disabled={pending} className="btn-danger flex-1">
              Encerrar
            </button>
          </>
        ) : (
          <button type="submit" disabled={pending} className="btn-primary flex-1">
            {pending ? "Salvando…" : "Salvar"}
          </button>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-3">
          Todo mês desde {monthShortLabel(rule.startMonth)}. As mudanças valem do mês atual em diante; o que já foi pago não muda.
        </p>
        <Field label="Descrição">
          <input className="field" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} required autoComplete="off" />
        </Field>
        <div className="grid grid-cols-[1fr_5.5rem] gap-3">
          <Field label="Valor (R$)">
            <input
              className="field tabular"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d,.]/g, ""))}
              autoComplete="off"
              required
            />
          </Field>
          <Field label="Dia">
            <input
              className="field tabular text-center"
              inputMode="numeric"
              value={dueDay}
              placeholder="—"
              onChange={(e) => setDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
              autoComplete="off"
            />
          </Field>
        </div>
        {people.length > 0 ? (
          <Segmented
            label="De quem"
            value={ownerId}
            onChange={setOwnerId}
            options={[["", "Nosso"], ...people.map((p): [string, string] => [p.id, p.name])]}
          />
        ) : null}
        <Field label="Conta ou cartão">
          <select className="field" value={paymentMethodId} onChange={(e) => setPaymentMethodId(e.target.value)}>
            <option value="">Nenhum</option>
            {paymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        {confirmEnd ? null : (
          <button type="button" onClick={() => setConfirmEnd(true)} className="h-11 font-medium text-negative">
            Encerrar este lançamento fixo
          </button>
        )}
      </div>
    </Sheet>
  );
}
