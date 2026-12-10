import type { Metadata } from "next";
import { PageHeader, SectionTitle } from "@/components/ui";
import { requireUser } from "@/lib/auth/require-user";
import { db } from "@/lib/db";
import { getOpeningBalance, getPaymentMethods, getPeople } from "@/lib/finance";
import { currentMonthKey } from "@/lib/month";
import { logoutAction } from "../../login/actions";
import { pushConfig } from "@/lib/push";
import { OpeningBalanceSetting } from "./opening-balance-form";
import { People } from "./people-forms";
import { PushCard } from "./push-card";
import { PasswordSetting, PaymentMethods, SessionsList } from "./settings-forms";

export const metadata: Metadata = { title: "Ajustes" };

function describeAgent(ua: string | null): string {
  if (!ua) return "Aparelho desconhecido";
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Outro";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${browser} · ${os}`;
}

export default async function SettingsPage() {
  const user = await requireUser();
  const [methods, usage, sessions, members, opening, push, people, ownerUsage] = await Promise.all([
    getPaymentMethods(user.householdId, true),
    db.transaction.groupBy({
      by: ["paymentMethodId"],
      where: { householdId: user.householdId, paymentMethodId: { not: null } },
      _count: { _all: true },
    }),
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
    getPeople(user.householdId),
    db.transaction.groupBy({
      by: ["ownerId"],
      where: { householdId: user.householdId, ownerId: { not: null } },
      _count: { _all: true },
    }),
  ]);
  const entriesOfPerson = new Map(ownerUsage.map((u) => [u.ownerId, u._count._all]));
  const entriesOf = new Map(usage.map((u) => [u.paymentMethodId, u._count._all]));
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

  return (
    <div>
      <PageHeader title="Ajustes" />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <section>
            <SectionTitle>Contas e cartões</SectionTitle>
            <PaymentMethods methods={methods.map((m) => ({ ...m, entries: entriesOf.get(m.id) ?? 0 }))} />
          </section>

          <section>
            <SectionTitle>Pessoas que você controla</SectionTitle>
            <People people={people.map((p) => ({ ...p, entries: entriesOfPerson.get(p.id) ?? 0 }))} />
            {people.length === 0 ? (
              <p className="mt-2 px-1 text-sm text-ink-3">
                Para separar o dinheiro de alguém que passa pelas suas contas, como o aluguel e as contas da sua mãe.
              </p>
            ) : null}
          </section>

          <section>
            <SectionTitle>Orçamento</SectionTitle>
            <OpeningBalanceSetting opening={opening} currentMonth={currentMonthKey()} />
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section>
            <SectionTitle>Avisos neste aparelho</SectionTitle>
            <PushCard publicKey={pushConfig()?.publicKey ?? null} current={push} />
          </section>

          <section>
            <SectionTitle>Família</SectionTitle>
            <ul className="card rows">
              {members.map((m) => (
                <li key={m.id} className="row">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand" aria-hidden>
                    {m.user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{m.user.name}</span>
                    <span className="block truncate text-sm text-ink-3">{m.user.username}</span>
                  </span>
                  {m.userId === user.id ? <span className="text-sm text-ink-3">você</span> : null}
                </li>
              ))}
            </ul>
            <p className="mt-2 px-1 text-sm text-ink-3">Novos acessos são criados no terminal: npm run user:create.</p>
          </section>

          <section>
            <SectionTitle>Segurança</SectionTitle>
            <div className="card rows">
              <PasswordSetting />
              <SessionsList
                sessions={sessions.map((s) => ({
                  id: s.id,
                  label: describeAgent(s.userAgent),
                  when: fmt.format(s.lastSeenAt),
                  current: s.id === user.sessionId,
                }))}
              />
            </div>
          </section>

          <form action={logoutAction}>
            <button type="submit" className="h-12 w-full rounded-2xl bg-surface font-semibold text-negative">
              Sair da conta
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
