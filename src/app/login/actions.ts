"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { clientIp } from "@/lib/auth/client-ip";
import { authenticate } from "@/lib/auth/login";
import { safeNextPath } from "@/lib/auth/policy";
import { createSession, destroyCurrentSession } from "@/lib/auth/session";

export type LoginState = { error: string | null; username: string };

const LoginInput = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
  next: z.string().max(512).optional(),
});

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginInput.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  const username = String(formData.get("username") ?? "").slice(0, 64);
  if (!parsed.success) return { error: "Informe usuário e senha.", username };

  let result: Awaited<ReturnType<typeof authenticate>>;
  try {
    result = await authenticate(parsed.data.username, parsed.data.password, await clientIp());
    if (result.ok) await createSession(result.userId);
  } catch (err) {
    console.error("[login] falha no servidor:", err);
    return { error: "Não foi possível entrar agora (erro no servidor). Tente de novo em instantes.", username };
  }
  if (!result.ok) {
    return {
      error:
        result.reason === "blocked"
          ? "Muitas tentativas. Aguarde 15 minutos e tente de novo."
          : "Usuário ou senha inválidos.",
      username,
    };
  }
  redirect(safeNextPath(parsed.data.next));
}

export async function logoutAction(): Promise<void> {
  await destroyCurrentSession();
  redirect("/login");
}
