"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { centsToDecimalString, toCents } from "@/lib/money";
import { currentMonthKey, monthToDate } from "@/lib/month";
import type { ActionResult } from "../entry-actions";

const UpdateRule = z.object({
  id: z.string().max(40),
  description: z.string().trim().min(1, "Informe a descrição").max(120),
  amount: z.string().trim().min(1, "Informe o valor"),
  dueDay: z.coerce.number().int().min(1).max(31).nullable().optional(),
  paymentMethodId: z.string().max(40).nullable().optional(),
});

async function ownedRule(householdId: string, id: string) {
  const r = await db.recurrenceRule.findFirst({ where: { id, householdId } });
  if (!r) throw new Error("Lançamento fixo não encontrado");
  return r;
}

/** Altera o fixo a partir do mês atual (lançamentos já pagos não mudam). */
export async function updateRecurrence(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = UpdateRule.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const input = parsed.data;
  let cents: number;
  try {
    cents = toCents(input.amount);
    if (cents < 0) throw new Error();
  } catch {
    return { ok: false, error: "Valor inválido" };
  }
  const rule = await ownedRule(user.householdId, input.id);
  let paymentMethodId: string | null = null;
  if (input.paymentMethodId) {
    const pm = await db.paymentMethod.findFirst({ where: { id: input.paymentMethodId, householdId: user.householdId } });
    if (!pm) return { ok: false, error: "Conta/cartão inválido" };
    paymentMethodId = pm.id;
  }
  const data = {
    description: input.description,
    amount: centsToDecimalString(cents),
    dueDay: input.dueDay ?? null,
    paymentMethodId,
  };
  await db.$transaction([
    db.recurrenceRule.update({ where: { id: rule.id }, data }),
    db.transaction.updateMany({
      where: { recurrenceRuleId: rule.id, month: { gte: monthToDate(currentMonthKey()) }, status: { not: "PAID" } },
      data,
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Encerra o fixo no mês atual: apaga os lançamentos futuros ainda não pagos. */
export async function endRecurrence(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ id: z.string().max(40) }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados inválidos" };
  const rule = await ownedRule(user.householdId, parsed.data.id);
  const current = monthToDate(currentMonthKey());
  await db.$transaction([
    db.transaction.deleteMany({ where: { recurrenceRuleId: rule.id, month: { gt: current }, status: { not: "PAID" } } }),
    db.recurrenceRule.update({ where: { id: rule.id }, data: { endMonth: current } }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}
