import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { formatBRL, toCents } from "@/lib/money";
import { addMonths, currentMonthKey, dateToMonthKey, monthRange, monthToDate } from "@/lib/month";
import { BalanceChart, IncomeExpenseChart, type SeriesPoint } from "./charts";

export const metadata: Metadata = { title: "Relatórios" };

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

  const first = await db.transaction.findFirst({
    where: { householdId: user.householdId },
    orderBy: { month: "asc" },
    select: { month: true },
  });
  const earliest = first ? dateToMonthKey(first.month) : current;
  const from = period.months ? addMonths(current, -(period.months - 1)) : earliest;
  const where = { householdId: user.householdId, month: { gte: monthToDate(from), lte: monthToDate(current) } };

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
  const maxMethod = Math.max(1, ...methodRows.map((r) => r.cents));

  const unit = period.months ? "mês" : "ano";

  return (
    <div>
      <h1 className="mb-3 text-xl font-semibold">Relatórios</h1>

      <nav aria-label="Período" className="mb-4 flex gap-2 overflow-x-auto">
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={`/relatorios?periodo=${p.key}`}
            aria-current={p.key === period.key ? "page" : undefined}
            className={`h-9 shrink-0 rounded-full border px-3.5 text-sm leading-9 font-medium ${
              p.key === period.key ? "border-brand bg-brand-soft text-brand" : "border-border text-ink-2"
            }`}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      <section className="mb-3 grid grid-cols-3 gap-2">
        <Stat label="Receitas" value={formatBRL(totals.income)} />
        <Stat label="Despesas" value={formatBRL(totals.expense)} />
        <Stat
          label="Saldo"
          value={formatBRL(totals.income - totals.expense)}
          negative={totals.income - totals.expense < 0}
        />
      </section>

      <section className="card mb-3 p-4">
        <h2 className="font-semibold">Receitas e despesas por {unit}</h2>
        <p className="mb-3 text-xs text-ink-3">Até {unit === "mês" ? "o mês atual" : "o ano atual"}. Toque nas colunas para ver os valores.</p>
        <IncomeExpenseChart points={points} unit={unit} />
      </section>

      <section className="card mb-3 p-4">
        <h2 className="font-semibold">Saldo de cada {unit}</h2>
        <p className="mb-3 text-xs text-ink-3">Receitas menos despesas. Acima da linha sobrou, abaixo faltou.</p>
        <BalanceChart points={points} unit={unit} />
      </section>

      <section className="card mb-3 p-4">
        <h2 className="font-semibold">Despesas por conta ou cartão</h2>
        <p className="mb-3 text-xs text-ink-3">Soma das despesas no período.</p>
        {methodRows.length === 0 ? (
          <p className="text-sm text-ink-3">Sem despesas no período.</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {methodRows.map((r) => (
              <li key={r.name}>
                <div className="mb-1 flex justify-between gap-3 text-sm">
                  <span className="truncate text-ink-2">{r.name}</span>
                  <span className="tabular shrink-0 font-medium">{formatBRL(r.cents)}</span>
                </div>
                <div className="h-2.5 rounded-r bg-surface-2">
                  <div className="h-full rounded-r bg-[var(--chart-1)]" style={{ width: `${(r.cents / maxMethod) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="card p-4">
        <summary className="cursor-pointer font-semibold">Ver em tabela</summary>
        <table className="tabular mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-3">
              <th className="py-1 font-medium">{unit === "mês" ? "Mês" : "Ano"}</th>
              <th className="py-1 text-right font-medium">Receitas</th>
              <th className="py-1 text-right font-medium">Despesas</th>
              <th className="py-1 text-right font-medium">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.key} className="border-t border-border">
                <td className="py-1.5">{p.key.length === 7 ? `${p.key.slice(5)}/${p.key.slice(2, 4)}` : p.key}</td>
                <td className="py-1.5 text-right">{formatBRL(p.incomeCents)}</td>
                <td className="py-1.5 text-right">{formatBRL(p.expenseCents)}</td>
                <td className={`py-1.5 text-right ${p.incomeCents - p.expenseCents < 0 ? "text-negative" : ""}`}>
                  {formatBRL(p.incomeCents - p.expenseCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Stat({ label, value, negative }: { label: string; value: string; negative?: boolean }) {
  return (
    <div className="card px-3 py-2.5">
      <p className="text-xs text-ink-3">{label}</p>
      <p className={`mt-0.5 truncate text-sm font-semibold ${negative ? "text-negative" : ""}`}>{value}</p>
    </div>
  );
}
