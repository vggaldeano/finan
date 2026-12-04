import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/auth/policy";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };
// a barra do celular acompanha o fundo escuro desta tela
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0b3b38" },
    { media: "(prefers-color-scheme: dark)", color: "#0f3f3b" },
  ],
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNextPath(params.next) : undefined;
  const erro = typeof params.erro === "string" ? params.erro : undefined;

  if (await getSessionUser()) {
    if (erro !== "sem-orcamento") redirect(next ?? "/");
  }

  return (
    <main className="flex min-h-dvh flex-col bg-hero pt-[env(safe-area-inset-top)] sm:items-center sm:justify-center sm:gap-8 sm:p-6">
      <div className="flex flex-1 flex-col justify-end px-6 pt-12 pb-8 text-hero-ink sm:w-full sm:max-w-md sm:flex-none sm:p-0">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-hero-accent text-3xl font-bold text-hero" aria-hidden>
          f
        </div>
        <h1 className="text-4xl font-semibold tracking-tight">finan</h1>
        <p className="mt-1 text-lg text-hero-ink-2">O orçamento da família, mês a mês.</p>
      </div>
      <div className="rounded-t-[1.75rem] bg-surface px-6 pt-7 pb-[max(2rem,env(safe-area-inset-bottom))] sm:w-full sm:max-w-md sm:rounded-[1.75rem] sm:pb-7">
        {erro === "sem-orcamento" ? (
          <p className="mb-4 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning">
            Seu usuário não está ligado a nenhum orçamento. Peça para criarem seu acesso de novo.
          </p>
        ) : null}
        <LoginForm next={next} />
      </div>
    </main>
  );
}
