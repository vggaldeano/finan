import ExcelJS from "exceljs";
import type { CellReader, CellValue, FormulaReader } from "./parse";

/** Converte o valor de uma célula do exceljs no valor já calculado (resultado da fórmula). */
export function normalizeCell(value: ExcelJS.CellValue): CellValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "string") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return null;
  if (typeof value === "object") {
    if ("result" in value) {
      const r = (value as { result?: unknown }).result;
      if (typeof r === "number" || typeof r === "string") return r;
      return null;
    }
    if ("richText" in value) return value.richText.map((p) => p.text).join("");
    if ("text" in value && typeof value.text === "string") return value.text;
  }
  return null;
}

export async function openPlanilha(
  file: string,
  sheetName = "Mensal",
): Promise<{ read: CellReader; formula: FormulaReader; lastRow: number }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet(sheetName) ?? wb.worksheets[0];
  if (!ws) throw new Error("A planilha não tem abas");
  return {
    read: (row, col) => normalizeCell(ws.getCell(`${col}${row}`).value),
    formula: (row, col) => {
      const cell = ws.getCell(`${col}${row}`);
      return cell.type === ExcelJS.ValueType.Formula ? (cell.formula ?? null) : null;
    },
    lastRow: ws.rowCount,
  };
}
