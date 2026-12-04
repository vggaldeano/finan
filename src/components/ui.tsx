import type { ReactNode } from "react";

/** Título da tela. O espaço à direita é do sino, que fica fixo no topo (ver (app)/layout.tsx). */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-5 pr-14">
      <h1 className="flex min-h-11 items-center text-2xl font-semibold tracking-tight">{title}</h1>
      {children ? <div className="text-sm text-ink-3">{children}</div> : null}
    </header>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
      <h2 className="font-semibold">{children}</h2>
      {aside ? <span className="tabular shrink-0 text-sm text-ink-3">{aside}</span> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="card px-6 py-10 text-center text-sm text-balance text-ink-3">{children}</p>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-medium text-ink-2">{label}</span>
      {children}
    </label>
  );
}

export function Message({ ok = false, children }: { ok?: boolean; children: ReactNode }) {
  return (
    <p
      role={ok ? "status" : "alert"}
      className={`rounded-2xl px-4 py-3 text-sm ${ok ? "bg-positive-soft text-positive" : "bg-negative-soft text-negative"}`}
    >
      {children}
    </p>
  );
}

/** Escolha entre poucas opções, todas visíveis. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  hideLabel = false,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  hideLabel?: boolean;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={hideLabel ? "sr-only" : "mb-1.5 text-sm font-medium text-ink-2"}>{label}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-surface-2 p-1">
        {options.map(([key, text]) => (
          <button
            type="button"
            key={key}
            onClick={() => onChange(key)}
            aria-pressed={value === key}
            className={`min-h-11 rounded-xl px-1.5 text-sm leading-tight font-medium transition-colors ${
              value === key ? "bg-brand text-on-brand" : "text-ink-2 hover:text-ink-1"
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Esqueleto mostrado na hora do toque, enquanto os dados chegam. */
export function PageSkeleton({ hero = false }: { hero?: boolean }) {
  return (
    <div role="status" aria-label="Carregando" className="animate-pulse">
      <div className="mb-5 flex h-11 items-center">
        <div className="h-7 w-44 rounded-xl bg-border" />
      </div>
      {hero ? <div className="mb-3 h-52 rounded-3xl bg-hero" /> : null}
      <div className="mb-6 h-24 rounded-3xl bg-surface" />
      <div className="h-80 rounded-3xl bg-surface" />
    </div>
  );
}
