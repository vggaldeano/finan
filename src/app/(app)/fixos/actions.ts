"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { diffLines } from "@/lib/change-text";
import { db } from "@/lib/db";
import { centsToDecimalString, toCents } from "@/lib/money";
import { currentMonthKey, monthLabel, monthToDate } from "@/lib/month";
import { notifyChange } from "@/lib/notifications";
import type { ActionResult } from "../entry-actions";

const UpdateRule = z.object({
  id: z.string().max(40),
  description: z.string().trim().min(1, "Informe a descrição").max(120),
  amount: z.string().trim().min(1, "Informe o valor"),
  dueDay: z.coerce.number().int().min(1).max(31).nullable().optional(),
  paymentMethodId: z.string().max(40).nullable().optional(),
  ownerId: z.string().max(40).nullable().optional(),
});

async function ownedRule(householdId: string, id: string) {
  const r = await db.recurrenceRule.findFirst({
    where: { id, householdId },
    include: { paymentMethod: { select: { name: true } }, owner: { select: { name: true } } },
  });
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
  let paymentMethodName: string | null = null;
  if (input.paymentMethodId) {
    const pm = await db.paymentMethod.findFirst({ where: { id: input.paymentMethodId, householdId: user.householdId } });
    if (!pm) return { ok: false, error: "Conta/cartão inválido" };
    paymentMethodId = pm.id;
    paymentMethodName = pm.name;
  }
  let owner: { id: string; name: string } | null = null;
  if (input.ownerId) {
    owner = await db.person.findFirst({ where: { id: input.ownerId, householdId: user.householdId }, select: { id: true, name: true } });
    if (!owner) return { ok: false, error: "Pessoa inválida" };
  }
  const data = {
    description: input.description,
    amount: centsToDecimalString(cents),
    dueDay: input.dueDay ?? null,
    paymentMethodId,
    ownerId: owner?.id ?? null,
  };
  const lines = diffLines(
    {
      description: rule.description,
      amountCents: toCents(rule.amount),
      dueDay: rule.dueDay,
      paymentMethodName: rule.paymentMethod?.name ?? null,
      ownerName: rule.owner?.name ?? null,
    },
    { description: data.description, amountCents: cents, dueDay: data.dueDay, paymentMethodName, ownerName: owner?.name ?? null },
  );
  await db.$transaction(async (tx) => {
    await tx.recurrenceRule.update({ where: { id: rule.id }, data });
    await tx.transaction.updateMany({
      where: { recurrenceRuleId: rule.id, month: { gte: monthToDate(currentMonthKey()) }, status: { not: "PAID" } },
      data,
    });
    if (lines.length > 0) {
      await notifyChange(tx, user, {
        text: { title: `${user.name} editou o fixo ${rule.description}`, detail: lines.join("\n") },
        month: currentMonthKey(),
      });
    }
  });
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
  await db.$transaction(async (tx) => {
    await tx.transaction.deleteMany({
      where: { recurrenceRuleId: rule.id, month: { gt: current }, status: { not: "PAID" } },
    });
    await tx.recurrenceRule.update({ where: { id: rule.id }, data: { endMonth: current } });
    await notifyChange(tx, user, {
      text: {
        title: `${user.name} encerrou o fixo ${rule.description}`,
        detail: `Último mês: ${monthLabel(currentMonthKey())}`,
      },
      month: currentMonthKey(),
    });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
