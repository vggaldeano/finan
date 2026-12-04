"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconBell } from "./icons";

/** `data` é um objeto novo a cada resposta do servidor: assim o número sempre segue o mais recente. */
export function NotificationBell({ data }: { data: { unread: number } }) {
  const pathname = usePathname();
  const router = useRouter();
  const [latest, setLatest] = useState({ source: data, unread: data.unread });
  if (latest.source !== data) setLatest({ source: data, unread: data.unread });
  const unread = latest.unread;

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const ctrl = new AbortController();
    fetch("/api/avisos/contagem", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { unread?: unknown } | null) => {
        const n = d?.unread;
        if (typeof n === "number") setLatest((s) => ({ ...s, unread: n }));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [pathname]);

  // ao voltar para o app, busca o que a outra pessoa mudou
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  return (
    <Link
      href="/avisos"
      aria-label={unread > 0 ? `Notificações: ${unread} não lidas` : "Notificações"}
      aria-current={pathname === "/avisos" ? "page" : undefined}
      className={`btn-icon relative ${pathname === "/avisos" ? "bg-brand-soft text-brand" : ""}`}
    >
      <IconBell />
      {unread > 0 ? (
        <span className="tabular absolute top-1 right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-negative px-1 text-[11px] font-semibold text-on-negative">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
