import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconChevronLeft } from "@/components/icons";
import { Empty, SectionTitle } from "@/components/ui";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { formatBRL, toCents } from "@/lib/money";
import { compareMonths, currentMonthKey, dateToMonthKey, isMonthKey, monthLabel, monthShortLabel, monthToDate } from "@/lib/month";
import { personTotals, settlementFor } from "@/lib/person-statement";
import { monthClosing } from "@/lib/person-month";
import { ByMonth } from "./by-month";

export async function generateMetadata({ params }: PageProps<"/pessoas/[id]">): Promise<Metadata> {
  const { id } = await params;
  const user = await requireUser();
  const p = await db.person.findFirst({ where: { id, householdId: user.householdId }, select: { name: true } });
  return { title: p ? `Extrato de ${p.name}` : "Extrato" };
}

type Row = {
  id: string;
  type: "INCOME" | "EXPENSE";
  description: string;
  amountCents: number;
  month: string;
  dueDay: number | null;
  status: "PENDING" | "SCHEDULED" | "PAID";
  paymentMethodName: string | null;
  isSettlement: boolean;
  paidAt: Date | null;
};

/**
 * Extrato de uma pessoa cujo dinheiro passa pelas nossas contas: entradas e saídas dela,
 * quanto transferir para ela (ou cobrar dela) e o histórico de acertos.
 */
