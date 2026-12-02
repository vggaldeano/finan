import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/policy";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNextPath(params.next) : undefined;
  const erro = typeof params.erro === "string" ? params.erro : undefined;

  if (await getSessionUser()) {
    if (erro !== "sem-orcamento") redirect(next ?? "/");
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-2xl font-bold text-white">
            f
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">finan</h1>
          <p className="mt-1 text-sm text-ink-3">Orçamento da família</p>
        </div>
        <div className="card p-5">
          {erro === "sem-orcamento" ? (
            <p className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
              Seu usuário não está ligado a nenhum orçamento. Peça para criarem seu acesso de novo.
            </p>
          ) : null}
          <LoginForm next={next} />
        </div>
      </div>
    </main>
  );
}
