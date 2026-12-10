import type { Metadata } from "next";
import Link from "next/link";
import { IconChevronDown } from "@/components/icons";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { formatBRL, toCents } from "@/lib/money";
import { getPeople } from "@/lib/finance";
import { addMonths, currentMonthKey, dateToMonthKey, monthRange, monthToDate } from "@/lib/month";
import { ownerParam, ownerWhere, parseOwnerFilter, query } from "@/lib/owner";
import { BalanceLine } from "./balance-line";
import { IncomeExpenseChart, type SeriesPoint } from "./charts";

export const metadata: Metadata = { title: "Relatórios" };

const plain = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const PERIODS = [
  { key: "6", label: "6 meses", months: 6 },
  { key: "12", label: "12 meses", months: 12 },
  { key: "24", label: "24 meses", months: 24 },
  { key: "anos", label: "Por ano", months: null },
] as const;

export default async function ReportsPage({ searchParams }: PageProps<"/relatorios">) {
  const user = await requireUser();
  const params = await searchParams;
  const period = PERIODS.find((p) => p.key === params.periodo) ?? PERIODS[1];
  const current = currentMonthKey();
  const people = await getPeople(user.householdId);
  const owner = parseOwnerFilter(params.de, people);
  const de = ownerParam(owner);

  const first = await db.transaction.findFirst({
    where: { householdId: user.householdId },
    orderBy: { month: "asc" },
    select: { month: true },
  });
  const earliest = first ? dateToMonthKey(first.month) : current;
  const from = period.months ? addMonths(current, -(period.months - 1)) : earliest;
  // acertos com uma pessoa (repasse/reembolso) não são receita nem despesa de verdade
  const where = {
    householdId: user.householdId,
    ...ownerWhere(owner),
    isSettlement: false,
    month: { gte: monthToDate(from), lte: monthToDate(current) },
  };

  const [byMonth, byMethod, methods] = await Promise.all([
    db.transaction.groupBy({ by: ["month", "type"], where, _sum: { amount: true } }),
    db.transaction.groupBy({ by: ["paymentMethodId"], where: { ...where, type: "EXPENSE" }, _sum: { amount: true } }),
    db.paymentMethod.findMany({ where: { householdId: user.householdId }, select: { id: true, name: true } }),
  ]);

  // série mensal (ou anual)
  const monthly = new Map<string, { income: number; expense: number }>();
  for (const m of monthRange(from, current)) monthly.set(m, { income: 0, expense: 0 });
  for (const g of byMonth) {
    const key = dateToMonthKey(g.month);
    const slot = monthly.get(key);
    if (!slot) continue;
    if (g.type === "INCOME") slot.income += toCents(g._sum.amount);
    else slot.expense += toCents(g._sum.amount);
  }
  let points: SeriesPoint[];
  if (period.months) {
    points = [...monthly].map(([key, v]) => ({ key, incomeCents: v.income, expenseCents: v.expense }));
  } else {
    const byYear = new Map<string, { income: number; expense: number }>();
    for (const [key, v] of monthly) {
      const y = key.slice(0, 4);
      const s = byYear.get(y) ?? { income: 0, expense: 0 };
      s.income += v.income;
      s.expense += v.expense;
      byYear.set(y, s);
    }
    points = [...byYear].map(([key, v]) => ({ key, incomeCents: v.income, expenseCents: v.expense }));
  }

  const totals = points.reduce(
    (acc, p) => ({ income: acc.income + p.incomeCents, expense: acc.expense + p.expenseCents }),
    { income: 0, expense: 0 },
  );

  const methodName = new Map(methods.map((m) => [m.id, m.name]));
  const methodRows = byMethod
    .map((g) => ({
      name: g.paymentMethodId ? (methodName.get(g.paymentMethodId) ?? "?") : "Sem conta/cartão",
      cents: toCents(g._sum.amount),
    }))
    .filter((r) => r.cents > 0)
    .sort((a, b) => b.cents - a.cents);
  const methodTotal = Math.max(1, methodRows.reduce((acc, r) => acc + r.cents, 0));
  const maxMethod = Math.max(1, ...methodRows.map((r) => r.cents));

  const unit = period.months ? "mês" : "ano";

  const balance = totals.income - totals.expense;
  const average = Math.round(balance / Math.max(1, monthly.size));

  return (
    <div>
      <PageHeader title="Relatórios" />

      <nav aria-label="Período" className="mb-3 grid grid-cols-4 gap-1 rounded-2xl bg-surface p-1 lg:max-w-md">
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={`/relatorios${query({ periodo: p.key, de })}`}
            aria-current={p.key === period.key ? "page" : undefined}
            className={`flex h-11 items-center justify-center rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
              p.key === period.key ? "bg-brand text-on-brand" : "text-ink-2"
            }`}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      {people.length > 0 ? (
        <nav aria-label="De quem" className="mb-3 grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-surface p-1 lg:max-w-md">
          {[
            { key: null, label: "Nosso" },
            ...people.map((p) => ({ key: p.id, label: p.name })),
            { key: "todos", label: "Tudo" },
          ].map((o) => (
            <Link
              key={o.key ?? "nosso"}
              href={`/relatorios${query({ periodo: period.key, de: o.key })}`}
              aria-current={o.key === de ? "page" : undefined}
              className={`flex h-11 items-center justify-center truncate rounded-xl px-1 text-sm font-medium transition-colors ${
                o.key === de ? "bg-brand text-on-brand" : "text-ink-2"
              }`}
            >
              {o.label}
            </Link>
          ))}
        </nav>
      ) : null}

      <section className="mb-3 rounded-3xl bg-hero p-5 text-hero-ink lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-center lg:gap-x-10 lg:p-6">
        <div>
          <h2 className="text-sm text-hero-ink-2">{balance < 0 ? "Faltou no período" : "Sobrou no período"}</h2>
          <p className={`mt-0.5 text-4xl font-semibold tracking-tight ${balance < 0 ? "text-hero-negative" : ""}`}>
            {formatBRL(Math.abs(balance))}
          </p>
          <p className="tabular mt-1 text-sm text-hero-ink-2">em média, {formatBRL(Math.abs(average))} por mês</p>
        </div>
        <div className="mt-5 lg:row-span-2 lg:mt-0">
          <BalanceLine key={period.key} points={points} unit={unit} />
        </div>
        <dl className="mt-2 grid grid-cols-2 gap-3 border-t border-hero-2 pt-3.5 text-sm lg:mt-4">
          <div>
            <dt className="text-hero-ink-2">Receitas</dt>
            <dd className="tabular font-semibold">{formatBRL(totals.income)}</dd>
          </div>
          <div>
            <dt className="text-hero-ink-2">Despesas</dt>
            <dd className="tabular font-semibold">{formatBRL(totals.expense)}</dd>
          </div>
        </dl>
      </section>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <section className="card min-w-0 p-4 lg:p-5">
          <h2 className="font-semibold">Receitas e despesas por {unit}</h2>
          <p className="mb-3 text-sm text-ink-3">Toque nas colunas para ver os valores.</p>
          <IncomeExpenseChart points={points} unit={unit} />
        </section>

        <section className="card min-w-0 p-4 lg:p-5">
          <h2 className="mb-3 font-semibold">Despesas por conta ou cartão</h2>
          {methodRows.length === 0 ? (
            <p className="text-sm text-ink-3">Sem despesas no período.</p>
          ) : (
            <ul className="flex flex-col gap-3.5">
              {methodRows.map((r) => (
                <li key={r.name}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium">{r.name}</span>
                    <span className="tabular shrink-0">
                      <span className="mr-2 text-ink-3">{Math.round((r.cents / methodTotal) * 100)}%</span>
                      <span className="font-semibold">{formatBRL(r.cents)}</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-r bg-surface-2">
                    <div className="h-full rounded-r bg-[var(--chart-1)]" style={{ width: `${(r.cents / maxMethod) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <details className="card group min-w-0 self-start lg:col-span-2">
          <summary className="row cursor-pointer list-none justify-between font-semibold [&::-webkit-details-marker]:hidden">
            Ver em tabela
            <IconChevronDown className="text-ink-3 transition-transform group-open:rotate-180" />
          </summary>
          <div className="overflow-x-auto px-4 pb-4">
            <table className="tabular w-full text-sm whitespace-nowrap">
              <caption className="pb-1 text-left text-xs text-ink-3">Valores em R$</caption>
              <thead>
                <tr className="text-left text-ink-3">
                  <th className="py-1.5 pr-3 font-medium">{unit === "mês" ? "Mês" : "Ano"}</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Receitas</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Despesas</th>
                  <th className="py-1.5 text-right font-medium">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {[...points].reverse().map((p) => (
                  <tr key={p.key} className="border-t border-border/70">
                    <td className="py-2 pr-3">{p.key.length === 7 ? `${p.key.slice(5)}/${p.key.slice(2, 4)}` : p.key}</td>
                    <td className="py-2 pr-3 text-right">{plain.format(p.incomeCents / 100)}</td>
                    <td className="py-2 pr-3 text-right">{plain.format(p.expenseCents / 100)}</td>
                    <td className={`py-2 text-right font-medium ${p.incomeCents - p.expenseCents < 0 ? "text-negative" : ""}`}>
                      {plain.format((p.incomeCents - p.expenseCents) / 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
  );
}
