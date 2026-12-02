import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "../db";
import { getSessionUser, type SessionUser } from "./session";

export type AppUser = SessionUser & { householdId: string };

const loadHousehold = cache(async (userId: string) => {
  const m = await db.householdMember.findFirst({ where: { userId }, select: { householdId: true } });
  return m?.householdId ?? null;
});

/**
 * Exige usuário logado e membro de um orçamento. Sem sessão, manda para /login.
 * Usar no início de TODA página privada e de TODA Server Action.
 */
export async function requireUser(): Promise<AppUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const householdId = await loadHousehold(user.id);
  if (!householdId) redirect("/login?erro=sem-orcamento");
  return { ...user, householdId };
}
