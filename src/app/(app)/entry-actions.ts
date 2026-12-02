"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { ensureRecurrences, recurrenceHorizon } from "@/lib/finance";
import { centsToDecimalString, toCents } from "@/lib/money";
import { addMonths, compareMonths, dateToMonthKey, isMonthKey, monthToDate } from "@/lib/month";
import { buildInstallments } from "@/lib/schedule";

export type ActionResult = { ok: true } | { ok: false; error: string };

const monthKey = z.string().refine(isMonthKey, "Mês inválido");
const amount = z
  .string()
  .trim()
  .min(1, "Informe o valor")
  .transform((v, ctx) => {
    try {
      const cents = toCents(v);
      if (cents < 0) throw new Error();
      if (cents > 99_999_999_99) throw new Error();
      return cents;
    } catch {
      ctx.addIssue({ code: "custom", message: "Valor inválido" });
      return z.NEVER;
    }
  });

const baseFields = {
  type: z.enum(["INCOME", "EXPENSE"]),
  description: z.string().trim().min(1, "Informe a descrição").max(120),
  amount,
  dueDay: z.coerce.number().int().min(1).max(31).nullable().optional(),
  paymentMethodId: z.string().max(40).nullable().optional(),
  status: z.enum(["PENDING", "SCHEDULED", "PAID"]),
  notes: z.string().trim().max(500).nullable().optional(),
};

const CreateInput = z.object({
  ...baseFields,
  month: monthKey,
  mode: z.enum(["single", "installments", "recurring"]),
  installments: z.coerce.number().int().min(2).max(480).optional(),
  recurrenceEnd: monthKey.nullable().optional(),
});

const UpdateInput = z.object({
  ...baseFields,
  id: z.string().max(40),
  scope: z.enum(["this", "future"]),
});

function firstError(err: z.ZodError): string {
  return err.issues[0]?.message ?? "Dados inválidos";
}

async function checkPaymentMethod(householdId: string, id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const pm = await db.paymentMethod.findFirst({ where: { id, householdId }, select: { id: true } });
  if (!pm) throw new Error("Conta/cartão inválido");
  return pm.id;
}

