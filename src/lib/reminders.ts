import { addMonths, currentMonthKey, parseMonthKey, todayDayOfMonth, type MonthKey } from "./month";

export type DueWhen = "today" | "tomorrow";
export type BillDates = { today: string; tomorrow: string; months: MonthKey[] };

type Bill = {
  type: "INCOME" | "EXPENSE";
  status: "PENDING" | "SCHEDULED" | "PAID";
  month: MonthKey;
  dueDay: number | null;
};

function daysInMonth(month: MonthKey): number {
  const { year, month: m } = parseMonthKey(month);
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

/** Data de vencimento "AAAA-MM-DD". Dia 31 em mês mais curto vira o último dia do mês. */
export function dueDate(month: MonthKey, dueDay: number): string {
  return `${month}-${String(Math.min(dueDay, daysInMonth(month))).padStart(2, "0")}`;
}

/** Hoje e amanhã em São Paulo, e os meses em que essas datas caem. */
export function billDates(now: Date = new Date()): BillDates {
  const month = currentMonthKey(now);
  const day = todayDayOfMonth(now);
  const lastDay = day >= daysInMonth(month);
  const next = lastDay ? addMonths(month, 1) : month;
  return {
    today: dueDate(month, day),
    tomorrow: dueDate(next, lastDay ? 1 : day + 1),
    months: lastDay ? [month, next] : [month],
  };
}

/** Se a conta deve ser avisada agora: só despesa "A pagar" que vence hoje ou amanhã. */
export function dueWhen(bill: Bill, dates: BillDates): DueWhen | null {
  if (bill.type !== "EXPENSE" || bill.status !== "PENDING" || bill.dueDay === null) return null;
  const date = dueDate(bill.month, bill.dueDay);
  if (date === dates.today) return "today";
  if (date === dates.tomorrow) return "tomorrow";
  return null;
}

export function dueTitle(description: string, when: DueWhen, date: string): string {
  const [, m, d] = date.split("-");
  return `${description} vence ${when === "today" ? "hoje" : "amanhã"} (${d}/${m})`;
}

/** Uma chave por pessoa, conta, data e aviso (véspera ou dia): impede repetição. */
export function dueKey(userId: string, transactionId: string, date: string, when: DueWhen): string {
  return `due:${userId}:${transactionId}:${date}:${when}`;
}

export function dateFromDueKey(key: string): string | null {
  return key.split(":")[3] ?? null;
}
