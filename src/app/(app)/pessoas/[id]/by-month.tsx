import Link from "next/link";
import { Empty, SectionTitle } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { monthLabel, type MonthKey } from "@/lib/month";
import type { MonthClosing } from "@/lib/person-month";

/** Situação de cada mês com a pessoa, do mais recente para o mais antigo; cada linha abre o mês dela. */
export function ByMonth({ personId, months }: { personId: string; months: { month: MonthKey; closing: MonthClosing }[] }) {
  return (
    <section>
      <SectionTitle>Por mês</SectionTitle>
      {months.length === 0 ? (
        <Empty>Nenhum lançamento até agora.</Empty>
      ) : (
        <ul className="card rows overflow-hidden">
          {months.map(({ month, closing: c }) => {
            const open = c.openCount > 0;
            const value = open ? c.expectedCents : c.doneCents;
            const status =
              value === 0
                ? open
                  ? { text: "previsto zerado", cls: "text-warning" }
                  : { text: "acertado", cls: "text-ink-3" }
                : {
                    text: `${open ? "previsto: " : ""}${value > 0 ? "devolver" : "cobrar"}`,
                    cls: open ? "font-medium text-warning" : value < 0 ? "font-medium text-negative" : "font-medium",
                  };
            return (
              <li key={month}>
                <Link href={`/mes/${month}?de=${personId}`} className="row">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium first-letter:uppercase">{monthLabel(month)}</span>
                    <span className="tabular flex flex-wrap gap-x-2 text-sm text-ink-3">
                      <span className="whitespace-nowrap">entrou {formatBRL(c.incomeCents)}</span>
                      <span className="whitespace-nowrap">saiu {formatBRL(c.expenseCents)}</span>
                      {c.settledCents !== 0 ? <span className="whitespace-nowrap">acertado {formatBRL(Math.abs(c.settledCents))}</span> : null}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {value !== 0 ? <span className="tabular block font-semibold">{formatBRL(Math.abs(value))}</span> : null}
                    <span className={`block text-sm ${status.cls}`}>{status.text}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
