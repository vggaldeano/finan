"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { IconBank, IconCard, IconCash, IconLock, IconPix, IconPlus, IconWallet } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Field } from "@/components/ui";
import { changePasswordAction, deletePaymentMethod, logoutOtherDevices, savePaymentMethod } from "./actions";
import { SettingRow } from "./setting-row";

type MethodType = "CARTAO" | "CONTA" | "PIX" | "DINHEIRO" | "OUTRO";
/** `entries`: quantos lançamentos usam esta conta/cartão. */
type Method = { id: string; name: string; type: MethodType; active: boolean; entries: number };

const TYPES: Record<MethodType, { label: string; icon: typeof IconCard }> = {
  CARTAO: { label: "Cartão", icon: IconCard },
  CONTA: { label: "Conta", icon: IconBank },
  PIX: { label: "Pix", icon: IconPix },
  DINHEIRO: { label: "Dinheiro", icon: IconCash },
  OUTRO: { label: "Outro", icon: IconWallet },
};

export function PaymentMethods({ methods }: { methods: Method[] }) {
  const [editing, setEditing] = useState<Method | "new" | null>(null);
  return (
    <div className="card rows overflow-hidden">
      {methods.map((m) => {
        const { label, icon: Icon } = TYPES[m.type];
        return (
          <SettingRow
            key={m.id}
            icon={<Icon width={20} height={20} />}
            title={m.name}
            hint={m.active ? label : `${label}, inativo`}
            onClick={() => setEditing(m)}
          />
        );
      })}
      <button onClick={() => setEditing("new")} aria-haspopup="dialog" className="row font-semibold text-brand">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft">
          <IconPlus width={20} height={20} />
        </span>
        Adicionar conta ou cartão
      </button>
      {editing ? <MethodSheet method={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function MethodSheet({ method, onClose }: { method?: Method; onClose: () => void }) {
  const [name, setName] = useState(method?.name ?? "");
  const [type, setType] = useState<MethodType>(method?.type ?? "CARTAO");
  const [active, setActive] = useState(method?.active ?? true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setError(null);
    startTransition(async () => {
      const r = await savePaymentMethod({ id: method?.id, name, type, active });
      if (r.ok) onClose();
      else setError(r.error);
    });
  }

  function remove() {
    if (!method) return;
    setError(null);
    startTransition(async () => {
      try {
        const r = await deletePaymentMethod({ id: method.id });
        if (r.ok) onClose();
        else setError(r.error);
      } catch (err) {
        unstable_rethrow(err);
        setError("Não foi possível excluir. Verifique a conexão e tente de novo.");
      }
    });
  }

  if (method && confirmDelete) {
    return (
      <Sheet
        title={`Excluir ${method.name}?`}
        onClose={onClose}
        error={error}
        footer={
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setError(null);
                setConfirmDelete(false);
              }}
              className="btn-secondary flex-1"
            >
              Cancelar
            </button>
            <button type="button" disabled={pending} onClick={remove} className="btn-danger flex-1">
              {pending ? "Excluindo…" : "Excluir"}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-ink-2">
          {method.entries > 0 ? (
            <>
              <p>
                {method.entries === 1
                  ? "1 lançamento usa esta conta ou cartão. Ele continua no orçamento, com o mesmo valor, mas fica sem conta."
                  : `${method.entries.toLocaleString("pt-BR")} lançamentos usam esta conta ou cartão. Eles continuam no orçamento, com os mesmos valores, mas ficam sem conta.`}
              </p>
              {method.active ? <p>Para manter o histórico, cancele e desligue “Ativo”: ela só deixa de aparecer na hora de lançar.</p> : null}
            </>
          ) : (
            <p>Nenhum lançamento usa esta conta ou cartão.</p>
          )}
          <p>Não dá para desfazer.</p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      title={method ? "Editar conta ou cartão" : "Nova conta ou cartão"}
      onClose={onClose}
      onSubmit={save}
      error={error}
      footer={
        <button type="submit" disabled={pending} className="btn-primary flex-1">
          {pending ? "Salvando…" : "Salvar"}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome">
          <input
            className="field"
            data-autofocus={method ? undefined : true}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Nubank"
            maxLength={60}
            autoComplete="off"
            required
          />
        </Field>
        <Field label="Tipo">
          <select className="field" value={type} onChange={(e) => setType(e.target.value as MethodType)}>
            {Object.entries(TYPES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </Field>
        {method ? (
          <label className="flex min-h-12 items-center justify-between gap-3">
            <span>
              <span className="block font-medium">Ativo</span>
              <span className="block text-sm text-ink-3">Aparece na hora de lançar</span>
            </span>
            <input type="checkbox" role="switch" checked={active} onChange={(e) => setActive(e.target.checked)} className="switch" />
          </label>
        ) : null}
        {method ? (
          <button type="button" onClick={() => setConfirmDelete(true)} disabled={pending} className="h-11 font-medium text-negative">
            Excluir conta ou cartão
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}

export function PasswordSetting() {
  const [open, setOpen] = useState(false);
  const [changed, setChanged] = useState(false);
  return (
    <div>
      <SettingRow
        icon={<IconLock width={20} height={20} />}
        title="Trocar senha"
        hint={
          <span role="status" className={changed ? "text-positive" : ""}>
            {changed ? "Senha alterada. Os outros aparelhos foram desconectados." : "Desconecta os outros aparelhos"}
          </span>
        }
        onClick={() => setOpen(true)}
      />
      {open ? (
        <PasswordSheet
          onClose={() => setOpen(false)}
          onChanged={() => {
            setChanged(true);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function PasswordSheet({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      const r = await changePasswordAction({ current, next, confirm });
      if (r.ok) onChanged();
      else setError(r.error);
    });
  }

  return (
    <Sheet
      title="Trocar senha"
      onClose={onClose}
      onSubmit={submit}
      error={error}
      footer={
        <button type="submit" disabled={pending} className="btn-primary flex-1">
          {pending ? "Salvando…" : "Trocar senha"}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        {/* campo oculto ajuda gerenciadores de senha */}
        <input type="text" name="username" autoComplete="username" hidden readOnly />
        <Field label="Senha atual">
          <input
            className="field"
            data-autofocus
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </Field>
        <Field label="Nova senha (mínimo de 12 caracteres)">
          <input
            className="field"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
            minLength={12}
          />
        </Field>
        <Field label="Repita a nova senha">
          <input
            className="field"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </Field>
      </div>
    </Sheet>
  );
}

export function SessionsList({ sessions }: { sessions: { id: string; label: string; when: string; current: boolean }[] }) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const others = sessions.filter((s) => !s.current).length;
  return (
    <div className="px-4 py-3.5">
      <h3 className="font-medium">Aparelhos conectados</h3>
      <ul className="mt-2 flex flex-col gap-2 text-sm">
        {sessions.map((s) => (
          <li key={s.id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{s.label}</span>
            <span className="tabular shrink-0 text-ink-3">{s.current ? "este aparelho" : s.when}</span>
          </li>
        ))}
      </ul>
      {others > 0 || done ? (
        <button
          disabled={pending || others === 0}
          onClick={() =>
            startTransition(async () => {
              await logoutOtherDevices();
              setDone(true);
            })
          }
          className="mt-2 -mb-2 h-11 text-sm font-semibold text-negative disabled:text-ink-3"
        >
          {done ? "Outros aparelhos desconectados" : `Sair dos outros aparelhos (${others})`}
        </button>
      ) : null}
    </div>
  );
}
