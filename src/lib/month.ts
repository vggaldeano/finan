/**
 * Mês de competência no formato "AAAA-MM" (ex.: "2026-12").
 * No banco é guardado como DATE do dia 1 (UTC).
 */
export type MonthKey = string;

export const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

const MONTH_KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: string): boolean {
  return MONTH_KEY_RE.test(value);
}

export function makeMonthKey(year: number, month: number): MonthKey {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function parseMonthKey(key: MonthKey): { year: number; month: number } {
  const m = MONTH_KEY_RE.exec(key);
  if (!m) throw new Error(`Mês inválido: "${key}" (esperado AAAA-MM)`);
  return { year: Number(m[1]), month: Number(m[2]) };
}

export function addMonths(key: MonthKey, delta: number): MonthKey {
  const { year, month } = parseMonthKey(key);
  const index = year * 12 + (month - 1) + delta;
  return makeMonthKey(Math.floor(index / 12), (index % 12) + 1);
}

/** Diferença em meses: b - a. */
export function monthDiff(a: MonthKey, b: MonthKey): number {
  const pa = parseMonthKey(a);
  const pb = parseMonthKey(b);
  return pb.year * 12 + pb.month - (pa.year * 12 + pa.month);
}

export function compareMonths(a: MonthKey, b: MonthKey): number {
  return monthDiff(b, a);
}

/** Lista de meses de `from` até `to`, inclusive. */
export function monthRange(from: MonthKey, to: MonthKey): MonthKey[] {
  const n = monthDiff(from, to);
  const out: MonthKey[] = [];
  for (let i = 0; i <= n; i++) out.push(addMonths(from, i));
  return out;
}

export function monthToDate(key: MonthKey): Date {
  const { year, month } = parseMonthKey(key);
  return new Date(Date.UTC(year, month - 1, 1));
}

export function dateToMonthKey(date: Date): MonthKey {
  return makeMonthKey(date.getUTCFullYear(), date.getUTCMonth() + 1);
}

/** Mês corrente no fuso de São Paulo. */
export function currentMonthKey(now: Date = new Date()): MonthKey {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")!.value;
  const month = parts.find((p) => p.type === "month")!.value;
  return `${year}-${month}`;
}

/** Dia do mês de hoje no fuso de São Paulo. */
export function todayDayOfMonth(now: Date = new Date()): number {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", day: "numeric" }).format(now);
  return Number(day);
}

/** "Dezembro de 2026" */
export function monthLabel(key: MonthKey): string {
  const { year, month } = parseMonthKey(key);
  return `${MONTH_NAMES[month - 1]} de ${year}`;
}

/** "dez/26" */
export function monthShortLabel(key: MonthKey): string {
  const { year, month } = parseMonthKey(key);
  return `${MONTH_NAMES[month - 1].slice(0, 3).toLowerCase()}/${String(year).slice(2)}`;
}

/** Converte "Março de 2021" (título da planilha) em "2021-03". */
export function monthKeyFromLabel(label: string): MonthKey | null {
  const m = /^\s*([A-Za-zÀ-ÿ]+)\s+de\s+(\d{4})\s*$/.exec(label);
  if (!m) return null;
  const name = normalizeText(m[1]);
  const index = MONTH_NAMES.findIndex((n) => normalizeText(n) === name);
  if (index < 0) return null;
  return makeMonthKey(Number(m[2]), index + 1);
}

/** Minúsculas, sem acentos e sem espaços extras — para comparar textos. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
