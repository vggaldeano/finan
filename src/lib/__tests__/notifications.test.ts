import { describe, expect, it } from "vitest";
import { accumulatedBalance, openingFor } from "../balance";
import { diffLines, entryUpdateText, statusChangeText, type EntrySnapshot } from "../change-text";
import { billDates, dateFromDueKey, dueDate, dueKey, dueTitle, dueWhen } from "../reminders";

describe("saldo inicial", () => {
  const months = [
    { month: "2026-11", balanceCents: 1000 },
    { month: "2026-12", balanceCents: -300 },
    { month: "2027-01", balanceCents: 50 },
  ];
  const opening = { startMonth: "2026-12", cents: -2000 };
  it("sem configuração soma tudo", () => {
    expect(accumulatedBalance(months, "2027-01")).toBe(750);
    expect(openingFor("2027-01", null)).toBeNull();
  });
  it("antes do mês escolhido nada muda", () => {
    expect(accumulatedBalance(months, "2026-11", opening)).toBe(1000);
  });
  it("no mês escolhido e depois parte do saldo inicial", () => {
    expect(accumulatedBalance(months, "2026-12", opening)).toBe(-2300);
    expect(accumulatedBalance(months, "2027-01", opening)).toBe(-2250);
  });
});

describe("contas a vencer", () => {
  const at = (iso: string) => billDates(new Date(iso));
  const bill = { type: "EXPENSE", status: "PENDING", month: "2026-12", dueDay: 10 } as const;
  it("usa o dia de São Paulo", () => {
    // 01h UTC do dia 10 ainda é dia 9 em São Paulo
    expect(at("2026-12-10T01:00:00Z").today).toBe("2026-12-09");
  });
  it("véspera, dia, e vencida de fora", () => {
    expect(dueWhen(bill, at("2026-12-08T12:00:00Z"))).toBeNull();
    expect(dueWhen(bill, at("2026-12-09T12:00:00Z"))).toBe("tomorrow");
    expect(dueWhen(bill, at("2026-12-10T12:00:00Z"))).toBe("today");
    expect(dueWhen(bill, at("2026-12-11T12:00:00Z"))).toBeNull();
  });
  it("paga, agendada, receita e sem dia ficam de fora", () => {
    const d = at("2026-12-10T12:00:00Z");
    expect(dueWhen({ ...bill, status: "PAID" }, d)).toBeNull();
    expect(dueWhen({ ...bill, status: "SCHEDULED" }, d)).toBeNull();
    expect(dueWhen({ ...bill, type: "INCOME" }, d)).toBeNull();
    expect(dueWhen({ ...bill, dueDay: null }, d)).toBeNull();
  });
  it("virada de mês e de ano", () => {
    const d = at("2026-12-31T12:00:00Z");
    expect(d).toEqual({ today: "2026-12-31", tomorrow: "2027-01-01", months: ["2026-12", "2027-01"] });
    expect(dueWhen({ ...bill, month: "2027-01", dueDay: 1 }, d)).toBe("tomorrow");
  });
  it("dia 31 em fevereiro vale o último dia", () => {
    expect(dueDate("2027-02", 31)).toBe("2027-02-28");
    expect(dueDate("2028-02", 31)).toBe("2028-02-29");
    const d = at("2027-02-28T12:00:00Z");
    expect(dueWhen({ ...bill, month: "2027-02", dueDay: 31 }, d)).toBe("today");
    expect(d.tomorrow).toBe("2027-03-01");
  });
  it("chave distingue véspera, dia e pessoa", () => {
    const k = dueKey("u1", "t1", "2026-12-10", "today");
    expect(k).not.toBe(dueKey("u1", "t1", "2026-12-10", "tomorrow"));
    expect(k).not.toBe(dueKey("u2", "t1", "2026-12-10", "today"));
    expect(dateFromDueKey(k)).toBe("2026-12-10");
    expect(dueTitle("Energia", "today", "2026-12-10")).toBe("Energia vence hoje (10/12)");
  });
});

describe("texto das alterações", () => {
  const e: EntrySnapshot = {
    type: "EXPENSE",
    description: "Escola",
    amountCents: 90000,
    dueDay: 5,
    status: "PENDING",
    notes: null,
    paymentMethodName: null,
  };
  it("salvar sem mudar nada não gera notificação", () => {
    expect(entryUpdateText("Tati", e, { ...e })).toBeNull();
    expect(entryUpdateText("Tati", e, { ...e }, "Vale também para os próximos meses")).toBeNull();
  });
  it("valor só no detalhe, nunca no título", () => {
    const t = entryUpdateText("Tati", e, { ...e, amountCents: 95000 })!;
    expect(t.title).toBe("Tati editou Escola");
    expect(t.detail?.replace(/\u00a0/g, " ")).toBe("Valor: de R$ 900,00 para R$ 950,00");
  });
  it("só a situação usa a frase curta", () => {
    expect(entryUpdateText("Tati", e, { ...e, status: "PAID" })?.title).toBe("Tati marcou Escola como pago");
    expect(statusChangeText("Tati", { ...e, type: "INCOME", status: "PAID" }).title).toBe("Tati marcou Escola como recebido");
  });
  it("lista cada campo alterado", () => {
    expect(diffLines(e, { ...e, dueDay: null, paymentMethodName: "Itaú", notes: "x" })).toEqual([
      "Dia: de 5 para nenhum",
      "Conta/cartão: de nenhum para Itaú",
      "Observação alterada",
    ]);
  });
});
