"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { entryUpdateText, statusChangeText } from "@/lib/change-text";
import { ensureRecurrences, recurrenceHorizon } from "@/lib/finance";
import { centsToDecimalString, formatBRL, toCents } from "@/lib/money";
import { addMonths, compareMonths, dateToMonthKey, isMonthKey, monthLabel, monthToDate } from "@/lib/month";
import { notifyChange } from "@/lib/notifications";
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
  ownerId: z.string().max(40).nullable().optional(),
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

async function checkPaymentMethod(householdId: string, id: string | null | undefined) {
  if (!id) return null;
  const pm = await db.paymentMethod.findFirst({ where: { id, householdId }, select: { id: true, name: true } });
  if (!pm) throw new Error("Conta/cartão inválido");
  return pm;
}

async function checkOwner(householdId: string, id: string | null | undefined) {
  if (!id) return null;
  const p = await db.person.findFirst({ where: { id, householdId }, select: { id: true, name: true } });
  if (!p) throw new Error("Pessoa inválida");
  return p;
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
  const paymentMethodId = (await checkPaymentMethod(user.householdId, input.paymentMethodId))?.id ?? null;
  const owner = await checkOwner(user.householdId, input.ownerId);
  const ownerId = owner?.id ?? null;
  const created = (how: string) => ({
    title: `${user.name} lançou ${input.description}${owner ? ` (${owner.name})` : ""}`,
    detail: `${input.type === "INCOME" ? "Receita" : "Despesa"} de ${formatBRL(input.amount)}, ${how}`,
  });
  const common = {
    householdId: user.householdId,
    type: input.type,
    description: input.description,
    dueDay: input.dueDay ?? null,
    paymentMethodId,
    ownerId,
    notes: input.notes || null,
    createdById: user.id,
  };
  const paidAt = input.status === "PAID" ? new Date() : null;

  if (input.mode === "single") {
    await db.$transaction(async (tx) => {
      const t = await tx.transaction.create({
        data: {
          ...common,
          amount: centsToDecimalString(input.amount),
          month: monthToDate(input.month),
          status: input.status,
          paidAt,
        },
      });
      await notifyChange(tx, user, {
        text: created(`em ${monthLabel(input.month)}`),
        month: input.month,
        transactionId: t.id,
      });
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
          ownerId,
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
      await notifyChange(tx, user, {
        text: created(`em ${total} parcelas a partir de ${monthLabel(input.month)}`),
        month: input.month,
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
      ownerId,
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
  await db.$transaction(async (tx) => {
    await tx.transaction.updateMany({ where: { recurrenceRuleId: rule.id }, data: { createdById: user.id } });
    await notifyChange(tx, user, {
      text: created(`todo mês a partir de ${monthLabel(input.month)}`),
      month: input.month,
    });
  });
  return done();
}

async function ownedTransaction(householdId: string, id: string) {
  const t = await db.transaction.findFirst({
    where: { id, householdId },
    include: { paymentMethod: { select: { name: true } }, owner: { select: { name: true } } },
  });
  if (!t) throw new Error("Lançamento não encontrado");
  return t;
}

/**
 * Lançamentos avulsos "iguais" a `t` nos meses seguintes: mesmo tipo, descrição e dono, sem parcela nem fixo,
 * ainda não pagos. É o que "este e os próximos" alcança quando o lançamento não faz parte de uma série.
 */
function followingTwins(t: { householdId: string; type: "INCOME" | "EXPENSE"; description: string; month: Date; ownerId: string | null }) {
  return {
    householdId: t.householdId,
    type: t.type,
    description: t.description,
    ownerId: t.ownerId,
    recurrenceRuleId: null,
    installmentPlanId: null,
    month: { gt: t.month },
    status: { not: "PAID" as const },
  };
}

const NOTHING_NEXT =
  "Não há lançamento igual nos meses seguintes (mesma descrição, mesmo tipo e ainda não pago). Escolha “Só este” para salvar.";

/** Se "este e os próximos" alcança algum outro mês. */
async function reachesNext(t: Parameters<typeof followingTwins>[0] & { recurrenceRuleId: string | null; installmentPlanId: string | null }) {
  if (t.recurrenceRuleId !== null || t.installmentPlanId !== null) return true;
  return (await db.transaction.count({ where: followingTwins(t) })) > 0;
}

export async function updateEntry(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = UpdateInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const input = parsed.data;
  const t = await ownedTransaction(user.householdId, input.id);
  const paymentMethod = await checkPaymentMethod(user.householdId, input.paymentMethodId);
  const paymentMethodId = paymentMethod?.id ?? null;
  const owner = await checkOwner(user.householdId, input.ownerId);
  const fields = {
    description: input.description,
    dueDay: input.dueDay ?? null,
    paymentMethodId,
    ownerId: owner?.id ?? null,
  };
  const amountStr = centsToDecimalString(input.amount);
  const statusChanged = input.status !== t.status;
  const andNext = input.scope === "future" && (await reachesNext(t));
  if (input.scope === "future" && !andNext) return { ok: false, error: NOTHING_NEXT };
  const text = entryUpdateText(
    user.name,
    { ...t, amountCents: toCents(t.amount), paymentMethodName: t.paymentMethod?.name ?? null, ownerName: t.owner?.name ?? null },
    {
      ...fields,
      type: input.type,
      amountCents: input.amount,
      status: input.status,
      notes: input.notes || null,
      paymentMethodName: paymentMethod?.name ?? null,
      ownerName: owner?.name ?? null,
    },
    andNext ? "Vale também para os próximos meses" : null,
  );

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
    if (text) {
      await notifyChange(tx, user, { text, month: dateToMonthKey(t.month), transactionId: t.id });
    }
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
        data: { description: fields.description, dueDay: fields.dueDay, paymentMethodId, ownerId: fields.ownerId },
      });
      await tx.transaction.updateMany({
        where: {
          installmentPlanId: t.installmentPlanId,
          installmentNumber: { gt: t.installmentNumber },
          status: { not: "PAID" },
        },
        data: { ...fields, amount: amountStr },
      });
    } else {
      await tx.transaction.updateMany({ where: followingTwins(t), data: { ...fields, amount: amountStr } });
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

  const month = dateToMonthKey(t.month);
  const reaches = parsed.data.scope === "future" && (await reachesNext(t));
  if (parsed.data.scope === "future" && !reaches) return { ok: false, error: NOTHING_NEXT };
  const andNext = reaches ? " e os próximos meses" : "";

  await db.$transaction(async (tx) => {
    await notifyChange(tx, user, {
      text: {
        title: `${user.name} excluiu ${t.description}`,
        detail: `${formatBRL(toCents(t.amount))}, ${monthLabel(month)}${andNext}`,
      },
      month,
      transactionId: t.id,
    });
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
      if (parsed.data.scope === "future" && !t.recurrenceRuleId && !t.installmentPlanId) {
        await tx.transaction.deleteMany({ where: followingTwins(t) });
      }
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
  const { status } = parsed.data;
  if (status === t.status) return done();
  await db.$transaction(async (tx) => {
    await tx.transaction.update({
      where: { id: t.id },
      data: { status, paidAt: status === "PAID" ? new Date() : null },
    });
    await notifyChange(tx, user, {
      text: statusChangeText(user.name, { type: t.type, description: t.description, status }),
      month: dateToMonthKey(t.month),
      transactionId: t.id,
      statusChange: { from: t.status, to: status },
    });
  });
  return done();
}
