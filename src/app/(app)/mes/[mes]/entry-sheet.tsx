"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { IconX } from "@/components/icons";
import type { EntryView, TxStatus, TxType } from "@/lib/finance";
import { monthLabel, type MonthKey } from "@/lib/month";
import { createEntry, deleteEntry, updateEntry } from "../../entry-actions";

export type PaymentOption = { id: string; name: string };

type Props = {
  entry: EntryView | null;
  defaultType: TxType;
  month: MonthKey;
  paymentMethods: PaymentOption[];
  onClose: () => void;
};

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function EntrySheet({ entry, defaultType, month, paymentMethods, onClose }: Props) {
  const editing = entry !== null;
  const [type, setType] = useState<TxType>(entry?.type ?? defaultType);
  const [description, setDescription] = useState(entry?.description ?? "");
  const [amount, setAmount] = useState(entry ? centsToInput(entry.amountCents) : "");
  const [dueDay, setDueDay] = useState(entry?.dueDay ? String(entry.dueDay) : "");
  const [paymentMethodId, setPaymentMethodId] = useState(entry?.paymentMethodId ?? "");
  const [status, setStatus] = useState<TxStatus>(entry?.status ?? "PENDING");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [mode, setMode] = useState<"single" | "installments" | "recurring">("single");
  const [installments, setInstallments] = useState("2");
  const [recurrenceEnd, setRecurrenceEnd] = useState("");
  const [scope, setScope] = useState<"this" | "future">("this");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const firstField = useRef<HTMLInputElement>(null);

  const series = entry?.recurrenceRuleId ? "recurring" : entry?.installment ? "installments" : null;

  useEffect(() => {
    if (!editing) firstField.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [editing, onClose]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const common = {
      type,
      description,
      amount,
      dueDay: dueDay ? Number(dueDay) : null,
      paymentMethodId: paymentMethodId || null,
      status,
      notes: notes || null,
    };
    startTransition(async () => {
      const r = editing
        ? await updateEntry({ ...common, id: entry.id, scope })
        : await createEntry({
            ...common,
            month,
            mode,
            installments: mode === "installments" ? Number(installments) : undefined,
            recurrenceEnd: mode === "recurring" && recurrenceEnd ? recurrenceEnd : null,
          });
      if (r.ok) onClose();
      else setError(r.error);
    });
  }

  function remove() {
    if (!entry) return;
    startTransition(async () => {
      const r = await deleteEntry({ id: entry.id, scope });
      if (r.ok) onClose();
      else setError(r.error);
    });
  }

  const statusLabels: Record<TxStatus, string> =
    type === "INCOME"
      ? { PENDING: "A receber", SCHEDULED: "Agendado", PAID: "Recebido" }
      : { PENDING: "A pagar", SCHEDULED: "Agendado", PAID: "Pago" };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="entry-title">
      <button className="absolute inset-0 bg-black/40" aria-label="Fechar" onClick={onClose} tabIndex={-1} />
      <form
        onSubmit={submit}
        className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="entry-title" className="text-lg font-semibold">
            {editing ? "Editar lançamento" : "Novo lançamento"}
          </h2>
          <button type="button" onClick={onClose} className="btn-ghost h-10 w-10 p-0" aria-label="Fechar">
            <IconX />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 rounded-xl bg-surface-2 p-1">
          {(["EXPENSE", "INCOME"] as const).map((t) => (
            <button
              type="button"
              key={t}
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={`h-10 rounded-lg text-sm font-medium ${
                type === t ? (t === "EXPENSE" ? "bg-negative text-white" : "bg-positive text-white") : "text-ink-3"
              }`}
            >
              {t === "EXPENSE" ? "Despesa" : "Receita"}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-ink-2">Descrição</span>
            <input
              ref={firstField}
              className="field"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={120}
              required
              placeholder={type === "EXPENSE" ? "Ex.: Energia" : "Ex.: Salário"}
            />
          </label>

          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium text-ink-2">
                {mode === "installments" && !editing ? "Valor da parcela (R$)" : "Valor (R$)"}
              </span>
              <input
                className="field tabular"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d,.]/g, ""))}
                placeholder="0,00"
                required
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium text-ink-2">Dia</span>
              <input
                className="field tabular"
                inputMode="numeric"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))}
                placeholder="—"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-ink-2">Conta / cartão</span>
            <select className="field" value={paymentMethodId} onChange={(e) => setPaymentMethodId(e.target.value)}>
              <option value="">— nenhum —</option>
              {paymentMethods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <fieldset>
            <legend className="mb-1 text-sm font-medium text-ink-2">Situação</legend>
            <div className="grid grid-cols-3 gap-2">
              {(["PENDING", "SCHEDULED", "PAID"] as const).map((st) => (
                <button
                  type="button"
                  key={st}
                  onClick={() => setStatus(st)}
                  aria-pressed={status === st}
                  className={`h-10 rounded-xl border text-sm font-medium ${
                    status === st ? "border-brand bg-brand-soft text-brand" : "border-border text-ink-2"
                  }`}
                >
                  {statusLabels[st]}
                </button>
              ))}
            </div>
          </fieldset>

          {!editing ? (
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-ink-2">Repetição</legend>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["single", "Só este mês"],
                    ["installments", "Parcelado"],
                    ["recurring", "Todo mês"],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setMode(m)}
                    aria-pressed={mode === m}
                    className={`h-10 rounded-xl border text-sm font-medium ${
                      mode === m ? "border-brand bg-brand-soft text-brand" : "border-border text-ink-2"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {mode === "installments" ? (
                <label className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-sm text-ink-2">Número de parcelas (começa em {monthLabel(month)})</span>
                  <input
                    className="field tabular w-20 text-center"
                    inputMode="numeric"
                    value={installments}
                    onChange={(e) => setInstallments(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  />
                </label>
              ) : null}
              {mode === "recurring" ? (
                <label className="mt-3 flex flex-col gap-1">
                  <span className="text-sm text-ink-2">Até (opcional — vazio = sem fim)</span>
                  <input
                    type="month"
                    className="field"
                    value={recurrenceEnd}
                    min={month}
                    onChange={(e) => setRecurrenceEnd(e.target.value)}
                  />
                </label>
              ) : null}
            </fieldset>
          ) : null}

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium text-ink-2">Observação</span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
          </label>

          {editing && series ? (
            <fieldset className="rounded-xl bg-surface-2 p-3">
              <legend className="sr-only">Aplicar a</legend>
              <p className="mb-2 text-sm text-ink-2">
                {series === "recurring" ? "Lançamento fixo." : `Parcela ${entry.installment?.number}/${entry.installment?.total}.`} Aplicar
                alterações a:
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["this", "Só este"],
                    ["future", series === "recurring" ? "Este e os próximos" : "Esta e as próximas"],
                  ] as const
                ).map(([sc, label]) => (
                  <button
                    type="button"
                    key={sc}
                    onClick={() => setScope(sc)}
                    aria-pressed={scope === sc}
                    className={`h-10 rounded-xl border text-sm font-medium ${
                      scope === sc ? "border-brand bg-surface text-brand" : "border-border text-ink-2"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-lg bg-negative-soft px-3 py-2 text-sm text-negative">
              {error}
            </p>
          ) : null}

          <button type="submit" disabled={pending} className="btn-primary mt-1 h-12 text-base">
            {pending ? "Salvando…" : "Salvar"}
          </button>

          {editing ? (
            confirmDelete ? (
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirmDelete(false)} className="btn-secondary h-11 flex-1">
                  Cancelar
                </button>
                <button type="button" disabled={pending} onClick={remove} className="h-11 flex-1 rounded-xl bg-negative font-semibold text-white">
                  {series && scope === "future" ? "Excluir este e próximos" : "Excluir"}
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="h-11 text-sm font-medium text-negative">
                Excluir lançamento
              </button>
            )
          ) : null}
        </div>
      </form>
    </div>
  );
}
