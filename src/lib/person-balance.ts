import "server-only";
import { db } from "./db";
import { toCents } from "./money";
import { monthToDate, type MonthKey } from "./month";
import { personTotals } from "./person-statement";

/** Saldo já realizado da pessoa: o que entrou e saiu de fato, acertos incluídos. Com `before`, só os meses anteriores a ele. */
export async function personDoneBalance(householdId: string, personId: string, before?: MonthKey): Promise<number> {
  const rows = await db.transaction.groupBy({
    by: ["type", "isSettlement"],
    where: { householdId, ownerId: personId, status: "PAID", ...(before ? { month: { lt: monthToDate(before) } } : {}) },
    _sum: { amount: true },
  });
  return personTotals(
    rows.map((r) => ({ type: r.type, status: "PAID", isSettlement: r.isSettlement, amountCents: toCents(r._sum.amount) })),
  ).doneBalanceCents;
}
