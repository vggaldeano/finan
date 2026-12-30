/**
 * Extrato de uma pessoa (ex.: "Mãe") cujo dinheiro passa pelas nossas contas.
 * Receita dela = dinheiro dela que entrou aqui; despesa dela = dinheiro dela que saiu daqui.
 * O saldo é quanto do dinheiro dela está conosco: positivo = transferir para ela; negativo = cobrar dela.
 * Acertos (repasse = despesa dela; reembolso = receita dela) zeram o saldo e ficam fora de entradas/saídas.
 */
export type StatementItem = {
  type: "INCOME" | "EXPENSE";
  status: "PENDING" | "SCHEDULED" | "PAID";
  amountCents: number;
  isSettlement: boolean;
};

export type PersonTotals = {
  /** Entradas (sem acertos). */
  incomeCents: number;
  /** Saídas (sem acertos). */
  expenseCents: number;
  /** Só o que já foi recebido / pago. */
  incomeDoneCents: number;
  expenseDoneCents: number;
  /** Acertos: reembolsos dela menos repasses para ela. */
  settlementsCents: number;
  /** Saldo com tudo, previsto inclusive. */
  balanceCents: number;
  /** Saldo só do que já aconteceu: é o que vale para acertar. */
  doneBalanceCents: number;
};

export function personTotals(items: Iterable<StatementItem>): PersonTotals {
  const t: PersonTotals = {
    incomeCents: 0,
    expenseCents: 0,
    incomeDoneCents: 0,
    expenseDoneCents: 0,
    settlementsCents: 0,
    balanceCents: 0,
    doneBalanceCents: 0,
  };
  for (const it of items) {
    const sign = it.type === "INCOME" ? 1 : -1;
    const done = it.status === "PAID";
    t.balanceCents += sign * it.amountCents;
    if (done) t.doneBalanceCents += sign * it.amountCents;
    if (it.isSettlement) {
      t.settlementsCents += sign * it.amountCents;
    } else if (it.type === "INCOME") {
      t.incomeCents += it.amountCents;
      if (done) t.incomeDoneCents += it.amountCents;
    } else {
      t.expenseCents += it.amountCents;
      if (done) t.expenseDoneCents += it.amountCents;
    }
  }
  return t;
}

/** O lançamento que zera um saldo: repasse (despesa dela) se sobra, reembolso (receita dela) se falta. */
export function settlementFor(balanceCents: number): { type: "INCOME" | "EXPENSE"; amountCents: number } | null {
  if (balanceCents === 0) return null;
  return balanceCents > 0 ? { type: "EXPENSE", amountCents: balanceCents } : { type: "INCOME", amountCents: -balanceCents };
}

/** "Repasse para Mãe" / "Reembolso de Mãe"; com o mês fechado: "Repasse para Mãe, janeiro de 2027". */
export function settlementDescription(type: "INCOME" | "EXPENSE", personName: string, monthName?: string): string {
  const base = type === "EXPENSE" ? `Repasse para ${personName}` : `Reembolso de ${personName}`;
  return monthName ? `${base}, ${monthName}` : base;
}
