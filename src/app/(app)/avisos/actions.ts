"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import type { ActionResult } from "../entry-actions";

export async function markRead(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ id: z.string().max(40) }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados inválidos" };
  await db.notification.updateMany({
    where: { id: parsed.data.id, userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** `upTo`: hora em que a lista foi aberta. O que chegou depois continua como não lido. */
export async function markAllRead(raw: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ upTo: z.coerce.date() }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Dados inválidos" };
  await db.notification.updateMany({
    where: { userId: user.id, readAt: null, createdAt: { lte: parsed.data.upTo } },
    data: { readAt: new Date() },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
