import type { Metadata } from "next";
import { IconChevronDown } from "@/components/icons";
import { Empty, PageHeader, SectionTitle } from "@/components/ui";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { getPaymentMethods, getPeople } from "@/lib/finance";
import { formatBRL, toCents } from "@/lib/money";
import { addMonths, compareMonths, currentMonthKey, dateToMonthKey, monthShortLabel } from "@/lib/month";
import { OwnerBadge, RuleList, type RuleItem } from "./rule-list";

export const metadata: Metadata = { title: "Fixos" };

export default async function FixosPage() {
  const user = await requireUser();
  const current = currentMonthKey();
  const [rules, plans, paymentMethods, people] = await Promise.all([
    db.recurrenceRule.findMany({
      where: { householdId: user.householdId },
      include: { paymentMethod: { select: { name: true } }, owner: { select: { name: true } } },
      orderBy: [{ type: "asc" }, { dueDay: "asc" }, { description: "asc" }],
    }),
    db.installmentPlan.findMany({
      where: { householdId: user.householdId },
      include: {
        transactions: { select: { amount: true, status: true, month: true, installmentNumber: true } },
        owner: { select: { name: true } },
      },
      orderBy: { startMonth: "desc" },
    }),
    getPaymentMethods(user.householdId),
    getPeople(user.householdId),
  ]);

  const ruleItems: RuleItem[] = rules.map((r) => ({
    id: r.id,
    type: r.type,
    description: r.description,
    amountCents: toCents(r.amount),
    dueDay: r.dueDay,
    paymentMethodId: r.paymentMethodId,
    paymentMethodName: r.paymentMethod?.name ?? null,
    ownerId: r.ownerId,
    ownerName: r.owner?.name ?? null,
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

  const started = active.filter((r) => compareMonths(r.startMonth, current) <= 0);
  // os totais do topo são só os nossos: o que é de outra pessoa (ex.: Mãe) fica de fora
  const monthly = (type: RuleItem["type"]) =>
    started.filter((r) => r.type === type && !r.ownerId).reduce((acc, r) => acc + r.amountCents, 0);
  const installmentsLeft = planViews
    .filter((v) => v.p.type === "EXPENSE" && !v.p.ownerId)
    .reduce((acc, v) => acc + v.remainingCents, 0);
  const methods = paymentMethods.map((p) => ({ id: p.id, name: p.name }));
  const expenses = active.filter((r) => r.type === "EXPENSE");
  const incomes = active.filter((r) => r.type === "INCOME");

  return (
    <div>
      <PageHeader title="Fixos e parcelados" />

      <section className="mb-6 rounded-3xl bg-hero p-5 text-hero-ink">
        <h2 className="text-sm text-hero-ink-2">Despesas fixas por mês</h2>
        <p className="mt-0.5 text-4xl font-semibold tracking-tight">{formatBRL(monthly("EXPENSE"))}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-hero-2 pt-3.5 text-sm">
          <div>
            <dt className="text-hero-ink-2">Receitas fixas</dt>
            <dd className="tabular font-semibold">{formatBRL(monthly("INCOME"))}</dd>
          </div>
          <div>
            <dt className="text-hero-ink-2">Parcelas a pagar</dt>
            <dd className="tabular font-semibold">{formatBRL(installmentsLeft)}</dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {active.length === 0 ? <Empty>Nenhum lançamento fixo. Ao lançar algo, escolha “Todo mês”.</Empty> : null}
          {expenses.length > 0 ? (
            <section>
              <SectionTitle>
                Despesas de todo mês <span className="font-normal text-ink-3">{expenses.length}</span>
              </SectionTitle>
              <RuleList rules={expenses} paymentMethods={methods} people={people} />
            </section>
          ) : null}
          {incomes.length > 0 ? (
            <section>
              <SectionTitle>
                Receitas de todo mês <span className="font-normal text-ink-3">{incomes.length}</span>
              </SectionTitle>
              <RuleList rules={incomes} paymentMethods={methods} people={people} />
            </section>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section>
            <SectionTitle>
              Parcelamentos <span className="font-normal text-ink-3">{planViews.length}</span>
            </SectionTitle>
            {planViews.length === 0 ? (
              <Empty>Nenhum parcelamento em andamento.</Empty>
            ) : (
              <ul className="card rows">
                {planViews.map(({ p, remainingCents, paidCount, lastMonth, unpaidCount }) => (
                  <li key={p.id} className="px-4 py-3.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-medium">{p.description}</span>
                        {p.owner ? <OwnerBadge name={p.owner.name} /> : null}
                      </p>
                      <p className={`tabular shrink-0 font-semibold tracking-tight ${p.type === "INCOME" ? "text-positive" : ""}`}>
                        {formatBRL(toCents(p.installmentAmount))}
                      </p>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${Math.min(100, (paidCount / p.totalInstallments) * 100)}%` }}
                      />
                    </div>
                    <div className="tabular mt-1.5 flex justify-between gap-3 text-sm text-ink-3">
                      <span>
                        {paidCount} de {p.totalInstallments}, até {monthShortLabel(lastMonth)}
                      </span>
                      {unpaidCount > 0 ? <span className="shrink-0">falta {formatBRL(remainingCents)}</span> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {ended.length > 0 ? (
            <details className="card group">
              <summary className="row cursor-pointer list-none justify-between font-medium [&::-webkit-details-marker]:hidden">
                <span>
                  Encerrados <span className="font-normal text-ink-3">{ended.length}</span>
                </span>
                <IconChevronDown className="text-ink-3 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="rows border-t border-border/70">
                {ended.map((r) => (
                  <li key={r.id} className="flex justify-between gap-3 px-4 py-3 text-sm text-ink-3">
                    <span className="truncate">{r.description}</span>
                    <span className="shrink-0">
                      {monthShortLabel(r.startMonth)} a {r.endMonth ? monthShortLabel(r.endMonth) : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  );
}
