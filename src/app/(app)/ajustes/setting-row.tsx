import type { ReactNode } from "react";
import { IconChevronRight } from "@/components/icons";

/** Linha que mostra o ajuste atual e abre a folha para mudá-lo. */
export function SettingRow({ icon, title, hint, onClick }: { icon: ReactNode; title: string; hint?: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-haspopup="dialog" className="row">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-2">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        {hint ? <span className="block text-sm text-ink-3">{hint}</span> : null}
      </span>
      <IconChevronRight width={18} height={18} className="-mr-1 shrink-0 text-ink-3" />
    </button>
  );
}
