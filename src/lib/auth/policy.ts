/**
 * Regras puras de login (sem banco), para poderem ser testadas isoladamente.
 */
import { createHash, randomBytes } from "node:crypto";

export const SESSION_DAYS = 30;
/** A sessão é renovada quando faltam menos de N dias para expirar. */
export const SESSION_RENEW_DAYS = 15;
export const MIN_PASSWORD_LENGTH = 12;
export const LOCK_WINDOW_MINUTES = 15;
export const MAX_FAILURES_PER_USER = 5;
export const MAX_FAILURES_PER_IP = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Nome de login: minúsculo, 3–32 caracteres a-z 0-9 . _ - */
export function normalizeUsername(input: string): string | null {
  const u = input.trim().toLowerCase();
  return /^[a-z0-9._-]{3,32}$/.test(u) ? u : null;
}

export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (password.length > 256) return "Senha longa demais.";
  if (/^(.)\1+$/.test(password)) return "A senha não pode ser um caractere repetido.";
  return null;
}

/** Token aleatório do cookie (256 bits). */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** O banco guarda só o SHA-256 do token. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + SESSION_DAYS * DAY_MS);
}

export function shouldRenewSession(expiresAt: Date, now: Date = new Date()): boolean {
  return expiresAt.getTime() - now.getTime() < SESSION_RENEW_DAYS * DAY_MS;
}

export function lockWindowStart(now: Date = new Date()): Date {
  return new Date(now.getTime() - LOCK_WINDOW_MINUTES * 60 * 1000);
}

/** Depois de registrar mais uma falha: o usuário deve ser bloqueado? Até quando? */
export function lockAfterFailure(failedLogins: number, now: Date = new Date()): Date | null {
  return failedLogins >= MAX_FAILURES_PER_USER ? new Date(now.getTime() + LOCK_WINDOW_MINUTES * 60 * 1000) : null;
}

export function isUserLocked(lockedUntil: Date | null, now: Date = new Date()): boolean {
  return lockedUntil !== null && lockedUntil.getTime() > now.getTime();
}

export function isIpBlocked(recentIpFailures: number): boolean {
  return recentIpFailures >= MAX_FAILURES_PER_IP;
}

/** Destino após o login: só caminhos internos ("/x"), nunca "//site" ou URLs completas. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.startsWith("/login")) return "/";
  return next;
}
