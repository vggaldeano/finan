"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { Sheet } from "@/components/sheet";
import { Field } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { addMonths, type MonthKey } from "@/lib/month";
import { monthName } from "@/lib/person-month";
import { settlePerson } from "../actions";

type Mode = "repasse" | "reembolso" | "carry";

type Props = {
  personId: string;
  personName: string;
  month: MonthKey;
  /** Saldo do mês só com o que já aconteceu: positivo = devolver a ela; negativo = cobrar dela. */
  doneCents: number;
  /** Entradas e saídas do mês ainda em aberto: o acerto agora não as considera. */
  openCount: number;
  paymentMethods: { id: string; name: string }[];
};

/** Botões do acerto do mês: devolver (sobrou), ou cobrar / passar para o mês seguinte (faltou). */
export function SettleActions({ personId, personName, month, doneCents, openCount, paymentMethods }: Props) {
  const [mode, setMode] = useState<Mode | null>(null);
  if (doneCents === 0) return null;
  const next = monthName(addMonths(month, 1)).replace(/ de \d+$/, "");
  return (
    <>
      {doneCents > 0 ? (
        <button type="button" onClick={() => setMode("repasse")} aria-haspopup="dialog" className="btn-primary w-full">
          Devolver para {personName}
        </button>
      ) : (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => setMode("reembolso")} aria-haspopup="dialog" className="btn-primary w-full">
            Cobrar de {personName}
          </button>
          <button type="button" onClick={() => setMode("carry")} aria-haspopup="dialog" className="btn-secondary w-full bg-surface">
            Passar para {next}
          </button>
        </div>
      )}
      {mode ? (
        <SettleSheet
          mode={mode}
          personId={personId}
          personName={personName}
          month={month}
          amountCents={Math.abs(doneCents)}
          openCount={openCount}
          paymentMethods={paymentMethods}
          onClose={() => setMode(null)}
        />
      ) : null}
    </>
  );
}

function SettleSheet({
  mode,
  personId,
  personName,
  month,
  amountCents,
  openCount,
  paymentMethods,
  onClose,
}: Omit<Props, "doneCents"> & { mode: Mode; amountCents: number; onClose: () => void }) {
  const [amount, setAmount] = useState((amountCents / 100).toFixed(2).replace(".", ","));
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const label = monthName(month);
  const nextLabel = monthName(addMonths(month, 1));

  const text = {
    repasse: {
      title: `Devolver para ${personName}`,
      body: `Grava, já pago hoje, o repasse de ${label}. O mês fica acertado.`,
      account: "Saiu de qual conta",
      submit: "Registrar repasse",
    },
    reembolso: {
      title: `Receber de ${personName}`,
      body: `Use quando ${personName} te devolver o que faltou em ${label}. Grava como recebido hoje, e o mês fica acertado.`,
      account: "Entrou em qual conta",
      submit: "Registrar recebimento",
    },
    carry: {
      title: `Passar para ${nextLabel.replace(/ de \d+$/, "")}`,
      body: `A falta de ${formatBRL(amountCents)} de ${label} fica acertada agora e sai do que sobrar em ${nextLabel}. Nenhum dinheiro se move.`,
      account: null,
      submit: `Passar para ${nextLabel.replace(/ de \d+$/, "")}`,
    },
  }[mode];

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const r = await settlePerson({
          personId,
          month,
          kind: mode === "carry" ? "carry" : "settle",
          amount: mode === "carry" ? (amountCents / 100).toFixed(2) : amount,
          paymentMethodId: paymentMethodId || null,
        });
        if (r.ok) onClose();
        else setError(r.error);
      } catch (err) {
        unstable_rethrow(err);
        setError("Não foi possível salvar. Verifique a conexão e tente de novo.");
      }
    });
  }

  return (
    <Sheet
      title={text.title}
      onClose={onClose}
      onSubmit={save}
      error={error}
      footer={
        <button type="submit" disabled={pending} className="btn-primary flex-1">
          {pending ? "Salvando…" : text.submit}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{text.body}</p>
        {openCount > 0 ? (
          <p className="rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning">
            {openCount === 1 ? "Ainda há 1 lançamento" : `Ainda há ${openCount} lançamentos`} de {label} em aberto. O valor considera só o
            que já foi recebido e pago; o que acontecer depois volta a aparecer no mês.
          </p>
        ) : null}
        {mode === "carry" ? (
          <p className="tabular text-3xl font-semibold tracking-tight">{formatBRL(amountCents)}</p>
        ) : (
          <>
            <Field label={`Valor (R$), até ${formatBRL(amountCents)}`}>
              <input
                className="field tabular"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d,.]/g, ""))}
                autoComplete="off"
                required
              />
            </Field>
            <Field label={text.account ?? ""}>
              <select className="field" value={paymentMethodId} onChange={(e) => setPaymentMethodId(e.target.value)}>
                <option value="">Nenhuma</option>
                {paymentMethods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>
    </Sheet>
  );
}
