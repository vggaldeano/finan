import type { ParsedMonth } from "./parse";

export type MonthCheck = {
  month: string;
  incomeCents: number;
  expenseCents: number;
  okCents: number;
  sheetIncomeCents: number | null;
  sheetExpenseCents: number | null;
  sheetOkCents: number | null;
  /** Receitas e despesas batem com a planilha. */
  ok: boolean;
  problems: string[];
  notes: string[];
};

/** Compara os totais lidos linha a linha com os totais que a planilha calcula. */
export function reconcile(months: ParsedMonth[]): MonthCheck[] {
  return months.map((m) => {
    let incomeCents = 0;
    let expenseCents = 0;
    let okCents = 0;
    for (const it of m.items) {
      if (it.type === "INCOME") {
        if (it.inSheetTotal) incomeCents += it.amountCents;
      }
      else {
        expenseCents += it.amountCents;
        if (it.kStatus === "OK") okCents += it.amountCents;
      }
    }
    const problems: string[] = [];
    const notes: string[] = [];
    const cmp = (into: string[], label: string, mine: number, sheet: number | null) => {
      if (sheet === null) return;
      if (Math.abs(mine - sheet) > 1) {
        into.push(`${label}: lido ${(mine / 100).toFixed(2)} x planilha ${(sheet / 100).toFixed(2)}`);
      }
    };
    cmp(problems, "receitas", incomeCents, m.sheetTotals.incomeCents);
    cmp(problems, "despesas", expenseCents, m.sheetTotals.expenseCents);
    // O "pago" da planilha usa SUMIF com intervalos que às vezes não cobrem todas as linhas:
    // diferença aqui é informativa, não erro de leitura.
    cmp(notes, "pago (OK)", okCents, m.sheetTotals.okCents);
    return {
      notes,
      month: m.month,
      incomeCents,
      expenseCents,
      okCents,
      sheetIncomeCents: m.sheetTotals.incomeCents,
      sheetExpenseCents: m.sheetTotals.expenseCents,
      sheetOkCents: m.sheetTotals.okCents,
      ok: problems.length === 0,
      problems,
    };
  });
}
