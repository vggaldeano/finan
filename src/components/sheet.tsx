"use client";

import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { IconX } from "./icons";
import { Message } from "./ui";

type Props = {
  title: string;
  onClose: () => void;
  /** Com onSubmit, o conteúdo vira um formulário e o rodapé pode ter o botão de enviar. */
  onSubmit?: () => void;
  /** Fica sempre visível, mesmo com o conteúdo rolando ou o teclado aberto. */
  footer?: ReactNode;
  /** Aparece logo acima do rodapé, sempre à vista. */
  error?: string | null;
  children: ReactNode;
};

/**
 * Folha modal sobre <dialog>: o navegador cuida do foco preso, do Esc e do gesto de voltar no Android.
 * Montar para abrir, desmontar para fechar. O campo com data-autofocus recebe o foco.
 */
export function Sheet({ title, onClose, onSubmit, footer, error, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    (dialog.querySelector<HTMLElement>("[data-autofocus]") ?? dialog).focus();
    const root = document.documentElement;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = "";
      dialog.close();
    };
  }, []);

  const content = (
    <>
      <div className="flex shrink-0 items-center justify-between pt-4 pr-3 pb-2 pl-5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} className="btn-icon hover:bg-surface-2" aria-label="Fechar">
          <IconX />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">{children}</div>
      {error ? (
        <div className="shrink-0 px-5 pb-3">
          <Message>{error}</Message>
        </div>
      ) : null}
      {footer ? <div className="flex shrink-0 gap-2 border-t border-border/70 px-5 pt-3">{footer}</div> : null}
    </>
  );
  const layout = "flex max-h-[94dvh] flex-col pb-[max(0.75rem,env(safe-area-inset-bottom))]";

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      tabIndex={-1}
      // o evento chega depois: se a folha já reabriu (modo estrito do React), não é um fechamento de verdade
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {onSubmit ? (
        <form
          className={layout}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {content}
        </form>
      ) : (
        <div className={layout}>{content}</div>
      )}
    </dialog>
  );
}
