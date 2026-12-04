import { formatBRL } from "@/lib/money";
import { totalsByDay, type DayItem } from "@/lib/month-days";
import type { MonthKey } from "@/lib/month";

const HEIGHT = 56;
/** Conta pequena continua visível ao lado do aluguel. */
const MIN = 7;

/**
 * Uma coluna por dia: vazada enquanto está em aberto, cheia quando foi paga, como os círculos da lista.
 * Só ilustra; os mesmos dados estão na lista, em texto.
 */
export function MonthLine({ month, items, today, label }: { month: MonthKey; items: DayItem[]; today: number | null; label: string }) {
  const { days, noDayCents } = totalsByDay(month, items);
  const last = days.length;
  const max = Math.max(0, ...days.map((d) => d.doneCents + d.openCents + d.overdueCents));
  // nenhum lançamento com dia e valor: não há o que desenhar
  if (max === 0) return null;
  const height = (cents: number) => (cents > 0 ? Math.max(MIN, Math.round((cents / max) * HEIGHT)) : 0);
  // perto de "hoje", o número do dia sai para não encavalar
  const marks = [1, 10, 20, last].filter((d) => today === null || Math.abs(d - today) > 4);

  return (
    <>
      <div role="img" aria-label={label}>
        <div className="flex items-end gap-[3px]" style={{ minHeight: HEIGHT + MIN }}>
          {days.map((d) => (
            <div key={d.day} className="flex min-w-0 flex-1 flex-col justify-end gap-0.5">
              <Segment height={height(d.overdueCents)} className="border-[1.5px] border-hero-negative-mark" />
              <Segment height={height(d.openCents)} className="border-[1.5px] border-hero-ink-2" />
              <Segment height={height(d.doneCents)} className="bg-hero-accent" />
              <div className={`h-0.5 rounded-full ${d.day === today ? "bg-hero-ink" : "bg-hero-2"}`} />
            </div>
          ))}
        </div>
        <div className="tabular relative mt-1 h-4 text-xs text-hero-ink-2">
          {marks.map((d) => (
            <DayLabel key={d} day={d} last={last}>
              {d}
            </DayLabel>
          ))}
          {today !== null ? (
            <DayLabel day={today} last={last}>
              <span className="font-semibold text-hero-ink">hoje</span>
            </DayLabel>
          ) : null}
        </div>
      </div>
      {noDayCents > 0 ? <p className="tabular mt-1 text-xs text-hero-ink-2">Mais {formatBRL(noDayCents)} sem dia definido</p> : null}
    </>
  );
}

function Segment({ height, className }: { height: number; className: string }) {
  return height > 0 ? <div className={`rounded-[3px] transition-[height] duration-300 ${className}`} style={{ height }} /> : null;
}

/** Centraliza no dia, sem sair da borda nas pontas. */
function DayLabel({ day, last, children }: { day: number; last: number; children: React.ReactNode }) {
  const position =
    day <= 2 ? { left: 0 } : day >= last - 1 ? { right: 0 } : { left: `${((day - 0.5) / last) * 100}%`, transform: "translateX(-50%)" };
  return (
    <span className="absolute top-0" style={position}>
      {children}
    </span>
  );
}
