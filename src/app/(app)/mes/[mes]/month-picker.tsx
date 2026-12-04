"use client";

import Link from "next/link";
import { useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { MONTH_NAMES, makeMonthKey, parseMonthKey, type MonthKey } from "@/lib/month";

/** Vai direto a qualquer mês, sem passar de um em um. */
export function MonthPicker({ month, currentMonth, onClose }: { month: MonthKey; currentMonth: MonthKey; onClose: () => void }) {
  const [year, setYear] = useState(parseMonthKey(month).year);
  return (
    <Sheet title="Escolher mês" onClose={onClose}>
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => setYear(year - 1)} className="btn-icon bg-surface-2" aria-label="Ano anterior">
          <IconChevronLeft />
        </button>
        <span className="tabular text-xl font-semibold" aria-live="polite">
          {year}
        </span>
        <button type="button" onClick={() => setYear(year + 1)} className="btn-icon bg-surface-2" aria-label="Próximo ano">
          <IconChevronRight />
        </button>
      </div>
      <ul className="grid grid-cols-3 gap-2">
        {MONTH_NAMES.map((name, i) => {
          const key = makeMonthKey(year, i + 1);
          const selected = key === month;
          return (
            <li key={key}>
              <Link
                href={`/mes/${key}`}
                prefetch={false}
                onClick={onClose}
                aria-current={selected ? "page" : undefined}
                className={`flex h-14 items-center justify-center rounded-2xl text-sm font-medium ${
                  selected ? "bg-brand text-on-brand" : key === currentMonth ? "bg-brand-soft text-brand" : "bg-surface-2 text-ink-1"
                }`}
              >
                {name}
              </Link>
            </li>
          );
        })}
      </ul>
      <Link href={`/mes/${currentMonth}`} prefetch={false} onClick={onClose} className="btn-secondary mt-4 w-full">
        Ir para o mês atual
      </Link>
    </Sheet>
  );
}
