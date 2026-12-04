"use client";

import { useState, useTransition } from "react";
import { IconWallet } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Field, Segmented } from "@/components/ui";
import type { OpeningBalance } from "@/lib/balance";
import { formatBRL } from "@/lib/money";
import { monthShortLabel, type MonthKey } from "@/lib/month";
import { saveOpeningBalance } from "./actions";
import { SettingRow } from "./setting-row";

type Props = { opening: OpeningBalance | null; currentMonth: MonthKey };

export function OpeningBalanceSetting(props: Props) {
  const [open, setOpen] = useState(false);
  const { opening } = props;
  return (
    <div className="card">
      <SettingRow
        icon={<IconWallet width={20} height={20} />}
        title="Saldo acumulado"
        hint={
          opening ? (
            <>
              Desde {monthShortLabel(opening.startMonth)}, começando com <span className="whitespace-nowrap">{formatBRL(opening.cents)}</span>
            </>
          ) : (
            "Soma todo o histórico"
          )
        }
        onClick={() => setOpen(true)}
      />
      {open ? <OpeningBalanceSheet {...props} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function OpeningBalanceSheet({ opening, currentMonth, onClose }: Props & { onClose: () => void }) {
  const [month, setMonth] = useState(opening?.startMonth ?? currentMonth);
  const [amount, setAmount] = useState(opening ? (Math.abs(opening.cents) / 100).toFixed(2).replace(".", ",") : "");
  const [sign, setSign] = useState<"+" | "-">((opening?.cents ?? 0) < 0 ? "-" : "+");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(input: { month: string; amount: string; negative: boolean } | null) {
    setError(null);
    startTransition(async () => {
      const r = await saveOpeningBalance(input);
      if (r.ok) onClose();
      else setError(r.error);
    });
  }

  return (
    <Sheet
      title="Saldo acumulado"
      onClose={onClose}
      onSubmit={() => save({ month, amount, negative: sign === "-" })}
      error={error}
      footer={
        <button type="submit" disabled={pending} className="btn-primary flex-1">
          {pending ? "Salvando…" : "Salvar"}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-3">
          Escolha o mês em que a conta recomeça e o saldo que havia antes dos lançamentos dele. Vale para toda a família, e nenhum
          lançamento é apagado.
        </p>
        <Field label="A partir de">
          <input type="month" className="field" value={month} onChange={(e) => setMonth(e.target.value)} placeholder="AAAA-MM" required />
        </Field>
        <Field label="Saldo inicial (R$)">
          <input
            className="field tabular"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d,.]/g, ""))}
            placeholder="0,00"
            autoComplete="off"
          />
        </Field>
        <Segmented
          label="O saldo inicial era"
          value={sign}
          onChange={setSign}
          options={[
            ["+", "Positivo"],
            ["-", "Negativo"],
          ]}
        />
        {opening ? (
          <button type="button" disabled={pending} onClick={() => save(null)} className="h-11 font-medium text-brand">
            Voltar a somar todo o histórico
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
