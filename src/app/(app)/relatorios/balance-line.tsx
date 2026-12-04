"use client";

import Link from "next/link";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { IconChevronRight } from "@/components/icons";
import { formatBRL } from "@/lib/money";
import { longLabel, shortLabel, type SeriesPoint } from "./charts";

const HEIGHT = 96;
const balanceOf = (p: SeriesPoint) => p.incomeCents - p.expenseCents;
const balanceText = (cents: number) => (cents === 0 ? "Zerado" : `${cents < 0 ? "Faltou" : "Sobrou"} ${formatBRL(Math.abs(cents))}`);

/**
 * Saldo de cada mês (ou ano): para cima sobrou, para baixo faltou. Sempre há um escolhido, com o valor por extenso.
 * É um controle só (tocar, arrastar ou setas), porque com 24 meses cada coluna é estreita demais para ser um botão.
 */
export function BalanceLine({ points, unit }: { points: SeriesPoint[]; unit: "mês" | "ano" }) {
  const n = points.length;
  const [index, setIndex] = useState(n - 1);
  const values = points.map(balanceOf);
  const hi = Math.max(0, ...values);
  const span = hi - Math.min(0, ...values);
  if (span === 0) return null;

  const selected = points[index];
  const zero = (hi / span) * HEIGHT;
  const every = Math.ceil(n / 6);

  function pick(e: PointerEvent<HTMLDivElement>) {
    // só com o botão ou o dedo apertado: passar o mouse a caminho do atalho não troca o mês
    if (e.buttons === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * n);
    setIndex(Math.min(n - 1, Math.max(0, i)));
  }
  function onKeyDown(e: KeyboardEvent) {
    const next = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: n - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setIndex(Math.min(n - 1, Math.max(0, next)));
  }

  const detail = (
    <>
      <span className="text-hero-ink-2">{longLabel(selected.key)}</span>
      <span className={`tabular ml-auto text-right font-semibold ${values[index] < 0 ? "text-hero-negative" : ""}`}>{balanceText(values[index])}</span>
    </>
  );

  return (
    <div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={`Saldo de cada ${unit}`}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={index + 1}
        aria-valuetext={`${longLabel(selected.key)}: ${balanceText(values[index])}`}
        onPointerDown={pick}
        onPointerMove={pick}
        onKeyDown={onKeyDown}
        className="cursor-pointer touch-pan-y rounded-lg select-none focus-visible:outline-hero-accent"
      >
        <div className="relative flex" style={{ height: HEIGHT }}>
          {points.map((p, i) => {
            const v = values[i];
            const h = v === 0 ? 0 : Math.max(3, (Math.abs(v) / span) * HEIGHT);
            return (
              <div key={p.key} className={`relative flex-1 rounded-md ${i === index ? "bg-hero-2" : ""}`}>
                <div
                  className={`absolute inset-x-[20%] mx-auto max-w-6 ${v < 0 ? "rounded-b-[3px] bg-hero-negative-mark" : "rounded-t-[3px] bg-hero-accent"}`}
                  style={{ top: v < 0 ? zero : zero - h, height: h }}
                />
              </div>
            );
          })}
          <div className="absolute inset-x-0 h-px bg-hero-ink-2" style={{ top: zero }} />
        </div>
        <div className="mt-1.5 flex h-4 text-xs text-hero-ink-2" aria-hidden>
          {points.map((p, i) => (
            <span key={p.key} className="relative flex-1">
              {/* conta de trás para frente: o período mais recente sempre tem rótulo */}
              {(n - 1 - i) % every === 0 ? (
                <span className={`absolute whitespace-nowrap ${i === n - 1 && n > 12 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
                  {shortLabel(p.key, false)}
                </span>
              ) : null}
            </span>
          ))}
        </div>
      </div>

      {unit === "mês" ? (
        <Link
          href={`/mes/${selected.key}`}
          prefetch={false}
          className="mt-2 flex min-h-11 items-center gap-2 text-sm focus-visible:outline-hero-accent"
        >
          {detail}
          <span className="sr-only">Abrir este mês</span>
          <IconChevronRight width={18} height={18} className="-mr-1 shrink-0 text-hero-ink-2" />
        </Link>
      ) : (
        <p className="mt-2 flex min-h-11 items-center gap-2 text-sm">{detail}</p>
      )}
    </div>
  );
}
