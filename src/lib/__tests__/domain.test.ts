import { describe, expect, it } from "vitest";
import { accumulatedBalance, summarize } from "../balance";
import { centsToDecimalString, formatBRL, toCents } from "../money";
import {
  addMonths,
  currentMonthKey,
  monthDiff,
  monthKeyFromLabel,
  monthLabel,
  monthRange,
  monthToDate,
} from "../month";
import { buildInstallments, recurrenceMonths } from "../schedule";

describe("month", () => {
  it("soma meses atravessando o ano", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2021-01", 35)).toBe("2023-12");
  });
  it("diferença e intervalo", () => {
    expect(monthDiff("2025-11", "2026-02")).toBe(3);
    expect(monthRange("2026-11", "2027-01")).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
  it("converte o título da planilha", () => {
    expect(monthKeyFromLabel("Março de 2021")).toBe("2021-03");
    expect(monthKeyFromLabel("Marco de 2021")).toBe("2021-03");
    expect(monthKeyFromLabel("Saldo")).toBeNull();
    expect(monthLabel("2026-12")).toBe("Dezembro de 2026");
  });
  it("data do dia 1 em UTC", () => {
    expect(monthToDate("2026-12").toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
  it("mês corrente no fuso de São Paulo", () => {
    // 01/12 01:00 UTC ainda é 30/11 em São Paulo
    expect(currentMonthKey(new Date("2026-12-01T01:00:00Z"))).toBe("2026-11");
  });
});

describe("money", () => {
  it("converte em centavos sem erro de arredondamento", () => {
    expect(toCents(34.340000000000003)).toBe(3434);
    expect(toCents("1.234,56")).toBe(123456);
    expect(toCents("1234.56")).toBe(123456);
    expect(toCents(null)).toBe(0);
  });
  it("formata", () => {
    expect(centsToDecimalString(-15343)).toBe("-153.43");
    expect(formatBRL(123456).replace(/\s/g, " ")).toBe("R$ 1.234,56");
  });
});

describe("parcelas e recorrências", () => {
  it("divide o total e põe a sobra na 1ª parcela", () => {
    const p = buildInstallments({ startMonth: "2026-11", total: 3, totalCents: 10000 });
    expect(p.map((x) => x.amountCents)).toEqual([3334, 3333, 3333]);
    expect(p.map((x) => x.month)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(p.map((x) => x.number)).toEqual([1, 2, 3]);
  });
  it("usa valor fixo da parcela", () => {
    const p = buildInstallments({ startMonth: "2025-01", total: 36, installmentCents: 255000 });
    expect(p).toHaveLength(36);
    expect(p[35]).toEqual({ month: "2027-12", number: 36, amountCents: 255000 });
  });
  it("recorrência respeita início, fim e janela", () => {
    expect(recurrenceMonths({ startMonth: "2026-10" }, "2026-12", "2027-02")).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
    expect(recurrenceMonths({ startMonth: "2027-01", endMonth: "2027-01" }, "2026-12", "2027-03")).toEqual([
      "2027-01",
    ]);
    expect(recurrenceMonths({ startMonth: "2026-01", endMonth: "2026-06" }, "2026-12", "2027-03")).toEqual([]);
  });
});

describe("saldo", () => {
  it("resume como a planilha (jan/2021: saldo -153,43)", () => {
    const s = summarize([
      { month: "2021-01", type: "INCOME", status: "PAID", amountCents: 1894697 },
      { month: "2021-01", type: "EXPENSE", status: "PAID", amountCents: 1900000 },
      { month: "2021-01", type: "EXPENSE", status: "PENDING", amountCents: 10040 },
    ]);
    expect(s.balanceCents).toBe(-15343);
    expect(s.paidCents).toBe(1900000);
    expect(s.toPayCents).toBe(10040);
  });
  it("acumula os meses anteriores", () => {
    const months = [
      { month: "2026-10", balanceCents: 100 },
      { month: "2026-11", balanceCents: -50 },
      { month: "2026-12", balanceCents: 30 },
    ];
    expect(accumulatedBalance(months, "2026-11")).toBe(50);
  });
});
