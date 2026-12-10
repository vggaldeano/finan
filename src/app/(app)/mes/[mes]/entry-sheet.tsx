"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { Sheet } from "@/components/sheet";
import { Field, Segmented } from "@/components/ui";
import type { EntryView, TxStatus, TxType } from "@/lib/finance";
import { formatBRL, toCents } from "@/lib/money";
import { addMonths, monthLabel, type MonthKey } from "@/lib/month";
import type { Person } from "@/lib/owner";
import { createEntry, deleteEntry, updateEntry, type ActionResult } from "../../entry-actions";

export type PaymentOption = { id: string; name: string };

type Props = {
  entry: EntryView | null;
  defaultType: TxType;
  /** Novo lançamento aberto de dentro de uma conta/cartão já vem com ela. */
  defaultPaymentMethodId?: string | null;
  /** Pessoas de fora da família; sem nenhuma, o campo "De quem" não aparece. */
  people?: Person[];
  /** Novo lançamento aberto na visão de uma pessoa já vem com ela. */
  defaultOwnerId?: string | null;
  month: MonthKey;
  paymentMethods: PaymentOption[];
  onClose: () => void;
};

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** "R$ 1.200,00" para 12 parcelas de 100, ou null enquanto os campos não formam um valor. */
function totalOf(amount: string, installments: string): string | null {
  try {
    const cents = toCents(amount) * Number(installments);
    return cents > 0 ? formatBRL(cents) : null;
  } catch {
    return null;
  }
}

/** Meses oferecidos no lançamento: dois antes e doze depois do mês aberto. */
function monthOptions(month: MonthKey): MonthKey[] {
  return Array.from({ length: 15 }, (_, i) => addMonths(month, i - 2));
}

