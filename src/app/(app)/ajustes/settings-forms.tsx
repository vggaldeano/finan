"use client";

import { useState, useTransition } from "react";
import { changePasswordAction, logoutOtherDevices, savePaymentMethod } from "./actions";

type MethodType = "CARTAO" | "CONTA" | "PIX" | "DINHEIRO" | "OUTRO";
type Method = { id: string; name: string; type: MethodType; active: boolean };

const TYPE_LABEL: Record<MethodType, string> = {
  CARTAO: "Cartão",
  CONTA: "Conta",
  PIX: "Pix",
  DINHEIRO: "Dinheiro",
  OUTRO: "Outro",
};

export function PaymentMethods({ methods }: { methods: Method[] }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <div className="card divide-y divide-border">
      {methods.map((m) =>
        editing === m.id ? (
          <MethodEditor key={m.id} method={m} onDone={() => setEditing(null)} />
        ) : (
          <button
            key={m.id}
            onClick={() => setEditing(m.id)}
            className={`flex w-full items-center justify-between px-4 py-3 text-left ${m.active ? "" : "opacity-50"}`}
          >
            <span className="font-medium">{m.name}</span>
            <span className="text-xs text-ink-3">
              {TYPE_LABEL[m.type]}
              {m.active ? "" : " · inativo"}
            </span>
          </button>
        ),
      )}
      {editing === "new" ? (
        <MethodEditor onDone={() => setEditing(null)} />
      ) : (
        <button onClick={() => setEditing("new")} className="w-full px-4 py-3 text-left text-sm font-medium text-brand">
          + Adicionar conta ou cartão
        </button>
      )}
    </div>
  );
}

function MethodEditor({ method, onDone }: { method?: Method; onDone: () => void }) {
  const [name, setName] = useState(method?.name ?? "");
  const [type, setType] = useState<MethodType>(method?.type ?? "CARTAO");
  const [active, setActive] = useState(method?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const r = await savePaymentMethod({ id: method?.id, name, type, active });
      if (r.ok) onDone();
      else setError(r.error);
    });
  }

  return (
    <div className="flex flex-col gap-3 bg-surface-2 px-4 py-4">
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Nubank" aria-label="Nome" autoFocus />
      <select className="field" value={type} onChange={(e) => setType(e.target.value as MethodType)} aria-label="Tipo">
        {Object.entries(TYPE_LABEL).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      {method ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5 accent-[var(--brand)]" />
          Ativo (aparece na hora de lançar)
        </label>
      ) : null}
      {error ? <p className="text-sm text-negative">{error}</p> : null}
      <div className="flex gap-2">
        <button onClick={onDone} className="btn-secondary h-11 flex-1">
          Cancelar
        </button>
        <button onClick={save} disabled={pending} className="btn-primary h-11 flex-1">
          Salvar
        </button>
      </div>
    </div>
  );
}

export function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const r = await changePasswordAction({ current, next, confirm });
      if (r.ok) {
        setCurrent("");
        setNext("");
        setConfirm("");
        setMsg({ ok: true, text: "Senha alterada. Os outros aparelhos foram desconectados." });
      } else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <form onSubmit={submit} className="card flex flex-col gap-3 p-4">
      {/* campo oculto ajuda gerenciadores de senha */}
      <input type="text" name="username" autoComplete="username" hidden readOnly />
      <input className="field" type="password" autoComplete="current-password" placeholder="Senha atual" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      <input className="field" type="password" autoComplete="new-password" placeholder="Nova senha (mín. 12 caracteres)" value={next} onChange={(e) => setNext(e.target.value)} required minLength={12} />
      <input className="field" type="password" autoComplete="new-password" placeholder="Repita a nova senha" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      {msg ? <p className={`text-sm ${msg.ok ? "text-positive" : "text-negative"}`}>{msg.text}</p> : null}
      <button type="submit" disabled={pending} className="btn-primary h-11">
        Trocar senha
      </button>
    </form>
  );
}

export function SessionsCard({ sessions }: { sessions: { id: string; label: string; when: string; current: boolean }[] }) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const others = sessions.filter((s) => !s.current).length;
  return (
    <div className="card divide-y divide-border">
      {sessions.map((s) => (
        <div key={s.id} className="flex justify-between px-4 py-3 text-sm">
          <span>
            {s.label}
            {s.current ? <span className="chip ml-2 bg-brand-soft text-brand">este</span> : null}
          </span>
          <span className="text-ink-3">{s.when}</span>
        </div>
      ))}
      <div className="px-4 py-3">
        <button
          disabled={pending || others === 0}
          onClick={() =>
            startTransition(async () => {
              await logoutOtherDevices();
              setDone(true);
            })
          }
          className="text-sm font-medium text-negative disabled:text-ink-3"
        >
          {done ? "Outros aparelhos desconectados" : `Sair de todos os outros aparelhos (${others})`}
        </button>
      </div>
    </div>
  );
}
