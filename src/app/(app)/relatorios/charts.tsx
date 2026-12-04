"use client";

import { useEffect, useRef, useState } from "react";
import { formatBRL } from "@/lib/money";
import { MONTH_NAMES } from "@/lib/month";

export type SeriesPoint = { key: string; incomeCents: number; expenseCents: number };

const HEIGHT = 180;
const PAD = { top: 10, right: 4, bottom: 22, left: 40 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.floor(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

/** Rótulo curto do ponto: "dez" / "jan 26" para meses, "2025" para anos. */
function shortLabel(key: string, withYear: boolean): string {
  if (key.length === 4) return key;
  const m = MONTH_NAMES[Number(key.slice(5)) - 1].slice(0, 3).toLowerCase();
  return withYear ? `${m} ${key.slice(2, 4)}` : m;
}
function longLabel(key: string): string {
  if (key.length === 4) return key;
  return `${MONTH_NAMES[Number(key.slice(5)) - 1]} de ${key.slice(0, 4)}`;
}

/** Ticks "redondos" para o eixo (em reais). */
function niceTicks(min: number, max: number, count = 4): number[] {
  const span = Math.max(1, max - min);
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) ticks.push(Math.round(v));
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}
function compact(reais: number): string {
  const abs = Math.abs(reais);
  const sign = reais < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k`;
  return `${sign}${abs}`;
}

/** Rótulo a cada N pontos para não encavalar no eixo X. */
function labelEvery(n: number, width: number): number {
  const fit = Math.max(1, Math.floor((width - PAD.left) / 44));
  return Math.max(1, Math.ceil(n / fit));
}

type TooltipProps = { x: number; width: number; children: React.ReactNode };
function Tooltip({ x, width, children }: TooltipProps) {
  const w = 176;
  const left = Math.min(Math.max(0, x - w / 2), width - w);
  return (
    <div
      className="pointer-events-none absolute top-0 z-10 rounded-2xl border border-border bg-surface px-3 py-2 text-xs shadow-md"
      style={{ left, width: w }}
    >
      {children}
    </div>
  );
}

function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />;
}

export function IncomeExpenseChart({ points, unit }: { points: SeriesPoint[]; unit: string }) {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const n = points.length;
  const maxR = Math.max(1, ...points.map((p) => Math.max(p.incomeCents, p.expenseCents))) / 100;
  const ticks = niceTicks(0, maxR);
  const top = ticks[ticks.length - 1];
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / Math.max(1, n);
  const barW = Math.max(2, Math.min(12, (band - 6) / 2));
  const y = (reais: number) => PAD.top + plotH - (reais / top) * plotH;
  const every = labelEvery(n, width);
  const multiYear = n > 0 && points[0].key.slice(0, 4) !== points[n - 1].key.slice(0, 4);

  const bar = (cx: number, reais: number, color: string, key: string) => {
    const h = Math.max(0, PAD.top + plotH - y(reais));
    if (h <= 0) return null;
    const r = Math.min(4, barW / 2, h);
    const x0 = cx;
    const y0 = y(reais);
    // canto arredondado só no topo, base reta
    const d = `M${x0},${y0 + h} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + barW - r} Q${x0 + barW},${y0} ${x0 + barW},${y0 + r} V${y0 + h} Z`;
    return <path key={key} d={d} fill={color} />;
  };

  const a = active !== null ? points[active] : null;
  return (
    <div>
      <div className="mb-2 flex gap-4 text-xs text-ink-2">
        <span className="flex items-center gap-1.5"><Swatch color="var(--chart-1)" />Receitas</span>
        <span className="flex items-center gap-1.5"><Swatch color="var(--chart-2)" />Despesas</span>
      </div>
      <div ref={ref} className="relative" onMouseLeave={() => setActive(null)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={`Receitas e despesas por ${unit}`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--chart-axis)" : "var(--chart-grid)"} strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="tabular fill-ink-3 text-[10px]">
                {compact(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const cx = PAD.left + i * band + band / 2;
            return (
              <g key={p.key}>
                {active === i ? <rect x={cx - band / 2} y={PAD.top} width={band} height={plotH} fill="var(--surface-2)" /> : null}
                {bar(cx - barW - 1, p.incomeCents / 100, "var(--chart-1)", "i")}
                {bar(cx + 1, p.expenseCents / 100, "var(--chart-2)", "e")}
                {i % every === 0 ? (
                  <text x={cx} y={HEIGHT - 6} textAnchor="middle" className="fill-ink-3 text-[10px]">
                    {shortLabel(p.key, multiYear && (i === 0 || p.key.endsWith("-01")))}
                  </text>
                ) : null}
                <rect
                  x={cx - band / 2}
                  y={PAD.top}
                  width={band}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => setActive(active === i ? null : i)}
                />
              </g>
            );
          })}
        </svg>
        {a ? (
          <Tooltip x={PAD.left + (active ?? 0) * band + band / 2} width={width}>
            <p className="mb-1 font-semibold text-ink-1">{longLabel(a.key)}</p>
            <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><Swatch color="var(--chart-1)" />Receitas</span><span className="tabular">{formatBRL(a.incomeCents)}</span></p>
            <p className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><Swatch color="var(--chart-2)" />Despesas</span><span className="tabular">{formatBRL(a.expenseCents)}</span></p>
            <p className="mt-1 flex justify-between gap-2 border-t border-border pt-1 font-medium"><span>Saldo</span><span className="tabular">{formatBRL(a.incomeCents - a.expenseCents)}</span></p>
          </Tooltip>
        ) : null}
      </div>
    </div>
  );
}

export function BalanceChart({ points, unit }: { points: SeriesPoint[]; unit: string }) {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const n = points.length;
  const values = points.map((p) => (p.incomeCents - p.expenseCents) / 100);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / Math.max(1, n);
  const barW = Math.max(2, Math.min(24, band - 4));
  const y = (reais: number) => PAD.top + ((hi - reais) / (hi - lo || 1)) * plotH;
  const every = labelEvery(n, width);
  const multiYear = n > 0 && points[0].key.slice(0, 4) !== points[n - 1].key.slice(0, 4);
  const zero = y(0);

  return (
    <div ref={ref} className="relative" onMouseLeave={() => setActive(null)}>
      <svg width={width} height={HEIGHT} role="img" aria-label={`Saldo de cada ${unit}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--chart-axis)" : "var(--chart-grid)"} strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="tabular fill-ink-3 text-[10px]">
              {compact(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) => {
          const v = values[i];
          const cx = PAD.left + i * band + band / 2;
          const x0 = cx - barW / 2;
          const h = Math.abs(y(v) - zero);
          const r = Math.min(4, barW / 2, h);
          let d = "";
          if (h > 0) {
            d =
              v >= 0
                ? `M${x0},${zero} V${zero - h + r} Q${x0},${zero - h} ${x0 + r},${zero - h} H${x0 + barW - r} Q${x0 + barW},${zero - h} ${x0 + barW},${zero - h + r} V${zero} Z`
                : `M${x0},${zero} V${zero + h - r} Q${x0},${zero + h} ${x0 + r},${zero + h} H${x0 + barW - r} Q${x0 + barW},${zero + h} ${x0 + barW},${zero + h - r} V${zero} Z`;
          }
          return (
            <g key={p.key}>
              {active === i ? <rect x={cx - band / 2} y={PAD.top} width={band} height={plotH} fill="var(--surface-2)" /> : null}
              {d ? <path d={d} fill={v >= 0 ? "var(--chart-1)" : "var(--chart-neg)"} /> : null}
              {i % every === 0 ? (
                <text x={cx} y={HEIGHT - 6} textAnchor="middle" className="fill-ink-3 text-[10px]">
                  {shortLabel(p.key, multiYear && (i === 0 || p.key.endsWith("-01")))}
                </text>
              ) : null}
              <rect
                x={cx - band / 2}
                y={PAD.top}
                width={band}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setActive(i)}
                onClick={() => setActive(active === i ? null : i)}
              />
            </g>
          );
        })}
      </svg>
      {active !== null ? (
        <Tooltip x={PAD.left + active * band + band / 2} width={width}>
          <p className="font-semibold text-ink-1">{longLabel(points[active].key)}</p>
          <p className="tabular mt-0.5">
            {values[active] >= 0 ? "Sobrou " : "Faltou "}
            {formatBRL(Math.abs(points[active].incomeCents - points[active].expenseCents))}
          </p>
        </Tooltip>
      ) : null}
    </div>
  );
}
