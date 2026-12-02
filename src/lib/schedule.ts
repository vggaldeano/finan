import { addMonths, compareMonths, monthRange, type MonthKey } from "./month";

export type InstallmentDraft = { month: MonthKey; number: number; amountCents: number };

/**
 * Parcelas de um parcelamento: parcela 1 em `startMonth`, uma por mês.
 * O valor total é dividido igualmente; a diferença de centavos vai para a 1ª parcela.
 * Se `installmentCents` for informado, todas as parcelas usam esse valor.
 */
export function buildInstallments(opts: {
  startMonth: MonthKey;
  total: number;
  installmentCents?: number;
  totalCents?: number;
}): InstallmentDraft[] {
  const { startMonth, total } = opts;
  if (!Number.isInteger(total) || total < 1) throw new Error("Número de parcelas inválido");
  let base: number;
  let remainder = 0;
  if (opts.installmentCents !== undefined) {
    base = opts.installmentCents;
  } else if (opts.totalCents !== undefined) {
    base = Math.floor(opts.totalCents / total);
    remainder = opts.totalCents - base * total;
  } else {
    throw new Error("Informe o valor da parcela ou o valor total");
  }
  return Array.from({ length: total }, (_, i) => ({
    month: addMonths(startMonth, i),
    number: i + 1,
    amountCents: base + (i === 0 ? remainder : 0),
  }));
}

/**
 * Meses em que uma recorrência deve ter lançamento, dentro da janela [from, to].
 */
export function recurrenceMonths(
  rule: { startMonth: MonthKey; endMonth?: MonthKey | null },
  from: MonthKey,
  to: MonthKey,
): MonthKey[] {
  const start = compareMonths(rule.startMonth, from) > 0 ? rule.startMonth : from;
  const end = rule.endMonth && compareMonths(rule.endMonth, to) < 0 ? rule.endMonth : to;
  if (compareMonths(start, end) > 0) return [];
  return monthRange(start, end);
}

/** Quantos meses à frente as recorrências são geradas. */
export const RECURRENCE_HORIZON_MONTHS = 12;
