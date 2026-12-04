"use client";

import { useActionState, useState } from "react";
import { IconEye, IconEyeOff } from "@/components/icons";
import { Field, Message } from "@/components/ui";
import { loginAction, type LoginState } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {
    error: null,
    username: "",
  });
  const [visible, setVisible] = useState(false);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field label="Usuário">
        <input
          name="username"
          defaultValue={state.username}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          required
          className="field"
        />
      </Field>
      <div className="relative">
        <Field label="Senha">
          <input
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            required
            className="field pr-13"
          />
        </Field>
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? "Esconder senha" : "Mostrar senha"}
          className="absolute right-0.5 bottom-0.5 flex h-11 w-11 items-center justify-center rounded-2xl text-ink-3"
        >
          {visible ? <IconEyeOff /> : <IconEye />}
        </button>
      </div>
      {state.error ? <Message>{state.error}</Message> : null}
      <button type="submit" disabled={pending} className="btn-primary mt-2">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
