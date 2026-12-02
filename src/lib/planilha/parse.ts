/**
 * Leitura da planilha "Orçamento Familiar" (aba "Mensal").
 *
 * Layout de cada bloco mensal:
 *   C: título "<Mês> de <AAAA>"; depois rótulos/descrições de receita
 *   D: valor da receita
 *   F: descrição da despesa   G/H: parcela n de N   I: dia   J: valor   K: status ou conta/cartão
 * Linhas de título/total são ignoradas (Receita, Despesa, Saldo, Total, Saldo Anterior, SALDO).
 */
import { addMonths, monthDiff, monthKeyFromLabel, normalizeText, type MonthKey } from "../month";
import { toCents } from "../money";

export type CellValue = string | number | null;
/** Lê o valor (já calculado) de uma célula. `col` é a letra da coluna. */
export type CellReader = (row: number, col: string) => CellValue;
/** Lê a fórmula de uma célula (sem o "="), se houver. */
export type FormulaReader = (row: number, col: string) => string | null;

export type KStatus = "OK" | "AGENDADO" | "NAO_PAGO" | null;

export type ParsedItem = {
  month: MonthKey;
  row: number;
  type: "INCOME" | "EXPENSE";
  /** Descrição como está na planilha. */
  rawDescription: string;
  /** Descrição sem o sufixo " n/N". */
  description: string;
  amountCents: number;
  dueDay: number | null;
  installment: { number: number; total: number } | null;
  /** Status explícito na coluna K, se houver. */
  kStatus: KStatus;
  /** Nome de conta/cartão escrito na coluna K, se houver. */
  paymentMethodName: string | null;
  /**
   * Se o valor entra no "Saldo" que a planilha calcula. Receitas listadas mas fora da fórmula
   * (ex.: Vale, PLR guardada) ficam com false.
   */
  inSheetTotal: boolean;
  /** Linha onde está o valor (pode ser a de baixo do rótulo). */
  valueRow: number;
};

export type ParsedMonth = {
  month: MonthKey;
  headerRow: number;
  items: ParsedItem[];
  /** Totais calculados pela própria planilha, para conferência. */
  sheetTotals: {
    incomeCents: number | null;
    expenseCents: number | null;
    okCents: number | null;
    balanceCents: number | null;
  };
  /** Valor de "Saldo Anterior", se preenchido. */
  previousBalanceCents: number | null;
};

export type ParseResult = { months: ParsedMonth[]; warnings: string[] };

const SKIP_LABELS = new Set(
  ["receita", "receitas", "despesa", "despesas", "saldo", "saldo anterior", "total", "saldo do mes"].map(
    normalizeText,
  ),
);

const INSTALLMENT_SUFFIX = /\s+(\d{1,3})\s*\/\s*(\d{1,3})\s*$/;

export function splitInstallmentSuffix(text: string): {
  description: string;
  installment: { number: number; total: number } | null;
} {
  const m = INSTALLMENT_SUFFIX.exec(text);
  if (!m) return { description: text.trim(), installment: null };
  const number = Number(m[1]);
  const total = Number(m[2]);
  if (number < 1 || total < 1 || number > total) return { description: text.trim(), installment: null };
  return { description: text.slice(0, m.index).trim(), installment: { number, total } };
}

export function parseKColumn(value: CellValue): { kStatus: KStatus; paymentMethodName: string | null } {
  if (value === null || value === "") return { kStatus: null, paymentMethodName: null };
  // remove símbolos nas pontas ("*NuBank", "---")
  const text = String(value)
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .trim();
  if (!text) return { kStatus: null, paymentMethodName: null };
  const norm = normalizeText(text);
  if (norm === "ok") return { kStatus: "OK", paymentMethodName: null };
  if (norm === "agendado") return { kStatus: "AGENDADO", paymentMethodName: null };
  if (norm === "nao pago") return { kStatus: "NAO_PAGO", paymentMethodName: null };
  return { kStatus: null, paymentMethodName: text };
}

/** Rótulo da coluna C: aceita número ("13" = 13º salário). */
function asLabel(v: CellValue): string | null {
  if (typeof v === "number") return String(v);
  return asText(v);
}

/**
 * Linhas da coluna D que entram (direta ou indiretamente) numa fórmula.
 * Entende referências simples (D12, $D$12) e intervalos (D5:D22) da própria coluna D.
 */
