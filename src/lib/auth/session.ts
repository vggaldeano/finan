import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db } from "../db";
import { SESSION_COOKIE } from "./cookie";
import { hashSessionToken, newSessionToken, sessionExpiry, shouldRenewSession } from "./policy";

async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Cria a sessão no banco e grava o cookie. Só pode ser chamada em Server Action / Route Handler. */
export async function createSession(userId: string): Promise<void> {
  const token = newSessionToken();
  const expiresAt = sessionExpiry();
  const userAgent = (await headers()).get("user-agent")?.slice(0, 255) ?? null;
  await db.session.create({ data: { id: hashSessionToken(token), userId, expiresAt, userAgent } });
  await setSessionCookie(token, expiresAt);
}

export type SessionUser = { id: string; username: string; name: string; sessionId: string };

/**
 * Usuário da sessão atual (ou null). Memorizado por requisição.
 * Renova a validade quando faltam menos de 15 dias.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const id = hashSessionToken(token);
  const session = await db.session.findUnique({
    where: { id },
    include: { user: { select: { id: true, username: true, name: true } } },
  });
  if (!session) return null;
  const now = new Date();
  if (session.expiresAt <= now) {
    await db.session.delete({ where: { id } }).catch(() => {});
    return null;
  }
  if (shouldRenewSession(session.expiresAt, now)) {
    const expiresAt = sessionExpiry(now);
    await db.session.update({ where: { id }, data: { expiresAt, lastSeenAt: now } });
    try {
      await setSessionCookie(token, expiresAt);
    } catch {
      // Em Server Components não é possível gravar cookie; renova na próxima action.
    }
  }
  return { ...session.user, sessionId: id };
});

/** Encerra a sessão atual. */
export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: hashSessionToken(token) } });
  store.delete(SESSION_COOKIE);
}

/** Encerra todas as sessões do usuário, exceto (opcionalmente) a atual. */
export async function destroyUserSessions(userId: string, exceptSessionId?: string): Promise<number> {
  const r = await db.session.deleteMany({
    where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
  });
  return r.count;
}
