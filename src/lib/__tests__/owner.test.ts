import { describe, expect, it } from "vitest";
import { defaultOwnerId, ownerParam, ownerWhere, parseOwnerFilter, query } from "../owner";
import { personTotals, settlementDescription, settlementFor } from "../person-statement";

const people = [{ id: "p1", name: "Mãe" }];

describe("filtro de quem", () => {
  it("lê o ?de=", () => {
    expect(parseOwnerFilter(undefined, people)).toEqual({ kind: "nosso" });
    expect(parseOwnerFilter("todos", people)).toEqual({ kind: "todos" });
    expect(parseOwnerFilter("p1", people)).toEqual({ kind: "pessoa", id: "p1", name: "Mãe" });
    // pessoa desconhecida ou de outro orçamento vale como "nosso"
    expect(parseOwnerFilter("outra", people)).toEqual({ kind: "nosso" });
    expect(parseOwnerFilter(["p1"], people)).toEqual({ kind: "nosso" });
  });

  it("vira condição de consulta, parâmetro e dono padrão", () => {
    const mae = parseOwnerFilter("p1", people);
    expect(ownerWhere({ kind: "nosso" })).toEqual({ ownerId: null });
    expect(ownerWhere(mae)).toEqual({ ownerId: "p1" });
    expect(ownerWhere({ kind: "todos" })).toEqual({});
    expect(ownerParam({ kind: "nosso" })).toBeNull();
    expect(ownerParam(mae)).toBe("p1");
    expect(ownerParam({ kind: "todos" })).toBe("todos");
    expect(defaultOwnerId(mae)).toBe("p1");
    expect(defaultOwnerId({ kind: "todos" })).toBeNull();
  });

  it("monta o endereço sem parâmetros vazios", () => {
    expect(query({ de: "p1", conta: null })).toBe("?de=p1");
    expect(query({ de: null })).toBe("");
  });
});

describe("extrato da pessoa", () => {
  const item = (type: "INCOME" | "EXPENSE", amountCents: number, paid = true, isSettlement = false) => ({
    type,
    amountCents,
    status: paid ? ("PAID" as const) : ("PENDING" as const),
    isSettlement,
  });

  it("entrou mais do que saiu: transferir para ela", () => {
    const t = personTotals([item("INCOME", 150000), item("EXPENSE", 30000), item("EXPENSE", 32000, false)]);
    expect(t.incomeCents).toBe(150000);
    expect(t.expenseCents).toBe(62000);
    expect(t.doneBalanceCents).toBe(120000);
    expect(t.balanceCents).toBe(88000);
    expect(settlementFor(t.doneBalanceCents)).toEqual({ type: "EXPENSE", amountCents: 120000 });
  });

  it("saiu mais do que entrou: cobrar dela", () => {
    const t = personTotals([item("INCOME", 10000), item("EXPENSE", 44000)]);
    expect(t.doneBalanceCents).toBe(-34000);
    expect(settlementFor(t.doneBalanceCents)).toEqual({ type: "INCOME", amountCents: 34000 });
  });

  it("acerto zera o saldo e fica fora de entradas e saídas", () => {
    const t = personTotals([item("INCOME", 150000), item("EXPENSE", 30000), item("EXPENSE", 120000, true, true)]);
    expect(t.doneBalanceCents).toBe(0);
    expect(t.expenseCents).toBe(30000);
    expect(t.settlementsCents).toBe(-120000);
    expect(settlementFor(0)).toBeNull();
  });

  it("descreve o acerto", () => {
    expect(settlementDescription("EXPENSE", "Mãe")).toBe("Repasse para Mãe");
    expect(settlementDescription("INCOME", "Mãe")).toBe("Reembolso de Mãe");
  });
});
