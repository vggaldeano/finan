import Link from "next/link";
import { formatBRL } from "@/lib/money";
import { MONTH_NAMES, parseMonthKey, type MonthKey } from "@/lib/month";
import type { MonthClosing } from "@/lib/person-month";

type Props = { personId: string; personName: string; month: MonthKey; closing: MonthClosing; future: boolean };

/**
 * Topo do bloco escuro na tela do mês de uma pessoa: quanto devolver a ela (ou cobrar dela) para
 * fechar o mês. Com algo em aberto, mostra o previsto e o que já aconteceu.
 */
export function PersonClosingHead({ personName, month, closing: c, future }: Props) {
  const final = c.openCount === 0 && !future;
  const value = final ? c.doneCents : c.expectedCents;
  const verb = value > 0 ? `devolver para ${personName}` : `cobrar de ${personName}`;
  const happened = c.receivedCents > 0 || c.paidCents > 0 || c.settledCents !== 0;
  return (
    <>
      <h2 className="text-sm text-hero-ink-2">
        Acerto de {MONTH_NAMES[parseMonthKey(month).month - 1].toLowerCase()} · {personName}
      </h2>
      {!c.hasItems ? (
        <p className="mt-1 text-2xl font-semibold tracking-tight">Nada de {personName} neste mês</p>
      ) : value === 0 ? (
        <p className="mt-1 text-4xl font-semibold tracking-tight">{final ? "Mês acertado" : "Previsto: zerado"}</p>
      ) : (
        <>
          <p className="mt-1 font-medium first-letter:uppercase">{final ? verb : `previsto: ${verb}`}</p>
          <p className={`tabular text-4xl font-semibold tracking-tight ${value < 0 ? "text-hero-negative" : ""}`}>{formatBRL(Math.abs(value))}</p>
        </>
      )}
      {c.hasItems && !final && happened ? (
        <p className="tabular mt-1 text-sm text-hero-ink-2">
          Até agora: recebido {formatBRL(c.receivedCents)}, pago {formatBRL(c.paidCents)}
          {c.settledCents !== 0 ? `, acertado ${formatBRL(Math.abs(c.settledCents))}` : ""}
        </p>
      ) : null}
    </>
  );
}

/** Rodapé do bloco: o que ficou sem acerto nos meses anteriores e o extrato. */
export function PersonClosingFoot({ personId, personName, previousDoneCents }: { personId: string; personName: string; previousDoneCents: number | null }) {
  return (
    <div className="mt-4 border-t border-hero-2 pt-3.5 text-sm">
      {previousDoneCents ? (
        <div className="flex justify-between gap-3">
          <span className="text-hero-ink-2">Meses anteriores</span>
          <span className={`tabular text-right font-semibold ${previousDoneCents < 0 ? "text-hero-negative" : ""}`}>
            {previousDoneCents > 0 ? "devolver" : "cobrar"} {formatBRL(Math.abs(previousDoneCents))}
          </span>
        </div>
      ) : null}
      <Link href={`/pessoas/${personId}`} className="mt-1 inline-flex h-9 items-center font-semibold text-hero-accent">
        Extrato de {personName}, mês a mês
      </Link>
    </div>
  );
}