export function referencedDRows(
  startRow: number,
  formula: FormulaReader,
  maxDepth = 6,
): Set<number> {
  const seen = new Set<number>();
  const visit = (row: number, depth: number) => {
    const f = formula(row, "D");
    if (!f || depth > maxDepth) return;
    for (const m of f.matchAll(/\$?D\$?(\d+)(?:\s*:\s*\$?D\$?(\d+))?/gi)) {
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      for (let r = Math.min(a, b); r <= Math.max(a, b); r++) {
        if (seen.has(r)) continue;
        seen.add(r);
        visit(r, depth + 1);
      }
    }
  };
  visit(startRow, 0);
  return seen;
}

function asText(v: CellValue): string | null {
  if (typeof v === "string") {
    const t = v.replace(/\s+/g, " ").trim();
    return t === "" ? null : t;
  }
  return null;
}

function asNumber(v: CellValue): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function asInt(v: CellValue): number | null {
  const n = asNumber(v);
  return n === null ? null : Math.round(n);
}

export function parsePlanilha(read: CellReader, lastRow: number, formula?: FormulaReader): ParseResult {
  const months: ParsedMonth[] = [];
  const warnings: string[] = [];
  let current: ParsedMonth | null = null;
  /** Linhas cujo valor em D já foi usado pela linha de cima. */
  const consumedD = new Set<number>();
  /** Título da seção de receitas atual (ex.: "Mãe"). */
  let section: string | null = null;

  for (let row = 1; row <= lastRow; row++) {
    const c = asLabel(read(row, "C"));

    const monthKey = c ? monthKeyFromLabel(c) : null;
    if (monthKey) {
      current = {
        month: monthKey,
        headerRow: row,
        items: [],
        sheetTotals: { incomeCents: null, expenseCents: null, okCents: null, balanceCents: null },
        previousBalanceCents: null,
      };
      months.push(current);
      section = null;
      continue;
    }
    if (!current) continue;
    const block = current;

    // ---- lado das receitas (C/D)
    const d = read(row, "D");
    const cNorm = c ? normalizeText(c) : null;
    if (consumedD.has(row)) {
      // valor já usado pela linha de cima (Saldo Anterior ou rótulo com valor embaixo)
    } else if (cNorm === "saldo anterior") {
      // o valor fica na mesma linha ou na linha de baixo
      let prev = asNumber(d);
      if (prev === null && !asText(read(row + 1, "C"))) {
        prev = asNumber(read(row + 1, "D"));
        consumedD.add(row + 1);
      }
      block.previousBalanceCents = prev === null ? null : toCents(prev);
    } else if (cNorm === "total" || cNorm === "receita" || cNorm === "receitas") {
      section = null; // fim (ou início) de uma seção de receitas
    } else if (cNorm === "saldo") {
      // Saldo (coluna D) = receitas do mês + Saldo Anterior
      const n = asNumber(d);
      if (n !== null) block.sheetTotals.incomeCents = toCents(n) - (block.previousBalanceCents ?? 0);
      // Quais receitas a fórmula do Saldo realmente soma
      const refs = formula ? referencedDRows(row, formula) : null;
      if (refs && refs.size > 0) {
        for (const it of block.items) {
          if (it.type === "INCOME") it.inSheetTotal = refs.has(it.valueRow);
        }
      }
    } else if (c && cNorm && !SKIP_LABELS.has(cNorm)) {
      let amount = asNumber(d);
      let valueRow = row;
      if (amount === null) {
        const nextC = asLabel(read(row + 1, "C"));
        const nextD = asNumber(read(row + 1, "D"));
        if (!nextC && nextD !== null) {
          // rótulo numa linha e valor na linha de baixo
          amount = nextD;
          valueRow = row + 1;
          consumedD.add(row + 1);
        } else if (nextC && nextD !== null) {
          // título de seção (ex.: "Mãe"): vale para os itens até o próximo "Total"
          section = c;
        } else {
          warnings.push(`${block.month} linha ${row}: receita "${c}" sem valor — ignorada`);
        }
      }
      if (amount !== null) {
        const label = section ? `${section} - ${c}` : c;
        const { description, installment } = splitInstallmentSuffix(label);
        block.items.push({
          month: block.month,
          row,
          type: "INCOME",
          rawDescription: label,
          description,
          amountCents: toCents(amount),
          dueDay: null,
          installment,
          kStatus: null,
          paymentMethodName: null,
          inSheetTotal: true,
          valueRow,
        });
      }
    } else if (!c && asNumber(d) !== null) {
      warnings.push(`${block.month} linha ${row}: valor ${asNumber(d)} em D sem descrição — ignorado`);
    }

    // "SALDO" final do bloco: D = "SALDO", F = receitas - despesas
    if (asText(d) && normalizeText(asText(d)!) === "saldo") {
      const n = asNumber(read(row, "F"));
      if (n !== null) block.sheetTotals.balanceCents = toCents(n);
      continue;
    }

    // ---- lado das despesas (F..K)
    const f = asText(read(row, "F"));
    const fNorm = f ? normalizeText(f) : null;
    if (fNorm === "saldo") {
      const j = asNumber(read(row, "J"));
      const k = asNumber(read(row, "K"));
      if (j !== null) block.sheetTotals.expenseCents = toCents(j);
      if (k !== null) block.sheetTotals.okCents = toCents(k);
      continue;
    }
    if (f && fNorm && !SKIP_LABELS.has(fNorm)) {
      const amount = asNumber(read(row, "J"));
      const g = asInt(read(row, "G"));
      const h = asInt(read(row, "H"));
      const split = splitInstallmentSuffix(f);
      let installment = split.installment;
      if (g !== null && h !== null && g >= 1 && h >= 1 && g <= h) {
        installment = { number: g, total: h };
      }
      const dueDayRaw = asInt(read(row, "I"));
      const dueDay = dueDayRaw !== null && dueDayRaw >= 1 && dueDayRaw <= 31 ? dueDayRaw : null;
      block.items.push({
        month: block.month,
        row,
        type: "EXPENSE",
        rawDescription: f,
        description: split.description,
        amountCents: amount === null ? 0 : toCents(amount),
        dueDay,
        installment,
        ...parseKColumn(read(row, "K")),
        inSheetTotal: true,
        valueRow: row,
      });
    } else if (!f && asNumber(read(row, "J")) !== null) {
      warnings.push(`${block.month} linha ${row}: valor em J sem descrição — ignorado`);
    }
  }

  canonicalizePaymentNames(months);
  return { months, warnings };
}

