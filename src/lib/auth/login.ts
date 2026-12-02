import "server-only";
import { db } from "../db";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "./password";
import {
  isIpBlocked,
  isUserLocked,
  lockAfterFailure,
  lockWindowStart,
  normalizeUsername,
  passwordProblem,
} from "./policy";

export type LoginResult = { ok: true; userId: string } | { ok: false; reason: "invalid" | "blocked" };

/**
 * Confere usuário e senha com bloqueio por tentativas.
 * Nunca diz se o usuário existe: falhas retornam "invalid" ou "blocked".
 */
export async function authenticate(usernameInput: string, password: string, ip: string): Promise<LoginResult> {
  const username = normalizeUsername(usernameInput) ?? usernameInput.trim().toLowerCase().slice(0, 64);
  const now = new Date();

  const ipFailures = await db.loginAttempt.count({
    where: { ip, success: false, createdAt: { gte: lockWindowStart(now) } },
  });
  if (isIpBlocked(ipFailures)) {
    await verifyAgainstDummy(password);
    return { ok: false, reason: "blocked" };
  }

  const user = await db.user.findUnique({ where: { username } });
  if (user && isUserLocked(user.lockedUntil, now)) {
    await verifyAgainstDummy(password);
    await db.loginAttempt.create({ data: { username, ip, success: false } });
    return { ok: false, reason: "blocked" };
  }

  const valid = user ? await verifyPassword(user.passwordHash, password) : await verifyAgainstDummy(password);
  await db.loginAttempt.create({ data: { username, ip, success: valid } });

  if (!user || !valid) {
    if (user) {
      const failedLogins = user.failedLogins + 1;
      const lockedUntil = lockAfterFailure(failedLogins, now);
      await db.user.update({
        where: { id: user.id },
        data: lockedUntil ? { failedLogins: 0, lockedUntil } : { failedLogins },
      });
    }
    return { ok: false, reason: "invalid" };
  }

  if (user.failedLogins > 0 || user.lockedUntil) {
    await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  }
  // limpeza ocasional do histórico de tentativas (> 90 dias)
  if (Math.random() < 0.05) {
    await db.loginAttempt.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 90 * 864e5) } } });
  }
  return { ok: true, userId: user.id };
}

/** Troca de senha pelo próprio usuário: exige a senha atual. */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<string | null> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || !(await verifyPassword(user.passwordHash, currentPassword))) return "Senha atual incorreta.";
  const problem = passwordProblem(newPassword);
  if (problem) return problem;
  if (newPassword === currentPassword) return "A nova senha deve ser diferente da atual.";
  await db.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date() },
  });
  return null;
}
