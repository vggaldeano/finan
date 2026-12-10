"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { centsToDecimalString, formatBRL, toCents } from "@/lib/money";
import { currentMonthKey, monthToDate, todayDayOfMonth } from "@/lib/month";
import { notifyChange } from "@/lib/notifications";
import { personDoneBalance } from "@/lib/person-balance";
import { settlementDescription, settlementFor } from "@/lib/person-statement";
import type { ActionResult } from "../entry-actions";

const SettleInput = z.object({
  personId: z.string().max(40),
  amount: z.string().trim().min(1, "Informe o valor"),
  paymentMethodId: z.string().max(40).nullable().optional(),
});

/**
 * Registra o acerto com a pessoa, já pago, no mês atual: repasse (sobra dela conosco) ou
 * reembolso (ela devolve o que adiantamos). O valor pode ser menor que o saldo (acerto parcial).
 */
export async function settlePerson(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = SettleInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const input = parsed.data;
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
  if (input.paymentMethodId) {
    const pm = await db.paymentMethod.findFirst({ where: { id: input.paymentMethodId, householdId: user.householdId } });
    if (!pm) return { ok: false, error: "Conta/cartão inválido" };
    paymentMethodId = pm.id;
  }

  const balance = await personDoneBalance(user.householdId, person.id);
  const settlement = settlementFor(balance);
  if (!settlement) return { ok: false, error: `Nada a acertar com ${person.name}` };
  if (cents > settlement.amountCents) {
    return { ok: false, error: `O valor passa do saldo (${formatBRL(settlement.amountCents)})` };
  }

  const description = settlementDescription(settlement.type, person.name);
  const month = currentMonthKey();
  await db.$transaction(async (tx) => {
    const t = await tx.transaction.create({
      data: {
        householdId: user.householdId,
        type: settlement.type,
        description,
        amount: centsToDecimalString(cents),
        month: monthToDate(month),
        dueDay: todayDayOfMonth(),
        status: "PAID",
        paidAt: new Date(),
        paymentMethodId,
        ownerId: person.id,
        isSettlement: true,
        createdById: user.id,
      },
    });
    await notifyChange(tx, user, {
      text: { title: `${user.name} registrou ${description}`, detail: formatBRL(cents) },
      month,
      transactionId: t.id,
    });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
