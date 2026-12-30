/**
 * Acerto mensal com uma pessoa (ex.: "Mãe"): o que entrou e saiu do dinheiro dela em um mês e
 * quanto devolver a ela (ou cobrar dela) para fechar esse mês. Os acertos ficam no mês que fecham.
 */
import { addMonths, compareMonths, monthLabel, type MonthKey } from "./month";
import { personTotals, settlementFor, type StatementItem } from "./person-statement";

export type MonthClosing = {
  /** Entradas e saídas do mês, sem os acertos. */
  incomeCents: number;
  expenseCents: number;
  /** Só o que já foi recebido / pago. */
  receivedCents: number;
  paidCents: number;
  /** Acertos já registrados no mês: positivo = ela devolveu; negativo = repassamos a ela. */
  settledCents: number;
  /** Quanto fica com a gente quando tudo do mês acontecer (positivo = devolver; negativo = cobrar). */
  expectedCents: number;
  /** O mesmo, só com o que já aconteceu: é o valor do acerto agora. */
  doneCents: number;
  /** Entradas e saídas do mês ainda em aberto. */
  openCount: number;
  /** Tem algum lançamento no mês (acertos inclusive). */
  hasItems: boolean;
};

export function monthClosing(items: StatementItem[]): MonthClosing {
  const t = personTotals(items);
  return {
    incomeCents: t.incomeCents,
    expenseCents: t.expenseCents,
    receivedCents: t.incomeDoneCents,
    paidCents: t.expenseDoneCents,
    settledCents: t.settlementsCents,
    expectedCents: t.balanceCents,
    doneCents: t.doneBalanceCents,
    openCount: items.filter((i) => !i.isSettlement && i.status !== "PAID").length,
    hasItems: items.length > 0,
  };
}

/**
 * Quando avisar do acerto de um mês: tudo dele já aconteceu, ou o mês já passou, e ainda sobra
 * (ou falta) dinheiro dela. Mês futuro nunca avisa.
 */
export function settlementNotice(
  items: StatementItem[],
  month: MonthKey,
  currentMonth: MonthKey,
): { type: "INCOME" | "EXPENSE"; amountCents: number } | null {
  if (compareMonths(month, currentMonth) > 0) return null;
  const c = monthClosing(items);
  if (c.doneCents === 0) return null;
  if (c.openCount > 0 && compareMonths(month, currentMonth) === 0) return null;
  return settlementFor(c.doneCents);
}

/** "janeiro de 2027" */
export function monthName(month: MonthKey): string {
  const label = monthLabel(month);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

/**
 * Passar para o mês seguinte o que ela ficou devendo: um acerto que fecha este mês e outro que
 * desconta no próximo. Nenhum dinheiro se move, e os dois se anulam no total.
 */
export function carryPair(month: MonthKey, amountCents: number) {
  const next = addMonths(month, 1);
  return [
    { month, type: "INCOME" as const, amountCents, description: `Falta passada para ${monthName(next)}` },
    { month: next, type: "EXPENSE" as const, amountCents, description: `Falta vinda de ${monthName(month)}` },
  ];
}
