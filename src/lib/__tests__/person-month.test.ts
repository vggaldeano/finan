import { describe, expect, it } from "vitest";
import { carryPair, monthClosing, monthName, settlementNotice } from "../person-month";
import { personTotals, settlementDescription } from "../person-statement";

const item = (type: "INCOME" | "EXPENSE", amountCents: number, paid = true, isSettlement = false) => ({
  type,
  amountCents,
  status: paid ? ("PAID" as const) : ("PENDING" as const),
  isSettlement,
});
// dois aluguéis de R$ 4.500 e as contas dela
const rents = [item("INCOME", 450000), item("INCOME", 450000)];

describe("acerto do mês", () => {
  it("sobrou: devolver a diferença", () => {
    const c = monthClosing([...rents, item("EXPENSE", 84926), item("EXPENSE", 3300)]);
    expect(c.receivedCents).toBe(900000);
    expect(c.paidCents).toBe(88226);
    expect(c.doneCents).toBe(811774);
    expect(c.expectedCents).toBe(811774);
    expect(c.openCount).toBe(0);
  });

  it("com contas em aberto, previsto e realizado diferem", () => {
    const c = monthClosing([...rents, item("EXPENSE", 100000), item("EXPENSE", 200000, false)]);
    expect(c.doneCents).toBe(800000);
    expect(c.expectedCents).toBe(600000);
    expect(c.openCount).toBe(1);
  });

  it("faltou: cobrar dela", () => {
    const c = monthClosing([...rents, item("EXPENSE", 950000)]);
    expect(c.doneCents).toBe(-50000);
  });

  it("o repasse fecha o mês, e o acerto parcial deixa o resto", () => {
    expect(monthClosing([...rents, item("EXPENSE", 100000), item("EXPENSE", 800000, true, true)]).doneCents).toBe(0);
    const partial = monthClosing([...rents, item("EXPENSE", 100000), item("EXPENSE", 500000, true, true)]);
    expect(partial.doneCents).toBe(300000);
    expect(partial.settledCents).toBe(-500000);
    // acerto não conta como saída
    expect(partial.expenseCents).toBe(100000);
  });

  it("passar a falta adiante zera este mês, desconta no próximo e não muda o total", () => {
    const [here, next] = carryPair("2027-01", 50000);
    expect(here).toEqual({ month: "2027-01", type: "INCOME", amountCents: 50000, description: "Falta passada para fevereiro de 2027" });
    expect(next).toEqual({ month: "2027-02", type: "EXPENSE", amountCents: 50000, description: "Falta vinda de janeiro de 2027" });
    const jan = [...rents, item("EXPENSE", 950000)];
    const feb = [...rents, item("EXPENSE", 100000)];
    const settle = (p: typeof here) => item(p.type, p.amountCents, true, true);
    expect(monthClosing([...jan, settle(here)]).doneCents).toBe(0);
    expect(monthClosing([...feb, settle(next)]).doneCents).toBe(750000);
    expect(personTotals([...jan, ...feb, settle(here), settle(next)]).doneBalanceCents).toBe(personTotals([...jan, ...feb]).doneBalanceCents);
  });
});

describe("quando avisar do acerto", () => {
  const open = [...rents, item("EXPENSE", 100000), item("EXPENSE", 50000, false)];
  it("no mês atual, só quando tudo já aconteceu", () => {
    expect(settlementNotice(open, "2027-01", "2027-01")).toBeNull();
    expect(settlementNotice([...rents, item("EXPENSE", 100000)], "2027-01", "2027-01")).toEqual({ type: "EXPENSE", amountCents: 800000 });
  });
  it("mês que já passou avisa com o que aconteceu, mesmo com algo em aberto", () => {
    expect(settlementNotice(open, "2027-01", "2027-02")).toEqual({ type: "EXPENSE", amountCents: 800000 });
  });
  it("mês acertado, mês futuro e mês vazio não avisam", () => {
    expect(settlementNotice([...rents, item("EXPENSE", 900000, true, true)], "2027-01", "2027-02")).toBeNull();
    expect(settlementNotice(rents, "2027-03", "2027-02")).toBeNull();
    expect(settlementNotice([], "2027-01", "2027-02")).toBeNull();
  });
  it("faltou: aviso de cobrar", () => {
    expect(settlementNotice([...rents, item("EXPENSE", 950000)], "2027-01", "2027-02")).toEqual({ type: "INCOME", amountCents: 50000 });
  });
});

describe("textos do acerto", () => {
  it("nomeia o mês", () => {
    expect(monthName("2027-01")).toBe("janeiro de 2027");
    expect(settlementDescription("EXPENSE", "Mãe", "janeiro de 2027")).toBe("Repasse para Mãe, janeiro de 2027");
    expect(settlementDescription("INCOME", "Mãe")).toBe("Reembolso de Mãe");
  });
});
