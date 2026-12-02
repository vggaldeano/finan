"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {
    error: null,
    username: "",
  });

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-2">Usuário</span>
        <input
          name="username"
          defaultValue={state.username}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          className="field"
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-2">Senha</span>
        <input name="password" type="password" autoComplete="current-password" required className="field" />
      </label>
      {state.error ? (
        <p role="alert" className="rounded-lg bg-negative-soft px-3 py-2 text-sm text-negative">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn-primary h-12 text-base">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
