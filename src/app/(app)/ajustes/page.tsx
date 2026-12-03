import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { getOpeningBalance, getPaymentMethods } from "@/lib/finance";
import { currentMonthKey } from "@/lib/month";
import { logoutAction } from "../../login/actions";
import { pushConfig } from "@/lib/push";
import { OpeningBalanceForm } from "./opening-balance-form";
import { PushCard } from "./push-card";
import { PasswordForm, PaymentMethods, SessionsCard } from "./settings-forms";

export const metadata: Metadata = { title: "Ajustes" };

function describeAgent(ua: string | null): string {
  if (!ua) return "Aparelho desconhecido";
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Outro";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${browser} · ${os}`;
}

export default async function SettingsPage() {
  const user = await requireUser();
  const [methods, sessions, members, opening, push] = await Promise.all([
    getPaymentMethods(user.householdId, true),
    db.session.findMany({ where: { userId: user.id }, orderBy: { lastSeenAt: "desc" } }),
    db.householdMember.findMany({
      where: { householdId: user.householdId },
      include: { user: { select: { name: true, username: true } } },
      orderBy: { createdAt: "asc" },
    }),
    getOpeningBalance(user.householdId),
    db.pushSubscription.findFirst({
      where: { sessionId: user.sessionId },
      orderBy: { createdAt: "desc" },
      select: { notifyDue: true, notifyChanges: true },
    }),
  ]);
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Ajustes</h1>
        <p className="text-sm text-ink-3">
          Conectado como <span className="font-medium text-ink-2">{user.name}</span> ({user.username})
        </p>
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Contas e cartões</h2>
        <PaymentMethods methods={methods} />
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Avisos neste aparelho</h2>
        <PushCard publicKey={pushConfig()?.publicKey ?? null} current={push} />
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Saldo acumulado</h2>
        <OpeningBalanceForm opening={opening} currentMonth={currentMonthKey()} />
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Família</h2>
        <ul className="card divide-y divide-border">
          {members.map((m) => (
            <li key={m.id} className="flex justify-between px-4 py-3 text-sm">
              <span>{m.user.name}</span>
              <span className="text-ink-3">{m.user.username}</span>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-xs text-ink-3">Novos acessos são criados no terminal: npm run user:create.</p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Trocar senha</h2>
        <PasswordForm />
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">Aparelhos conectados</h2>
        <SessionsCard
          sessions={sessions.map((s) => ({
            id: s.id,
            label: describeAgent(s.userAgent),
            when: fmt.format(s.lastSeenAt),
            current: s.id === user.sessionId,
          }))}
        />
      </section>

      <form action={logoutAction}>
        <button type="submit" className="btn-secondary h-12 w-full text-negative">
          Sair
        </button>
      </form>
    </div>
  );
}
