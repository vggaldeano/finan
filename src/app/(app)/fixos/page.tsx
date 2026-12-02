import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { getPaymentMethods } from "@/lib/finance";
import { formatBRL, toCents } from "@/lib/money";
import { addMonths, compareMonths, currentMonthKey, dateToMonthKey, monthShortLabel } from "@/lib/month";
import { RuleList, type RuleItem } from "./rule-list";

export const metadata: Metadata = { title: "Fixos" };

export default async function FixosPage() {
  const user = await requireUser();
  const current = currentMonthKey();
  const [rules, plans, paymentMethods] = await Promise.all([
    db.recurrenceRule.findMany({
      where: { householdId: user.householdId },
      include: { paymentMethod: { select: { name: true } } },
      orderBy: [{ type: "asc" }, { dueDay: "asc" }, { description: "asc" }],
    }),
    db.installmentPlan.findMany({
      where: { householdId: user.householdId },
      include: { transactions: { select: { amount: true, status: true, month: true, installmentNumber: true } } },
      orderBy: { startMonth: "desc" },
    }),
    getPaymentMethods(user.householdId),
  ]);

  const ruleItems: RuleItem[] = rules.map((r) => ({
    id: r.id,
    type: r.type,
    description: r.description,
    amountCents: toCents(r.amount),
    dueDay: r.dueDay,
    paymentMethodId: r.paymentMethodId,
    paymentMethodName: r.paymentMethod?.name ?? null,
    startMonth: dateToMonthKey(r.startMonth),
    endMonth: r.endMonth ? dateToMonthKey(r.endMonth) : null,
  }));
  const active = ruleItems.filter((r) => !r.endMonth || compareMonths(r.endMonth, current) >= 0);
  const ended = ruleItems.filter((r) => r.endMonth && compareMonths(r.endMonth, current) < 0);

  const planViews = plans
    .map((p) => {
      const unpaid = p.transactions.filter((t) => t.status !== "PAID");
      const lastMonth = addMonths(dateToMonthKey(p.startMonth), p.totalInstallments - 1);
      const remainingCents = unpaid.reduce((acc, t) => acc + toCents(t.amount), 0);
      const paidCount = p.transactions.filter((t) => t.status === "PAID").length;
      return { p, unpaidCount: unpaid.length, remainingCents, paidCount, lastMonth };
    })
    .filter((v) => v.unpaidCount > 0 || compareMonths(v.lastMonth, current) >= 0);

  return (
    <div>
      <h1 className="mb-1 text-xl font-semibold">Fixos e parcelados</h1>
      <p className="mb-5 text-sm text-ink-3">
        Lançamentos que se repetem todo mês e compras parceladas em andamento.
      </p>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Todo mês ({active.length})</h2>
      <RuleList
        rules={active}
        paymentMethods={paymentMethods.map((p) => ({ id: p.id, name: p.name }))}
        emptyText="Nenhum lançamento fixo. Ao lançar algo, escolha “Todo mês”."
      />

      <h2 className="mt-6 mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">
        Parcelamentos em andamento ({planViews.length})
      </h2>
      {planViews.length === 0 ? (
        <p className="card px-4 py-6 text-center text-sm text-ink-3">Nenhum parcelamento em andamento.</p>
      ) : (
        <ul className="card divide-y divide-border">
          {planViews.map(({ p, remainingCents, paidCount, lastMonth, unpaidCount }) => (
            <li key={p.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate font-medium">{p.description}</p>
                <p className="tabular shrink-0 font-semibold">{formatBRL(toCents(p.installmentAmount))}</p>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-brand"
                  style={{ width: `${Math.min(100, (paidCount / p.totalInstallments) * 100)}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-ink-3">
                {paidCount}/{p.totalInstallments} pagas · termina em {monthShortLabel(lastMonth)}
                {unpaidCount > 0 ? ` · falta ${formatBRL(remainingCents)}` : ""}
                {p.type === "INCOME" ? " · receita" : ""}
              </p>
            </li>
          ))}
        </ul>
      )}

      {ended.length > 0 ? (
        <>
          <h2 className="mt-6 mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Encerrados ({ended.length})</h2>
          <ul className="card divide-y divide-border">
            {ended.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 px-4 py-3 text-sm text-ink-3">
                <span className="truncate">{r.description}</span>
                <span className="shrink-0">
                  {monthShortLabel(r.startMonth)} – {r.endMonth ? monthShortLabel(r.endMonth) : ""}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
