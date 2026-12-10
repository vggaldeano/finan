"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { IconChevronRight, IconPlus, IconUser } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Field } from "@/components/ui";
import { deletePerson, savePerson } from "./actions";

/** `entries`: quantos lançamentos são desta pessoa. */
type PersonRow = { id: string; name: string; entries: number };

/** Pessoas de fora da família cujo dinheiro passa pelas nossas contas (ex.: "Mãe"). */
export function People({ people }: { people: PersonRow[] }) {
  const [editing, setEditing] = useState<PersonRow | "new" | null>(null);
  return (
    <div className="card rows overflow-hidden">
      {people.map((p) => (
        <div key={p.id} className="flex items-center">
          <button type="button" onClick={() => setEditing(p)} aria-haspopup="dialog" className="row min-w-0 flex-1">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-2">
              <IconUser width={20} height={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{p.name}</span>
              <span className="block text-sm text-ink-3">
                {p.entries === 0 ? "Nenhum lançamento" : p.entries === 1 ? "1 lançamento" : `${p.entries.toLocaleString("pt-BR")} lançamentos`}
              </span>
            </span>
          </button>
          <Link href={`/pessoas/${p.id}`} className="flex h-16 shrink-0 items-center gap-1 pr-4 pl-2 text-sm font-semibold text-brand">
            Extrato
            <IconChevronRight width={16} height={16} />
          </Link>
        </div>
      ))}
      <button onClick={() => setEditing("new")} aria-haspopup="dialog" className="row font-semibold text-brand">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft">
          <IconPlus width={20} height={20} />
        </span>
        Adicionar pessoa
      </button>
      {editing ? <PersonSheet person={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function PersonSheet({ person, onClose }: { person?: PersonRow; onClose: () => void }) {
  const [name, setName] = useState(person?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      try {
        const r = await action();
        if (r.ok) onClose();
        else setError(r.error);
      } catch (err) {
        unstable_rethrow(err);
        setError("Não foi possível salvar. Verifique a conexão e tente de novo.");
      }
    });
  }

  return (
    <Sheet
      title={person ? "Editar pessoa" : "Nova pessoa"}
      onClose={onClose}
      onSubmit={() => run(() => savePerson({ id: person?.id, name }))}
      error={error}
      footer={
        <button type="submit" disabled={pending} className="btn-primary flex-1">
          {pending ? "Salvando…" : "Salvar"}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        {person ? null : (
          <p className="text-sm text-ink-3">
            Alguém cujo dinheiro passa pelas suas contas. Os lançamentos dela ficam separados dos seus, com saldo e extrato próprios.
          </p>
        )}
        <Field label="Nome">
          <input
            className="field"
            data-autofocus={person ? undefined : true}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Mãe"
            maxLength={40}
            autoComplete="off"
            required
          />
        </Field>
        {person ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => deletePerson({ id: person.id }))}
            className="h-11 font-medium text-negative"
          >
            Excluir pessoa
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
