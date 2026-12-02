import { describe, expect, it } from "vitest";
import { groupInstallments, parseKColumn, parsePlanilha, splitInstallmentSuffix, type CellValue } from "../parse";
import { reconcile } from "../reconcile";

/** Monta uma planilha falsa: { "C2": "Janeiro de 2021", ... } */
function sheet(cells: Record<string, CellValue>, formulas: Record<string, string> = {}) {
  const lastRow = Math.max(...Object.keys(cells).map((k) => Number(k.replace(/^[A-Z]+/, ""))));
  return {
    read: (row: number, col: string) => cells[`${col}${row}`] ?? null,
    formula: (row: number, col: string) => formulas[`${col}${row}`] ?? null,
    lastRow,
  };
}

describe("coluna K e sufixo de parcela", () => {
  it("separa status de conta/cartão", () => {
    expect(parseKColumn("OK")).toEqual({ kStatus: "OK", paymentMethodName: null });
    expect(parseKColumn("Não Pago")).toEqual({ kStatus: "NAO_PAGO", paymentMethodName: null });
    expect(parseKColumn("Agendado")).toEqual({ kStatus: "AGENDADO", paymentMethodName: null });
    expect(parseKColumn("*NuBank")).toEqual({ kStatus: null, paymentMethodName: "NuBank" });
    expect(parseKColumn("---")).toEqual({ kStatus: null, paymentMethodName: null });
    expect(parseKColumn(null)).toEqual({ kStatus: null, paymentMethodName: null });
  });
  it("lê n/N no fim da descrição", () => {
    expect(splitInstallmentSuffix("Financiamento Apto 17/360")).toEqual({
      description: "Financiamento Apto",
      installment: { number: 17, total: 360 },
    });
    expect(splitInstallmentSuffix("TV + Internet").installment).toBeNull();
  });
});

describe("parsePlanilha", () => {
  const s = sheet(
    {
      C2: "Janeiro de 2021",
      C4: "Receita", F4: "Despesa",
      C5: "Salário", D5: 6229.43, F5: "Condominio", I5: 1, J5: 864.9, K5: "OK",
      C6: "13", D6: 1000, F6: "Pós Gal", G6: 1, H6: 24, I6: 10, J6: 1782.25, K6: "OK",
      C7: "PLR", F7: "Cartão Nubank", I7: 19, J7: 100, K7: "Itaú",
      D8: 500, F8: "IPTU", I8: 25,
      C9: "Vale", D9: 770,
      C24: "Saldo", D24: 7729.43, F24: "Saldo", J24: 2747.15, K24: 2647.15,
      D26: "SALDO", F26: 4982.28,
      C30: "Fevereiro de 2021",
      F32: "Despesa",
      C33: "Saldo Anterior",
      F33: "Pós Gal 2/24", G33: 2, H33: 24, I33: 10, J33: 1782.25,
      C36: "Receita",
      C37: "Corolla Cross 1/36", D37: 2550,
      C38: "Total", D38: 2550,
      C44: "Saldo", D44: 2550, F44: "Saldo", J44: 1782.25, K44: 0,
      D46: "SALDO", F46: 767.75,
    },
    { D24: "SUM(D5:D8)", D38: "SUM(D37:D37)", D44: "D38+D34" },
  );
  const { months, warnings } = parsePlanilha(s.read, s.lastRow, s.formula);

  it("lê os blocos mensais", () => {
    expect(months.map((m) => m.month)).toEqual(["2021-01", "2021-02"]);
    expect(warnings).toEqual([]);
  });

  it("lê receitas, incluindo rótulo numérico e valor na linha de baixo", () => {
    const inc = months[0].items.filter((i) => i.type === "INCOME");
    expect(inc.map((i) => [i.rawDescription, i.amountCents, i.inSheetTotal])).toEqual([
      ["Salário", 622943, true],
      ["13", 100000, true],
      ["PLR", 50000, true],
      ["Vale", 77000, false], // fora do SUM(D5:D8)
    ]);
  });

  it("lê despesas com dia, parcela, status e conta", () => {
    const exp = months[0].items.filter((i) => i.type === "EXPENSE");
    expect(exp).toHaveLength(4);
    expect(exp[1]).toMatchObject({ description: "Pós Gal", installment: { number: 1, total: 24 }, dueDay: 10 });
    expect(exp[2]).toMatchObject({ kStatus: null, paymentMethodName: "Itaú" });
    expect(exp[3]).toMatchObject({ description: "IPTU", amountCents: 0 });
  });

  it("confere os totais com a planilha", () => {
    const checks = reconcile(months);
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(months[0].sheetTotals.balanceCents).toBe(498228);
  });

  it("agrupa parcelas consecutivas em um parcelamento", () => {
    const groups = groupInstallments(months);
    const pos = groups.find((g) => g.description === "Pós Gal")!;
    expect(pos.items.map((i) => i.month)).toEqual(["2021-01", "2021-02"]);
    expect(pos.startMonth).toBe("2021-01");
    const corolla = groups.find((g) => g.description === "Corolla Cross")!;
    expect(corolla.type).toBe("INCOME");
    expect(corolla.total).toBe(36);
  });
});