function done(): ActionResult {
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function createEntry(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = CreateInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const paymentMethodId = await checkPaymentMethod(user.householdId, input.paymentMethodId);
  const common = {
    householdId: user.householdId,
    type: input.type,
    description: input.description,
    dueDay: input.dueDay ?? null,
    paymentMethodId,
    notes: input.notes || null,
    createdById: user.id,
  };
  const paidAt = input.status === "PAID" ? new Date() : null;

  if (input.mode === "single") {
    await db.transaction.create({
      data: {
        ...common,
        amount: centsToDecimalString(input.amount),
        month: monthToDate(input.month),
        status: input.status,
        paidAt,
      },
    });
    return done();
  }

  if (input.mode === "installments") {
    const total = input.installments;
    if (!total) return { ok: false, error: "Informe o número de parcelas" };
    const parts = buildInstallments({ startMonth: input.month, total, installmentCents: input.amount });
    await db.$transaction(async (tx) => {
      const plan = await tx.installmentPlan.create({
        data: {
          householdId: user.householdId,
          type: input.type,
          description: input.description,
          totalInstallments: total,
          installmentAmount: centsToDecimalString(input.amount),
          startMonth: monthToDate(input.month),
          dueDay: common.dueDay,
          paymentMethodId,
        },
      });
      await tx.transaction.createMany({
        data: parts.map((p) => ({
          ...common,
          amount: centsToDecimalString(p.amountCents),
          month: monthToDate(p.month),
          // só a 1ª parcela herda o status escolhido
          status: p.number === 1 ? input.status : "PENDING",
          paidAt: p.number === 1 ? paidAt : null,
          installmentPlanId: plan.id,
          installmentNumber: p.number,
        })),
      });
    });
    return done();
  }

  // recorrente
  if (input.recurrenceEnd && compareMonths(input.recurrenceEnd, input.month) < 0) {
    return { ok: false, error: "O mês final não pode ser antes do inicial" };
  }
  const rule = await db.recurrenceRule.create({
    data: {
      householdId: user.householdId,
      type: input.type,
      description: input.description,
      amount: centsToDecimalString(input.amount),
      dueDay: common.dueDay,
      paymentMethodId,
      startMonth: monthToDate(input.month),
      endMonth: input.recurrenceEnd ? monthToDate(input.recurrenceEnd) : null,
    },
  });
  await ensureRecurrences(user.householdId, recurrenceHorizon(input.month));
  if (input.status !== "PENDING") {
    await db.transaction.updateMany({
      where: { recurrenceRuleId: rule.id, month: monthToDate(input.month) },
      data: { status: input.status, paidAt },
    });
  }
  await db.transaction.updateMany({ where: { recurrenceRuleId: rule.id }, data: { createdById: user.id } });
  return done();
}

async function ownedTransaction(householdId: string, id: string) {
  const t = await db.transaction.findFirst({ where: { id, householdId } });
  if (!t) throw new Error("Lançamento não encontrado");
  return t;
}

export async function updateEntry(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = UpdateInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const t = await ownedTransaction(user.householdId, input.id);
  const paymentMethodId = await checkPaymentMethod(user.householdId, input.paymentMethodId);
  const fields = {
    description: input.description,
    dueDay: input.dueDay ?? null,
    paymentMethodId,
  };
  const amountStr = centsToDecimalString(input.amount);
  const statusChanged = input.status !== t.status;

  await db.$transaction(async (tx) => {
    await tx.transaction.update({
      where: { id: t.id },
      data: {
        ...fields,
        type: input.type,
        amount: amountStr,
        notes: input.notes || null,
        status: input.status,
        ...(statusChanged ? { paidAt: input.status === "PAID" ? new Date() : null } : {}),
      },
    });
    if (input.scope !== "future") return;

    if (t.recurrenceRuleId) {
      await tx.recurrenceRule.update({
        where: { id: t.recurrenceRuleId },
        data: { ...fields, amount: amountStr },
      });
      await tx.transaction.updateMany({
        where: { recurrenceRuleId: t.recurrenceRuleId, month: { gt: t.month }, status: { not: "PAID" } },
        data: { ...fields, amount: amountStr },
      });
    } else if (t.installmentPlanId && t.installmentNumber) {
      await tx.installmentPlan.update({
        where: { id: t.installmentPlanId },
        data: { description: fields.description, dueDay: fields.dueDay, paymentMethodId },
      });
      await tx.transaction.updateMany({
        where: {
          installmentPlanId: t.installmentPlanId,
          installmentNumber: { gt: t.installmentNumber },
          status: { not: "PAID" },
        },
        data: { ...fields, amount: amountStr },
      });
    }
  });
  return done();
}

const DeleteInput = z.object({ id: z.string().max(40), scope: z.enum(["this", "future"]) });

export async function deleteEntry(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = DeleteInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados inválidos" };
  const t = await ownedTransaction(user.householdId, parsed.data.id);

  await db.$transaction(async (tx) => {
    if (parsed.data.scope === "future" && t.recurrenceRuleId) {
      // encerra a recorrência no mês anterior a este
      const lastMonth = monthToDate(addMonths(dateToMonthKey(t.month), -1));
      await tx.transaction.deleteMany({
        where: { recurrenceRuleId: t.recurrenceRuleId, OR: [{ id: t.id }, { month: { gt: t.month }, status: { not: "PAID" } }] },
      });
      const rule = await tx.recurrenceRule.findUnique({ where: { id: t.recurrenceRuleId } });
      if (rule && rule.startMonth > lastMonth) {
        const left = await tx.transaction.count({ where: { recurrenceRuleId: rule.id } });
        if (left === 0) await tx.recurrenceRule.delete({ where: { id: rule.id } });
        else await tx.recurrenceRule.update({ where: { id: rule.id }, data: { endMonth: lastMonth } });
      } else if (rule) {
        await tx.recurrenceRule.update({ where: { id: rule.id }, data: { endMonth: lastMonth } });
      }
      return;
    }
    if (parsed.data.scope === "future" && t.installmentPlanId && t.installmentNumber) {
      await tx.transaction.deleteMany({
        where: { installmentPlanId: t.installmentPlanId, installmentNumber: { gte: t.installmentNumber } },
      });
    } else {
      await tx.transaction.delete({ where: { id: t.id } });
    }
    if (t.installmentPlanId) {
      const left = await tx.transaction.count({ where: { installmentPlanId: t.installmentPlanId } });
      if (left === 0) await tx.installmentPlan.delete({ where: { id: t.installmentPlanId } });
    }
  });
  return done();
}

const StatusInput = z.object({ id: z.string().max(40), status: z.enum(["PENDING", "SCHEDULED", "PAID"]) });

export async function setEntryStatus(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = StatusInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados inválidos" };
  const t = await ownedTransaction(user.householdId, parsed.data.id);
  await db.transaction.update({
    where: { id: t.id },
    data: { status: parsed.data.status, paidAt: parsed.data.status === "PAID" ? new Date() : null },
  });
  return done();
}
