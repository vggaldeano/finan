/**
 * Valores em centavos (inteiros) dentro da lógica do app, para evitar erros de ponto flutuante.
 * No banco: Decimal(12,2).
 */

/** Converte número, texto ("1.234,56", "1234.56") ou Decimal do Prisma em centavos. */
export function toCents(value: number | string | { toString(): string } | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return Math.round(value * 100);
  let text = value.toString().trim().replace(/[R$\s]/g, "");
  if (text.includes(",")) {
    // formato brasileiro: ponto = milhar, vírgula = decimal
    text = text.replace(/\./g, "").replace(",", ".");
  }
  const n = Number(text);
  if (!Number.isFinite(n)) throw new Error(`Valor inválido: "${value}"`);
  return Math.round(n * 100);
}

/** Centavos → string decimal para gravar no banco ("1234.56"). */
export function centsToDecimalString(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Centavos → "R$ 1.234,56" */
export function formatBRL(cents: number): string {
  return brl.format(cents / 100);
}
