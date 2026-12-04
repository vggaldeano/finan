import { describe, expect, it } from "vitest";
import { daysInMonth, totalsByDay } from "../month-days";

const item = (dueDay: number | null, amountCents: number, state: "done" | "open" | "overdue" = "open") => ({
  dueDay,
  amountCents,
  done: state === "done",
  overdue: state === "overdue",
});

describe("linha do mês", () => {
  it("conhece o tamanho de cada mês", () => {
    expect(daysInMonth("2026-12")).toBe(31);
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
  });

  it("soma por dia e separa pago, aberto e vencido", () => {
    const { days } = totalsByDay("2026-12", [item(5, 100, "done"), item(5, 50, "done"), item(5, 30), item(10, 20, "overdue")]);
    expect(days).toHaveLength(31);
    expect(days[4]).toEqual({ day: 5, doneCents: 150, openCents: 30, overdueCents: 0 });
    expect(days[9]).toEqual({ day: 10, doneCents: 0, openCents: 0, overdueCents: 20 });
  });

  it("leva o dia 31 para o fim do mês curto e separa o que não tem dia", () => {
    const { days, noDayCents } = totalsByDay("2026-02", [item(31, 100), item(null, 70)]);
    expect(days[27].openCents).toBe(100);
    expect(noDayCents).toBe(70);
  });
});
