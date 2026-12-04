"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { IconCalendar, IconChart, IconPlus, IconRepeat, IconSettings } from "./icons";

/** A tela do mês escuta este evento para abrir a folha no mês que está sendo visto. */
export const NEW_ENTRY_EVENT = "finan:novo-lancamento";

const items = [
  { href: "/mes", label: "Mês", icon: IconCalendar },
  { href: "/fixos", label: "Fixos", icon: IconRepeat },
  { href: "/relatorios", label: "Relatórios", icon: IconChart },
  { href: "/ajustes", label: "Ajustes", icon: IconSettings },
];

function onNewEntry(e: MouseEvent) {
  // preventDefault no evento = a tela do mês já abriu a folha; senão, o link leva ao mês atual
  const handled = !window.dispatchEvent(new Event(NEW_ENTRY_EVENT, { cancelable: true }));
  if (handled) e.preventDefault();
}

/** Barra inferior no celular e no tablet; menu lateral em telas grandes. */
export function AppNav() {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const tab = ({ href, label, icon: Icon }: (typeof items)[number]) => {
    const active = isActive(href);
    return (
      <li key={href}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={`flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${active ? "text-brand" : "text-ink-3"}`}
        >
          <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${active ? "bg-brand-soft" : ""}`}>
            <Icon />
          </span>
          {label}
        </Link>
      </li>
    );
  };

  return (
    <>
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5 items-center px-1">
          {items.slice(0, 2).map(tab)}
          <li className="flex justify-center">
            <Link
              href="/mes?novo=1"
              prefetch={false}
              onClick={onNewEntry}
              aria-label="Novo lançamento"
              className="flex h-12 w-14 items-center justify-center rounded-2xl bg-brand text-on-brand transition active:scale-95"
            >
              <IconPlus width={26} height={26} />
            </Link>
          </li>
          {items.slice(2).map(tab)}
        </ul>
      </nav>

      <nav aria-label="Navegação principal" className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-6 bg-surface p-5 lg:flex">
        <Link href="/mes" className="flex items-center gap-2.5 px-1 text-lg font-semibold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-hero text-lg font-bold text-hero-accent">f</span>
          finan
        </Link>
        <Link href="/mes?novo=1" prefetch={false} onClick={onNewEntry} className="btn-primary">
          <IconPlus />
          Novo lançamento
        </Link>
        <ul className="flex flex-col gap-1">
          {items.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive(href) ? "page" : undefined}
                className={`flex h-11 items-center gap-3 rounded-2xl px-3 font-medium transition-colors ${
                  isActive(href) ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-surface-2"
                }`}
              >
                <Icon />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
