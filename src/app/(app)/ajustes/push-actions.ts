"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { sendPush } from "@/lib/push";
import { isAllowedEndpoint, sha256 } from "@/lib/push-policy";
import type { ActionResult } from "../entry-actions";

const key = z.string().min(1).max(255).regex(/^[A-Za-z0-9_-]+=*$/);
const SubscriptionInput = z.object({
  endpoint: z.string().max(2000).refine(isAllowedEndpoint),
  p256dh: key,
  auth: key,
  notifyDue: z.boolean(),
  notifyChanges: z.boolean(),
});

/** Ativa os avisos neste aparelho ou muda quais ele recebe. */
export async function savePushSubscription(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = SubscriptionInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Este navegador não é compatível com os avisos." };
  const data = { ...parsed.data, sessionId: user.sessionId };
  const endpointHash = sha256(data.endpoint);
  await db.$transaction([
    // um endereço por aparelho: o navegador pode trocar o endereço com o tempo
    db.pushSubscription.deleteMany({ where: { sessionId: user.sessionId, endpointHash: { not: endpointHash } } }),
    db.pushSubscription.upsert({ where: { endpointHash }, create: { ...data, endpointHash }, update: data }),
  ]);
  revalidatePath("/ajustes");
  return { ok: true };
}

export async function removePushSubscription(): Promise<ActionResult> {
  const user = await requireUser();
  await db.pushSubscription.deleteMany({ where: { sessionId: user.sessionId } });
  revalidatePath("/ajustes");
  return { ok: true };
}

export async function sendTestPush(): Promise<ActionResult> {
  const user = await requireUser();
  const target = await db.pushSubscription.findFirst({
    where: { sessionId: user.sessionId },
    orderBy: { createdAt: "desc" },
  });
  if (!target) return { ok: false, error: "Ative os avisos neste aparelho primeiro." };
  const sent = await sendPush(target, { title: "finan", body: "Os avisos estão funcionando neste aparelho.", tag: "teste" });
  return sent ? { ok: true } : { ok: false, error: "Não foi possível enviar. Desative, ative de novo e repita o teste." };
}
