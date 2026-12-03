import { compareMonths, type MonthKey } from "./month";

export type BalanceItem = {
  month: MonthKey;
  type: "INCOME" | "EXPENSE";
  status: "PENDING" | "SCHEDULED" | "PAID";
  amountCents: number;
};

export type MonthSummary = {
  incomeCents: number;
  receivedCents: number;
  expenseCents: number;
  paidCents: number;
  /** Despesas ainda não pagas (pendentes + agendadas). */
  toPayCents: number;
  /** Receitas - despesas do mês (o "SALDO" da planilha). */
  balanceCents: number;
};

export function summarize(items: Iterable<BalanceItem>): MonthSummary {
  const s: MonthSummary = {
    incomeCents: 0,
    receivedCents: 0,
    expenseCents: 0,
    paidCents: 0,
    toPayCents: 0,
    balanceCents: 0,
  };
  for (const it of items) {
    if (it.type === "INCOME") {
      s.incomeCents += it.amountCents;
      if (it.status === "PAID") s.receivedCents += it.amountCents;
    } else {
      s.expenseCents += it.amountCents;
      if (it.status === "PAID") s.paidCents += it.amountCents;
      else s.toPayCents += it.amountCents;
    }
  }
  s.balanceCents = s.incomeCents - s.expenseCents;
  return s;
}

/** Recomeço do saldo acumulado: `cents` é o saldo no começo de `startMonth`. */
export type OpeningBalance = { startMonth: MonthKey; cents: number };

/** O recomeço só vale do mês escolhido em diante; antes dele, o histórico soma como sempre. */
export function openingFor(month: MonthKey, opening: OpeningBalance | null): OpeningBalance | null {
  return opening && compareMonths(month, opening.startMonth) >= 0 ? opening : null;
}

/**
 * Saldo acumulado até `month` (inclusive) = soma dos saldos de todos os meses até ele.
 * Equivale ao "Saldo Anterior" da planilha somado ao saldo do mês.
 */
export function accumulatedBalance(
  monthlyBalances: { month: MonthKey; balanceCents: number }[],
  month: MonthKey,
  opening: OpeningBalance | null = null,
): number {
  const base = openingFor(month, opening);
  return monthlyBalances
    .filter((m) => compareMonths(m.month, month) <= 0 && (!base || compareMonths(m.month, base.startMonth) >= 0))
    .reduce((acc, m) => acc + m.balanceCents, base?.cents ?? 0);
}
