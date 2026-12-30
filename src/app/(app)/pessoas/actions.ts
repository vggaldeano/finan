"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { centsToDecimalString, formatBRL, toCents } from "@/lib/money";
import { compareMonths, currentMonthKey, isMonthKey, monthToDate, todayDayOfMonth } from "@/lib/month";
import { notifyChange } from "@/lib/notifications";
import { carryPair, monthClosing, monthName } from "@/lib/person-month";
import { settlementDescription, settlementFor } from "@/lib/person-statement";
import type { ActionResult } from "../entry-actions";

const SettleInput = z.object({
  personId: z.string().max(40),
  month: z.string().refine(isMonthKey, "Mês inválido"),
  /** settle = repasse ou reembolso; carry = passar para o mês seguinte o que ela ficou devendo. */
  kind: z.enum(["settle", "carry"]),
  amount: z.string().trim().min(1, "Informe o valor"),
  paymentMethodId: z.string().max(40).nullable().optional(),
});

/**
 * Fecha o mês com a pessoa, já pago, no próprio mês: repasse (sobrou dinheiro dela conosco),
 * reembolso (ela devolve o que adiantamos) ou a falta passada para o mês seguinte.
 * O valor pode ser menor que o saldo do mês (acerto parcial), nunca maior.
 */
export async function settlePerson(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = SettleInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const input = parsed.data;
  if (compareMonths(input.month, currentMonthKey()) > 0) return { ok: false, error: "Só dá para acertar um mês que já começou" };
  let cents: number;
  try {
    cents = toCents(input.amount);
  } catch {
    return { ok: false, error: "Valor inválido" };
  }
  if (cents <= 0) return { ok: false, error: "Valor inválido" };

  const person = await db.person.findFirst({ where: { id: input.personId, householdId: user.householdId } });
  if (!person) return { ok: false, error: "Pessoa não encontrada" };
  let paymentMethodId: string | null = null;
  if (input.paymentMethodId && input.kind === "settle") {
    const pm = await db.paymentMethod.findFirst({ where: { id: input.paymentMethodId, householdId: user.householdId } });
    if (!pm) return { ok: false, error: "Conta/cartão inválido" };
    paymentMethodId = pm.id;
  }

  const rows = await db.transaction.findMany({
    where: { householdId: user.householdId, ownerId: person.id, month: monthToDate(input.month) },
    select: { type: true, status: true, isSettlement: true, amount: true },
  });
  const closing = monthClosing(rows.map((r) => ({ ...r, amountCents: toCents(r.amount) })));
  const settlement = settlementFor(closing.doneCents);
  const label = monthName(input.month);
  if (!settlement) return { ok: false, error: `${label.charAt(0).toUpperCase()}${label.slice(1)} já está acertado com ${person.name}` };
  if (cents > settlement.amountCents) return { ok: false, error: `O valor passa do saldo do mês (${formatBRL(settlement.amountCents)})` };
  if (input.kind === "carry" && settlement.type !== "INCOME") return { ok: false, error: "Só dá para passar adiante quando ela ficou devendo" };

  const today = input.month === currentMonthKey() ? todayDayOfMonth() : null;
  const common = {
    householdId: user.householdId,
    status: "PAID" as const,
    paidAt: new Date(),
    ownerId: person.id,
    isSettlement: true,
    createdById: user.id,
  };
  const entries =
    input.kind === "carry"
      ? carryPair(input.month, cents).map((p) => ({ ...p, paymentMethodId: null, dueDay: null }))
      : [{ month: input.month, type: settlement.type, amountCents: cents, description: settlementDescription(settlement.type, person.name, label), paymentMethodId, dueDay: today }];

  await db.$transaction(async (tx) => {
    let firstId: string | null = null;
    for (const e of entries) {
      const t = await tx.transaction.create({
        data: { ...common, type: e.type, description: e.description, amount: centsToDecimalString(e.amountCents), month: monthToDate(e.month), dueDay: e.dueDay, paymentMethodId: e.paymentMethodId },
      });
      firstId ??= t.id;
    }
    await notifyChange(tx, user, {
      text: {
        title: input.kind === "carry" ? `${user.name} passou para o mês seguinte a falta de ${label} de ${person.name}` : `${user.name} registrou ${entries[0].description}`,
        detail: formatBRL(cents),
      },
      month: input.month,
      transactionId: firstId,
    });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
