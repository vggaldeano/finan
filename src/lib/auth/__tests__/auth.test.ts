import { describe, expect, it } from "vitest";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "../password";
import {
  MAX_FAILURES_PER_IP,
  MAX_FAILURES_PER_USER,
  hashSessionToken,
  isIpBlocked,
  isUserLocked,
  lockAfterFailure,
  newSessionToken,
  normalizeUsername,
  passwordProblem,
  safeNextPath,
  sessionExpiry,
  shouldRenewSession,
} from "../policy";

describe("senha", () => {
  it("gera hash Argon2id e confere", async () => {
    const h = await hashPassword("uma senha bem longa 123");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(h, "uma senha bem longa 123")).toBe(true);
    expect(await verifyPassword(h, "outra senha qualquer")).toBe(false);
    expect(await verifyPassword("hash-invalido", "x")).toBe(false);
    expect(await verifyAgainstDummy("x")).toBe(false);
  });
  it("exige senha forte", () => {
    expect(passwordProblem("curta")).toMatch(/12/);
    expect(passwordProblem("aaaaaaaaaaaaaaa")).toMatch(/repetido/);
    expect(passwordProblem("correto cavalo bateria")).toBeNull();
  });
  it("normaliza o usuário", () => {
    expect(normalizeUsername("  Vinicius ")).toBe("vinicius");
    expect(normalizeUsername("ab")).toBeNull();
    expect(normalizeUsername("nome com espaço")).toBeNull();
  });
});

describe("sessão", () => {
  it("token aleatório e só o hash vai para o banco", () => {
    const a = newSessionToken();
    const b = newSessionToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(hashSessionToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(a)).not.toContain(a);
  });
  it("expira em 30 dias e renova quando faltam menos de 15", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const exp = sessionExpiry(now);
    expect(exp.getTime() - now.getTime()).toBe(30 * 864e5);
    expect(shouldRenewSession(exp, now)).toBe(false);
    expect(shouldRenewSession(new Date(now.getTime() + 10 * 864e5), now)).toBe(true);
  });
});

describe("bloqueio de tentativas", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  it(`bloqueia o usuário na ${MAX_FAILURES_PER_USER}ª falha por 15 minutos`, () => {
    expect(lockAfterFailure(MAX_FAILURES_PER_USER - 1, now)).toBeNull();
    const until = lockAfterFailure(MAX_FAILURES_PER_USER, now)!;
    expect(until.getTime() - now.getTime()).toBe(15 * 60 * 1000);
    expect(isUserLocked(until, now)).toBe(true);
    expect(isUserLocked(until, new Date(until.getTime() + 1))).toBe(false);
    expect(isUserLocked(null, now)).toBe(false);
  });
  it(`bloqueia o IP com ${MAX_FAILURES_PER_IP} falhas`, () => {
    expect(isIpBlocked(MAX_FAILURES_PER_IP - 1)).toBe(false);
    expect(isIpBlocked(MAX_FAILURES_PER_IP)).toBe(true);
  });
});

describe("redirecionamento após login", () => {
  it("só aceita caminhos internos", () => {
    expect(safeNextPath("/mes/2026-12")).toBe("/mes/2026-12");
    expect(safeNextPath("//evil.com")).toBe("/");
    expect(safeNextPath("/\\evil.com")).toBe("/");
    expect(safeNextPath("https://evil.com")).toBe("/");
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
  });
});
