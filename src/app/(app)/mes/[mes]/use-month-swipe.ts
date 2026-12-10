"use client";

import { useEffect, useRef } from "react";

/** Quanto o dedo precisa andar na horizontal para trocar de mês. */
const MIN_DISTANCE = 70;
/** Toques que começam colados na borda ficam para o gesto de voltar do próprio celular. */
const EDGE = 24;

/**
 * Arrastar o dedo para os lados troca de mês: para a esquerda vai ao próximo, para a direita volta.
 * O conteúdo acompanha o dedo enquanto arrasta. Rolar para cima e para baixo continua normal.
 * Desligado enquanto `enabled` for falso (folha ou seletor de mês abertos). Volta ao lugar quando `month` muda.
 */
export function useMonthSwipe(month: string, onPrev: () => void, onNext: () => void, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onPrev, onNext });
  useEffect(() => {
    handlers.current = { onPrev, onNext };
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let start: { x: number; y: number } | null = null;
    // null enquanto não se sabe se o gesto é lateral ou de rolagem
    let horizontal: boolean | null = null;
    let dx = 0;

    const reset = (animate: boolean) => {
      el.style.transition = animate ? "transform 180ms ease-out, opacity 180ms ease-out" : "";
      el.style.transform = "";
      el.style.opacity = "";
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      const target = e.target as HTMLElement;
      start = null;
      if (e.touches.length !== 1) return;
      if (t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return;
      if (target.closest("input, select, textarea, dialog")) return;
      start = { x: t.clientX, y: t.clientY };
      horizontal = null;
      dx = 0;
      el.style.transition = "";
    };

    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const mx = t.clientX - start.x;
      const my = t.clientY - start.y;
      if (horizontal === null) {
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        horizontal = Math.abs(mx) > Math.abs(my) * 1.5;
        if (!horizontal) {
          start = null;
          return;
        }
      }
      // gesto lateral: a página não rola enquanto o dedo arrasta
      e.preventDefault();
      dx = mx;
      // acompanha o dedo, cada vez com mais resistência
      const shift = Math.sign(dx) * Math.min(Math.abs(dx) * 0.6, 120);
      el.style.transform = `translateX(${shift}px)`;
      el.style.opacity = String(1 - Math.min(Math.abs(dx) / 600, 0.35));
    };

    const onEnd = () => {
      if (!start || !horizontal) {
        start = null;
        return;
      }
      start = null;
      if (Math.abs(dx) >= MIN_DISTANCE) {
        // fica deslocado até o mês novo chegar e trocar o conteúdo
        if (dx < 0) handlers.current.onNext();
        else handlers.current.onPrev();
      } else {
        reset(true);
      }
    };

    const onCancel = () => {
      start = null;
      reset(true);
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onCancel);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
      reset(false);
    };
  }, [enabled, month]);

  return ref;
}
