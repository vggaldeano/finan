"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { Sheet } from "@/components/sheet";
import { Field } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { settlePerson } from "../actions";

type Props = {
  personId: string;
  personName: string;
  /** EXPENSE = repasse para a pessoa; INCOME = reembolso dela. */
  type: "INCOME" | "EXPENSE";
  amountCents: number;
  paymentMethods: { id: string; name: string }[];
};

/** Botão "Registrar acerto" e a folha que grava o repasse ou o reembolso. */
export function SettleButton({ personId, personName, type, amountCents, paymentMethods }: Props) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState((amountCents / 100).toFixed(2).replace(".", ","));
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const repasse = type === "EXPENSE";

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const r = await settlePerson({ personId, amount, paymentMethodId: paymentMethodId || null });
        if (r.ok) setOpen(false);
        else setError(r.error);
      } catch (err) {
        unstable_rethrow(err);
        setError("Não foi possível salvar. Verifique a conexão e tente de novo.");
      }
    });
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="btn-primary w-full">
        Registrar acerto
      </button>
      {open ? (
        <Sheet
          title={repasse ? `Transferir para ${personName}` : `Receber de ${personName}`}
          onClose={() => setOpen(false)}
          onSubmit={save}
          error={error}
          footer={
            <button type="submit" disabled={pending} className="btn-primary flex-1">
              {pending ? "Salvando…" : "Registrar acerto"}
            </button>
          }
        >
          <div className="flex flex-col gap-4">
            <p className="text-sm text-ink-2">
              {repasse
                ? `Grava, já pago hoje, o repasse do dinheiro de ${personName} que estava com você. O saldo dela volta a zero.`
                : `Grava, já recebido hoje, o que ${personName} te devolveu. O saldo dela volta a zero.`}{" "}
              Para um acerto parcial, diminua o valor (até {formatBRL(amountCents)}).
            </p>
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
            <Field label={repasse ? "Saiu de qual conta" : "Entrou em qual conta"}>
              <select className="field" value={paymentMethodId} onChange={(e) => setPaymentMethodId(e.target.value)}>
                <option value="">Nenhuma</option>
                {paymentMethods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
