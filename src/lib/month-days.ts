import { parseMonthKey, type MonthKey } from "./month";

export type DayItem = { dueDay: number | null; amountCents: number; done: boolean; overdue: boolean };
export type DayTotal = { day: number; doneCents: number; openCents: number; overdueCents: number };

export function daysInMonth(key: MonthKey): number {
  const { year, month } = parseMonthKey(key);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Total de cada dia do mês. Dia 31 em mês mais curto conta no último dia; sem dia definido fica à parte. */
export function totalsByDay(month: MonthKey, items: Iterable<DayItem>): { days: DayTotal[]; noDayCents: number } {
  const last = daysInMonth(month);
  const days: DayTotal[] = Array.from({ length: last }, (_, i) => ({ day: i + 1, doneCents: 0, openCents: 0, overdueCents: 0 }));
  let noDayCents = 0;
  for (const it of items) {
    if (it.dueDay === null) {
      noDayCents += it.amountCents;
      continue;
    }
    const slot = days[Math.min(Math.max(it.dueDay, 1), last) - 1];
    if (it.done) slot.doneCents += it.amountCents;
    else if (it.overdue) slot.overdueCents += it.amountCents;
    else slot.openCents += it.amountCents;
  }
  return { days, noDayCents };
}
