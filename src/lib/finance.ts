import "server-only";
import { openingFor, summarize, type MonthSummary, type OpeningBalance } from "./balance";
import { db } from "./db";
import { toCents } from "./money";
import { ownerWhere, type OwnerFilter } from "./owner";
import { personDoneBalance } from "./person-balance";
import {
  addMonths,
  compareMonths,
  currentMonthKey,
  dateToMonthKey,
  monthToDate,
  type MonthKey,
} from "./month";
import { RECURRENCE_HORIZON_MONTHS, recurrenceMonths } from "./schedule";

export type TxStatus = "PENDING" | "SCHEDULED" | "PAID";
export type TxType = "INCOME" | "EXPENSE";

export type EntryView = {
  id: string;
  type: TxType;
  description: string;
  amountCents: number;
  month: MonthKey;
  dueDay: number | null;
  status: TxStatus;
  notes: string | null;
  paymentMethodId: string | null;
  paymentMethodName: string | null;
  installment: { planId: string; number: number; total: number } | null;
  recurrenceRuleId: string | null;
  /** De quem é (null = nosso). */
  ownerId: string | null;
  ownerName: string | null;
  /** Acerto com a pessoa (repasse ou reembolso). */
  isSettlement: boolean;
};

/** Mês até onde as recorrências devem existir quando se olha para `month`. */
export function recurrenceHorizon(month: MonthKey): MonthKey {
  const base = addMonths(currentMonthKey(), RECURRENCE_HORIZON_MONTHS);
  return compareMonths(month, base) > 0 ? month : base;
}

/**
 * Gera os lançamentos das recorrências até `upTo`. Cada regra lembra até onde já gerou
 * (generatedUntil), então um lançamento apagado de propósito não é recriado.
 */
export async function ensureRecurrences(householdId: string, upTo: MonthKey): Promise<void> {
  const upToDate = monthToDate(upTo);
  const rules = await db.recurrenceRule.findMany({
    where: { householdId, OR: [{ generatedUntil: null }, { generatedUntil: { lt: upToDate } }] },
  });
  for (const rule of rules) {
    const from = rule.generatedUntil ? addMonths(dateToMonthKey(rule.generatedUntil), 1) : dateToMonthKey(rule.startMonth);
    const months = recurrenceMonths(
      { startMonth: dateToMonthKey(rule.startMonth), endMonth: rule.endMonth ? dateToMonthKey(rule.endMonth) : null },
      from,
      upTo,
    );
    await db.$transaction([
      db.transaction.createMany({
        data: months.map((m) => ({
          householdId,
          type: rule.type,
          description: rule.description,
          amount: rule.amount,
          month: monthToDate(m),
          dueDay: rule.dueDay,
          paymentMethodId: rule.paymentMethodId,
          ownerId: rule.ownerId,
          recurrenceRuleId: rule.id,
        })),
        skipDuplicates: true,
      }),
      db.recurrenceRule.update({ where: { id: rule.id }, data: { generatedUntil: upToDate } }),
    ]);
  }
}

export type MonthView = {
  month: MonthKey;
  entries: EntryView[];
  summary: MonthSummary;
  /** Saldo no começo deste mês (o "Saldo Anterior"), já com o saldo inicial, se houver. */
  previousBalanceCents: number;
  /** Recomeço do saldo que vale para este mês, ou null se soma todo o histórico. */
  opening: OpeningBalance | null;
  /** Saldo acumulado até o fim deste mês. */
  accumulatedCents: number;
  /** Só com filtro de pessoa: o que ficou sem acerto nos meses anteriores (positivo = devolver a ela). */
  personPreviousDoneCents: number | null;
};

export async function getOpeningBalance(householdId: string): Promise<OpeningBalance | null> {
  const h = await db.household.findUniqueOrThrow({
    where: { id: householdId },
    select: { balanceStartMonth: true, openingBalance: true },
  });
  return h.balanceStartMonth
    ? { startMonth: dateToMonthKey(h.balanceStartMonth), cents: toCents(h.openingBalance) }
    : null;
}

export async function getMonthView(householdId: string, month: MonthKey, owner: OwnerFilter): Promise<MonthView> {
  await ensureRecurrences(householdId, recurrenceHorizon(month));
  const monthDate = monthToDate(month);
  // o saldo inicial de Ajustes é o nosso: o de uma pessoa começa do zero
  const opening = owner.kind === "pessoa" ? null : openingFor(month, await getOpeningBalance(householdId));
  const whose = ownerWhere(owner);

  const [rows, before, personPreviousDoneCents] = await Promise.all([
    db.transaction.findMany({
      where: { householdId, month: monthDate, ...whose },
      include: {
        paymentMethod: { select: { name: true } },
        owner: { select: { name: true } },
        installmentPlan: { select: { totalInstallments: true } },
      },
      orderBy: [{ dueDay: "asc" }, { createdAt: "asc" }],
    }),
    db.transaction.groupBy({
      by: ["type"],
      where: { householdId, ...whose, month: { lt: monthDate, ...(opening ? { gte: monthToDate(opening.startMonth) } : {}) } },
      _sum: { amount: true },
    }),
    owner.kind === "pessoa" ? personDoneBalance(householdId, owner.id, month) : Promise.resolve(null),
  ]);

  const entries: EntryView[] = rows.map((t) => ({
    id: t.id,
    type: t.type,
    description: t.description,
    amountCents: toCents(t.amount),
    month,
    dueDay: t.dueDay,
    status: t.status,
    notes: t.notes,
    paymentMethodId: t.paymentMethodId,
    paymentMethodName: t.paymentMethod?.name ?? null,
    installment:
      t.installmentPlanId && t.installmentNumber && t.installmentPlan
        ? { planId: t.installmentPlanId, number: t.installmentNumber, total: t.installmentPlan.totalInstallments }
        : null,
    recurrenceRuleId: t.recurrenceRuleId,
    ownerId: t.ownerId,
    ownerName: t.owner?.name ?? null,
    isSettlement: t.isSettlement,
  }));

  const summary = summarize(entries.map((e) => ({ month, type: e.type, status: e.status, amountCents: e.amountCents })));
  const previousBalanceCents = before.reduce(
    (acc, g) => acc + (g.type === "INCOME" ? 1 : -1) * toCents(g._sum.amount),
    opening?.cents ?? 0,
  );
  return {
    month,
    entries,
    summary,
    previousBalanceCents,
    opening,
    accumulatedCents: previousBalanceCents + summary.balanceCents,
    personPreviousDoneCents,
  };
}

export async function getPaymentMethods(householdId: string, includeInactive = false) {
  return db.paymentMethod.findMany({
    where: { householdId, ...(includeInactive ? {} : { active: true }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, type: true, active: true },
  });
}

/** Pessoas de fora da família cujo dinheiro é controlado aqui (ex.: "Mãe"). */
export async function getPeople(householdId: string) {
  return db.person.findMany({ where: { householdId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}