export function EntrySheet({ entry, defaultType, defaultPaymentMethodId, people = [], defaultOwnerId, month, paymentMethods, onClose }: Props) {
  const editing = entry !== null;
  const [type, setType] = useState<TxType>(entry?.type ?? defaultType);
  const [description, setDescription] = useState(entry?.description ?? "");
  const [amount, setAmount] = useState(entry ? centsToInput(entry.amountCents) : "");
  const [dueDay, setDueDay] = useState(entry?.dueDay ? String(entry.dueDay) : "");
  const [paymentMethodId, setPaymentMethodId] = useState(entry ? (entry.paymentMethodId ?? "") : (defaultPaymentMethodId ?? ""));
  const [ownerId, setOwnerId] = useState(entry ? (entry.ownerId ?? "") : (defaultOwnerId ?? ""));
  const [status, setStatus] = useState<TxStatus>(entry?.status ?? "PENDING");
  const [entryMonth, setEntryMonth] = useState<MonthKey>(month);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [mode, setMode] = useState<"single" | "installments" | "recurring">("single");
  const [installments, setInstallments] = useState("2");
  const [recurrenceEnd, setRecurrenceEnd] = useState("");
  const [scope, setScope] = useState<"this" | "future">("this");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const series = entry?.recurrenceRuleId ? "recurring" : entry?.installment ? "installments" : null;

  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await action();
        if (r.ok) onClose();
        else setError(r.error);
      } catch (err) {
        unstable_rethrow(err);
        setError("Não foi possível salvar. Verifique a conexão e tente de novo.");
      }
    });
  }

  function submit() {
    const common = {
      type,
      description,
      amount,
      dueDay: dueDay ? Number(dueDay) : null,
      paymentMethodId: paymentMethodId || null,
      ownerId: ownerId || null,
      status,
      notes: notes || null,
    };
    run(() =>
      editing
        ? updateEntry({ ...common, id: entry.id, scope })
        : createEntry({
            ...common,
            month: entryMonth,
            mode,
            installments: mode === "installments" ? Number(installments) : undefined,
            recurrenceEnd: mode === "recurring" && recurrenceEnd ? recurrenceEnd : null,
          }),
    );
  }

  function remove() {
    if (entry) run(() => deleteEntry({ id: entry.id, scope }));
  }

  const installmentTotal = mode === "installments" ? totalOf(amount, installments) : null;
  const statusOptions: [TxStatus, string][] =
    type === "INCOME"
      ? [["PENDING", "A receber"], ["SCHEDULED", "Agendado"], ["PAID", "Recebido"]]
      : [["PENDING", "A pagar"], ["SCHEDULED", "Agendado"], ["PAID", "Pago"]];

  return (
    <Sheet
      title={editing ? "Editar lançamento" : "Novo lançamento"}
      onClose={onClose}
      onSubmit={submit}
      error={error}
      footer={
        confirmDelete ? (
          <>
            <button type="button" onClick={() => setConfirmDelete(false)} className="btn-secondary flex-1">
              Cancelar
            </button>
            <button type="button" disabled={pending} onClick={remove} className="btn-danger flex-1">
              {scope === "future" ? "Excluir este e próximos" : "Excluir"}
            </button>
          </>
        ) : (
          <button type="submit" disabled={pending} className="btn-primary flex-1">
            {pending ? "Salvando…" : editing && scope === "future" ? "Salvar este e próximos" : "Salvar"}
          </button>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <Segmented
          label="Tipo"
          hideLabel
          value={type}
          onChange={setType}
          options={[
            ["EXPENSE", "Despesa"],
            ["INCOME", "Receita"],
          ]}
        />

        {editing ? (
          <div className="flex flex-col gap-1.5">
            <Segmented
              label={
                series === "recurring"
                  ? "Lançamento fixo: aplicar a"
                  : series === "installments"
                    ? `Parcela ${entry.installment?.number} de ${entry.installment?.total}: aplicar a`
                    : "Aplicar a"
              }
              value={scope}
              onChange={setScope}
              options={[
                ["this", series === "installments" ? "Só esta" : "Só este"],
                ["future", series === "installments" ? "Esta e as próximas" : "Este e os próximos"],
              ]}
            />
            {scope === "future" && !series ? (
              <p className="text-xs text-ink-3">
                Vale para os lançamentos com a mesma descrição nos meses seguintes, exceto os já pagos. Os meses anteriores não mudam.
              </p>
            ) : null}
          </div>
        ) : null}

        <label className="flex flex-col items-center py-2">
          <span className="text-sm text-ink-3">{mode === "installments" ? "Valor de cada parcela" : "Valor"}</span>
          <span className="flex max-w-full items-baseline gap-2 text-4xl font-semibold tracking-tight">
            <span className="text-2xl font-medium text-ink-3">R$</span>
            <input
              data-autofocus={editing ? undefined : true}
              className="min-w-0 border-b-2 border-transparent bg-transparent outline-none placeholder:text-ink-3/60 focus:border-brand"
              style={{ width: `${Math.max(4, amount.length) + 0.5}ch` }}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d,.]/g, ""))}
              maxLength={14}
              placeholder="0,00"
              autoComplete="off"
              required
            />
          </span>
        </label>

        <Field label="Descrição">
          <input
            className="field"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={120}
            required
            autoComplete="off"
            enterKeyHint="done"
            placeholder={type === "EXPENSE" ? "Ex.: Energia" : "Ex.: Salário"}
          />
        </Field>

        <div className="grid grid-cols-[5.5rem_1fr] gap-3">
          <Field label={type === "EXPENSE" ? "Vence dia" : "Entra dia"}>
            <input
              className="field tabular text-center"
              inputMode="numeric"
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
              autoComplete="off"
              placeholder="—"
            />
          </Field>
          <Field label="Mês">
            <select
              className="field"
              value={entryMonth}
              onChange={(e) => setEntryMonth(e.target.value)}
              disabled={editing}
            >
              {monthOptions(month).map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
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

        <Segmented label="Situação" value={status} onChange={setStatus} options={statusOptions} />

        {!editing ? (
          <div className="flex flex-col gap-3">
            <Segmented
              label="Repetição"
              value={mode}
              onChange={setMode}
              options={[
                ["single", "Só este mês"],
                ["installments", "Parcelado"],
                ["recurring", "Todo mês"],
              ]}
            />
            {mode === "installments" ? (
              <label className="flex items-center justify-between gap-3">
                <span className="text-sm text-ink-2">
                  Número de parcelas, a partir de {monthLabel(entryMonth)}
                  {installmentTotal ? <span className="tabular block text-ink-3">Total de {installmentTotal}</span> : null}
                </span>
                <input
                  className="field tabular w-20 shrink-0 text-center"
                  inputMode="numeric"
                  value={installments}
                  onChange={(e) => setInstallments(e.target.value.replace(/\D/g, "").slice(0, 3))}
                />
              </label>
            ) : null}
            {mode === "recurring" ? (
              <Field label="Até quando (vazio = sem fim)">
                <input type="month" className="field" value={recurrenceEnd} min={entryMonth} onChange={(e) => setRecurrenceEnd(e.target.value)} />
              </Field>
            ) : null}
          </div>
        ) : null}

        <Field label="Observação">
          <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} autoComplete="off" placeholder="Opcional" />
        </Field>

        {editing && !confirmDelete ? (
          <button type="button" onClick={() => setConfirmDelete(true)} className="h-11 font-medium text-negative">
            Excluir lançamento
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