/** Unifica grafias diferentes da mesma conta ("Nubank"/"NuBank") pela mais frequente. */
function canonicalizePaymentNames(months: ParsedMonth[]) {
  const counts = new Map<string, Map<string, number>>();
  for (const m of months) {
    for (const it of m.items) {
      if (!it.paymentMethodName) continue;
      const key = normalizeText(it.paymentMethodName);
      const spellings = counts.get(key) ?? new Map<string, number>();
      spellings.set(it.paymentMethodName, (spellings.get(it.paymentMethodName) ?? 0) + 1);
      counts.set(key, spellings);
    }
  }
  const canonical = new Map<string, string>();
  for (const [key, spellings] of counts) {
    canonical.set(key, [...spellings].sort((a, b) => b[1] - a[1])[0][0]);
  }
  for (const m of months) {
    for (const it of m.items) {
      if (it.paymentMethodName) it.paymentMethodName = canonical.get(normalizeText(it.paymentMethodName))!;
    }
  }
}

/** Agrupa as parcelas em parcelamentos: mesma descrição e total, número subindo 1 a cada mês. */
export type InstallmentGroup = {
  key: string;
  type: "INCOME" | "EXPENSE";
  description: string;
  total: number;
  startMonth: MonthKey;
  items: ParsedItem[];
};

export function groupInstallments(months: ParsedMonth[]): InstallmentGroup[] {
  const byKey = new Map<string, ParsedItem[]>();
  for (const m of months) {
    for (const it of m.items) {
      if (!it.installment) continue;
      const key = `${it.type}|${normalizeText(it.description)}|${it.installment.total}`;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(it);
    }
  }

  const groups: InstallmentGroup[] = [];
  for (const [key, items] of byKey) {
    items.sort((a, b) => (a.month === b.month ? a.row - b.row : a.month < b.month ? -1 : 1));
    let group: InstallmentGroup | null = null;
    for (const it of items) {
      const n = it.installment!.number;
      const last: ParsedItem | undefined = group?.items[group.items.length - 1];
      const continues =
        group !== null &&
        last !== undefined &&
        n > last.installment!.number &&
        monthDiff(last.month, it.month) === n - last.installment!.number;
      if (!continues) {
        group = {
          key,
          type: it.type,
          description: it.description,
          total: it.installment!.total,
          startMonth: addMonths(it.month, -(n - 1)),
          items: [],
        };
        groups.push(group);
      }
      group!.items.push(it);
    }
  }
  return groups;
}