export default async function PersonPage({ params, searchParams }: PageProps<"/pessoas/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const person = await db.person.findFirst({ where: { id, householdId: user.householdId } });
  if (!person) notFound();
  const current = currentMonthKey();

  const all = await db.transaction.findMany({
    // o futuro previsto (fixos gerados meses à frente) não entra: só até o mês atual
    where: { householdId: user.householdId, ownerId: person.id, month: { lte: monthToDate(current) } },
    include: { paymentMethod: { select: { name: true } } },
    orderBy: [{ month: "asc" }, { dueDay: "asc" }, { createdAt: "asc" }],
  });
  const rows: Row[] = all.map((t) => ({
    id: t.id,
    type: t.type,
    description: t.description,
    amountCents: toCents(t.amount),
    month: dateToMonthKey(t.month),
    dueDay: t.dueDay,
    status: t.status,
    paymentMethodName: t.paymentMethod?.name ?? null,
    isSettlement: t.isSettlement,
    paidAt: t.paidAt,
  }));

  const overall = personTotals(rows);
  const settlement = settlementFor(overall.doneBalanceCents);
  const settlements = rows.filter((r) => r.isSettlement).reverse();
  const lastSettlement = settlements[0] ?? null;

  // período: desde o mês do último acerto (ou o começo), até o mês atual; dá para escolher
  const first = rows[0]?.month ?? current;
  const defaultFrom = lastSettlement?.month ?? first;
  const chosen = typeof sp.desde === "string" && isMonthKey(sp.desde);
  const from = chosen ? (sp.desde as string) : defaultFrom;
  const to = typeof sp.ate === "string" && isMonthKey(sp.ate) && compareMonths(sp.ate, current) <= 0 ? sp.ate : current;
  // desde o último acerto: o que já estava pago quando ele foi feito entrou nele e não se repete aqui
  const settledBefore = (r: Row) =>
    !chosen && lastSettlement?.paidAt != null && r.status === "PAID" && r.paidAt !== null && r.paidAt <= lastSettlement.paidAt;
  const inPeriod = rows.filter(
    (r) => !r.isSettlement && !settledBefore(r) && compareMonths(r.month, from) >= 0 && compareMonths(r.month, to) <= 0,
  );
  const period = personTotals(inPeriod);
  const incomes = inPeriod.filter((r) => r.type === "INCOME");
  const expenses = inPeriod.filter((r) => r.type === "EXPENSE");
  const pendingCents = overall.balanceCents - overall.doneBalanceCents;
  // fechamento de cada mês, do mais recente para o mais antigo
  const byMonth = new Map<string, Row[]>();
  for (const r of rows) byMonth.set(r.month, [...(byMonth.get(r.month) ?? []), r]);
  const months = [...byMonth.entries()].reverse().map(([month, items]) => ({ month, closing: monthClosing(items) }));

  return (
    <div>
      <header className="mb-3 flex items-center gap-1 pr-12 lg:mb-5">
        <Link href={`/mes/${current}?de=${person.id}`} className="btn-icon -ml-2" aria-label={`Voltar para o mês de ${person.name}`}>
          <IconChevronLeft />
        </Link>
        <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight">Extrato de {person.name}</h1>
      </header>

      <div className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-3 lg:sticky lg:top-6">
          <section className="rounded-3xl bg-hero p-5 text-hero-ink">
            <h2 className="text-sm text-hero-ink-2">
              {settlement === null ? "Tudo acertado" : settlement.type === "EXPENSE" ? `Com você, de ${person.name}` : `${person.name} te deve`}
            </h2>
            <p className={`mt-0.5 text-4xl font-semibold tracking-tight ${settlement?.type === "INCOME" ? "text-hero-negative" : ""}`}>
              {formatBRL(Math.abs(overall.doneBalanceCents))}
            </p>
            <p className="mt-1 text-sm text-hero-ink-2">
              {settlement === null
                ? "O que entrou e saiu dela já foi acertado."
                : settlement.type === "EXPENSE"
                  ? "Entrou mais dinheiro dela do que saiu."
                  : "Saiu mais dinheiro dela do que entrou: você adiantou."}{" "}
              Soma todos os meses, só com o que já foi recebido ou pago.
            </p>
            <p className="mt-2 text-sm text-hero-ink-2">O acerto é feito mês a mês, na tela do mês de {person.name}.</p>
            {pendingCents !== 0 ? (
              <p className="tabular mt-3 border-t border-hero-2 pt-3 text-sm">
                <span className="text-hero-ink-2">Ainda previsto até {monthShortLabel(current)}: </span>
                <span className="font-semibold">
                  {pendingCents > 0 ? "+" : "−"}
                  {formatBRL(Math.abs(pendingCents))}
                </span>
              </p>
            ) : null}
          </section>
        </div>

        <div className="mt-6 flex flex-col gap-6 lg:mt-0">
          <ByMonth personId={person.id} months={months} />

          <section>
            <form className="card flex flex-wrap items-end gap-3 p-4" action={`/pessoas/${person.id}`}>
              <label className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-sm font-medium text-ink-2">De</span>
                <input type="month" name="desde" defaultValue={from} max={current} className="field" />
              </label>
              <label className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-sm font-medium text-ink-2">Até</span>
                <input type="month" name="ate" defaultValue={to} max={current} className="field" />
              </label>
              <button type="submit" className="btn-secondary h-12 px-5">
                Ver
              </button>
            </form>
            <p className="mt-2 px-1 text-sm text-ink-3">
              {lastSettlement && !chosen
                ? `Desde o último acerto, em ${monthLabel(lastSettlement.month)}: só o que ainda não entrou nele.`
                : `${monthLabel(from)} a ${monthLabel(to)}.`}
            </p>
          </section>

          <section className="card grid grid-cols-3 gap-2 p-4 text-sm">
            <div>
              <p className="text-ink-3">Entradas</p>
              <p className="tabular font-semibold text-positive">{formatBRL(period.incomeCents)}</p>
            </div>
            <div>
              <p className="text-ink-3">Saídas</p>
              <p className="tabular font-semibold">{formatBRL(period.expenseCents)}</p>
            </div>
            <div>
              <p className="text-ink-3">Resultado</p>
              <p className={`tabular font-semibold ${period.incomeCents - period.expenseCents < 0 ? "text-negative" : ""}`}>
                {formatBRL(period.incomeCents - period.expenseCents)}
              </p>
            </div>
          </section>

          <Moves title="Entradas" rows={incomes} empty={`Nenhuma entrada de ${person.name} no período.`} />
          <Moves title="Saídas" rows={expenses} empty={`Nenhuma saída de ${person.name} no período.`} />

          <section>
            <SectionTitle>
              Acertos <span className="font-normal text-ink-3">{settlements.length}</span>
            </SectionTitle>
            {settlements.length === 0 ? (
              <Empty>Nenhum acerto ainda.</Empty>
            ) : (
              <ul className="card rows overflow-hidden">
                {settlements.map((r) => (
                  <li key={r.id} className="row">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.description}</span>
                      <span className="block truncate text-sm text-ink-3">
                        {[r.dueDay ? `${String(r.dueDay).padStart(2, "0")}/${r.month.slice(5)}/${r.month.slice(2, 4)}` : monthShortLabel(r.month), r.paymentMethodName]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="tabular shrink-0 font-semibold">{formatBRL(r.amountCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Moves({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  const total = rows.reduce((acc, r) => acc + r.amountCents, 0);
  return (
    <section>
      <SectionTitle aside={formatBRL(total)}>
        {title} <span className="font-normal text-ink-3">{rows.length}</span>
      </SectionTitle>
      {rows.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="card rows overflow-hidden">
          {rows.map((r) => {
            const done = r.status === "PAID";
            const state = done ? (r.type === "INCOME" ? "recebido" : "pago") : r.type === "INCOME" ? "a receber" : "a pagar";
            return (
              <li key={r.id} className="row">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.description}</span>
                  <span className="block truncate text-sm text-ink-3">
                    {[`${monthShortLabel(r.month)}${r.dueDay ? `, dia ${r.dueDay}` : ""}`, r.paymentMethodName].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`tabular block font-semibold ${r.type === "INCOME" ? "text-positive" : ""}`}>{formatBRL(r.amountCents)}</span>
                  <span className={`block text-sm ${done ? "text-ink-3" : "font-medium text-warning"}`}>{state}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
