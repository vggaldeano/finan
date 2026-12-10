"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { changePassword } from "@/lib/auth/login";
import { requireUser } from "@/lib/auth/require-user";
import { destroyUserSessions } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getOpeningBalance } from "@/lib/finance";
import { centsToDecimalString, formatBRL, toCents } from "@/lib/money";
import { isMonthKey, monthLabel, monthToDate } from "@/lib/month";
import { notifyChange } from "@/lib/notifications";
import type { ActionResult } from "../entry-actions";

const MethodInput = z.object({
  id: z.string().max(40).optional(),
  name: z.string().trim().min(1, "Informe o nome").max(60),
  type: z.enum(["CARTAO", "CONTA", "PIX", "DINHEIRO", "OUTRO"]),
  active: z.boolean().optional(),
});

export async function savePaymentMethod(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = MethodInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const { id, name, type, active } = parsed.data;
  const clash = await db.paymentMethod.findFirst({
    where: { householdId: user.householdId, name, ...(id ? { id: { not: id } } : {}) },
  });
  if (clash) return { ok: false, error: "Já existe uma conta/cartão com esse nome" };
  if (id) {
    const own = await db.paymentMethod.findFirst({ where: { id, householdId: user.householdId } });
    if (!own) return { ok: false, error: "Conta/cartão não encontrado" };
    const nextActive = active ?? own.active;
    const changes = [
      ...(own.name !== name ? [`Nome: de ${own.name} para ${name}`] : []),
      ...(own.type !== type ? ["Tipo alterado"] : []),
      ...(own.active !== nextActive ? [nextActive ? "Reativada" : "Desativada"] : []),
    ];
    await db.$transaction(async (tx) => {
      await tx.paymentMethod.update({ where: { id }, data: { name, type, active: nextActive } });
      if (changes.length > 0) {
        await notifyChange(tx, user, {
          text: { title: `${user.name} editou a conta/cartão ${own.name}`, detail: changes.join("\n") },
        });
      }
    });
  } else {
    await db.$transaction(async (tx) => {
      await tx.paymentMethod.create({ data: { householdId: user.householdId, name, type } });
      await notifyChange(tx, user, {
        text: { title: `${user.name} adicionou a conta/cartão ${name}`, detail: null },
      });
    });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const DeleteMethodInput = z.object({ id: z.string().max(40) });

/** Os lançamentos, fixos e parcelamentos continuam; o banco só tira deles a conta/cartão (onDelete: SetNull). */
export async function deletePaymentMethod(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = DeleteMethodInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados inválidos" };
  const own = await db.paymentMethod.findFirst({ where: { id: parsed.data.id, householdId: user.householdId } });
  if (!own) return { ok: false, error: "Conta/cartão não encontrado" };
  await db.$transaction(async (tx) => {
    // deleteMany: se a outra pessoa excluiu no mesmo instante, não há erro nem aviso repetido
    const { count } = await tx.paymentMethod.deleteMany({ where: { id: own.id, householdId: user.householdId } });
    if (count === 0) return;
    await notifyChange(tx, user, {
      text: { title: `${user.name} excluiu a conta/cartão ${own.name}`, detail: null },
    });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

const OpeningInput = z
  .object({
    month: z.string().refine(isMonthKey, "Escolha o mês"),
    amount: z.string().trim().max(20),
    negative: z.boolean(),
  })
  .nullable();

/** Recomeça o saldo acumulado em um mês, com um saldo inicial. `null` volta a somar todo o histórico. */
export async function saveOpeningBalance(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = OpeningInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const input = parsed.data;
  let cents = 0;
  if (input) {
    try {
      cents = toCents(input.amount);
    } catch {
      return { ok: false, error: "Valor inválido" };
    }
    if (cents < 0 || cents > 99_999_999_99) return { ok: false, error: "Valor inválido" };
    if (input.negative && cents > 0) cents = -cents;
  }
  const before = await getOpeningBalance(user.householdId);
  const same = input ? before?.startMonth === input.month && before.cents === cents : before === null;
  if (same) return { ok: true };

  await db.$transaction(async (tx) => {
    await tx.household.update({
      where: { id: user.householdId },
      data: { balanceStartMonth: input ? monthToDate(input.month) : null, openingBalance: centsToDecimalString(cents) },
    });
    await notifyChange(tx, user, {
      text: {
        title: `${user.name} mudou o saldo acumulado`,
        detail: input
          ? `Recomeça em ${monthLabel(input.month)} com ${formatBRL(cents)}`
          : "Voltou a somar todo o histórico",
      },
      month: input?.month ?? null,
    });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

const PasswordInput = z.object({
  current: z.string().min(1, "Informe a senha atual").max(256),
  next: z.string().max(256),
  confirm: z.string().max(256),
});

export async function changePasswordAction(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = PasswordInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  if (parsed.data.next !== parsed.data.confirm) return { ok: false, error: "A confirmação não confere" };
  const problem = await changePassword(user.id, parsed.data.current, parsed.data.next);
  if (problem) return { ok: false, error: problem };
  // trocar a senha encerra as sessões nos outros aparelhos
  await destroyUserSessions(user.id, user.sessionId);
  revalidatePath("/ajustes");
  return { ok: true };
}

export async function logoutOtherDevices(): Promise<ActionResult> {
  const user = await requireUser();
  await destroyUserSessions(user.id, user.sessionId);
  revalidatePath("/ajustes");
  return { ok: true };
}

const PersonInput = z.object({
  id: z.string().max(40).optional(),
  name: z.string().trim().min(1, "Informe o nome").max(40),
});

/** Pessoa de fora da família cujo dinheiro é controlado aqui (ex.: "Mãe"). */
export async function savePerson(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = PersonInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const { id, name } = parsed.data;
  const clash = await db.person.findFirst({
    where: { householdId: user.householdId, name, ...(id ? { id: { not: id } } : {}) },
  });
  if (clash) return { ok: false, error: "Já existe alguém com esse nome" };
  if (id) {
    const own = await db.person.findFirst({ where: { id, householdId: user.householdId } });
    if (!own) return { ok: false, error: "Pessoa não encontrada" };
    if (own.name === name) return { ok: true };
    await db.$transaction(async (tx) => {
      await tx.person.update({ where: { id }, data: { name } });
      await notifyChange(tx, user, { text: { title: `${user.name} renomeou ${own.name} para ${name}`, detail: null } });
    });
  } else {
    await db.$transaction(async (tx) => {
      await tx.person.create({ data: { householdId: user.householdId, name } });
      await notifyChange(tx, user, { text: { title: `${user.name} adicionou ${name} às pessoas controladas`, detail: null } });
    });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Só sai quem não tem lançamentos, fixos nem parcelamentos: nada dela vira "nosso" sem querer. */
export async function deletePerson(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ id: z.string().max(40) }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados inválidos" };
  const own = await db.person.findFirst({ where: { id: parsed.data.id, householdId: user.householdId } });
  if (!own) return { ok: false, error: "Pessoa não encontrada" };
  const [entries, rules, plans] = await Promise.all([
    db.transaction.count({ where: { ownerId: own.id } }),
    db.recurrenceRule.count({ where: { ownerId: own.id } }),
    db.installmentPlan.count({ where: { ownerId: own.id } }),
  ]);
  if (entries + rules + plans > 0) {
    return {
      ok: false,
      error: `${own.name} ainda tem ${entries} lançamento(s). Exclua-os ou passe-os para "Nosso" antes de excluir.`,
    };
  }
  await db.$transaction(async (tx) => {
    const { count } = await tx.person.deleteMany({ where: { id: own.id, householdId: user.householdId } });
    if (count === 0) return;
    await notifyChange(tx, user, { text: { title: `${user.name} excluiu ${own.name} das pessoas controladas`, detail: null } });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
