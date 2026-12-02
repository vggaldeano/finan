"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { changePassword } from "@/lib/auth/login";
import { requireUser } from "@/lib/auth/require-user";
import { destroyUserSessions } from "@/lib/auth/session";
import { db } from "@/lib/db";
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
    await db.paymentMethod.update({ where: { id }, data: { name, type, ...(active !== undefined ? { active } : {}) } });
  } else {
    await db.paymentMethod.create({ data: { householdId: user.householdId, name, type } });
  }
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
