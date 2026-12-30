"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { NEW_ENTRY_EVENT } from "@/components/app-nav";
import { IconCard, IconCheck, IconChevronDown, IconChevronLeft, IconChevronRight, IconClock, IconPencil, IconRepeat } from "@/components/icons";
import { Empty, Message, SectionTitle, Segmented } from "@/components/ui";
import { summarize } from "@/lib/balance";
import type { EntryView, MonthView, TxStatus, TxType } from "@/lib/finance";
import { formatBRL } from "@/lib/money";
import { addMonths, compareMonths, MONTH_NAMES, monthShortLabel, parseMonthKey, type MonthKey } from "@/lib/month";
import { defaultOwnerId, ownerParam, query, type OwnerFilter, type Person } from "@/lib/owner";
import { setEntryStatus } from "../../entry-actions";
import { EntrySheet, type PaymentOption } from "./entry-sheet";
import { MonthLine } from "./month-line";
import { MonthPicker } from "./month-picker";
import { useMonthSwipe } from "./use-month-swipe";
import { PersonClosingFoot, PersonClosingHead } from "./person-closing";
import { SettleActions } from "../../pessoas/[id]/settle-sheet";
import { monthClosing } from "@/lib/person-month";

type Props = {
  view: MonthView;
  paymentMethods: PaymentOption[];
  currentMonth: MonthKey;
  today: number;
  /** Abre já com a folha de novo lançamento (botão + das outras telas e atalho do ícone). */
  openNew: boolean;
  /** Conta ou cartão aberto (?conta=): a lista mostra só os lançamentos dele. */
  account: string | null;
  /** Pessoas de fora da família (ex.: "Mãe"); sem nenhuma, a escolha "de quem" não aparece. */
  people: Person[];
  owner: OwnerFilter;
};
/** Linha da lista: um lançamento, ou as despesas de uma conta/cartão juntas. */
type Row = { kind: "entry"; entry: EntryView } | { kind: "account"; id: string; name: string; items: EntryView[] };
type Toast = { id: string; text: string; undoStatus: TxStatus } | null;

const sum = (list: EntryView[]) => list.reduce((acc, e) => acc + e.amountCents, 0);

export function MonthScreen({ view, paymentMethods, currentMonth, today, openNew, account, people, owner }: Props) {
  const [tab, setTab] = useState<TxType>("EXPENSE");
  const [sheet, setSheet] = useState<{ entry: EntryView | null } | null>(openNew ? { entry: null } : null);
  const [picking, setPicking] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();
  // trocando de mês, continua na mesma pessoa e conta/cartão
  const de = ownerParam(owner);
  const monthHref = (delta: number) => `/mes/${addMonths(view.month, delta)}${query({ de, conta: account })}`;
  const person = owner.kind === "pessoa" ? owner : null;
  const swipeRef = useMonthSwipe(
    view.month,
    () => router.push(monthHref(-1)),
    () => router.push(monthHref(1)),
    !sheet && !picking,
  );
  // mostra a mudança na hora; quando o servidor responde, vale o dado real
  const [entries, applyStatus] = useOptimistic(
    view.entries,
    (state, change: { id: string; status: TxStatus }) =>
      state.map((e) => (e.id === change.id ? { ...e, status: change.status } : e)),
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const open = (e: Event) => {
      e.preventDefault();
      setSheet({ entry: null });
    };
    window.addEventListener(NEW_ENTRY_EVENT, open);
    return () => window.removeEventListener(NEW_ENTRY_EVENT, open);
  }, []);

  // tira o ?novo=1 do endereço, para a folha não reabrir ao recarregar
  useEffect(() => {
    if (openNew) window.history.replaceState(null, "", window.location.pathname + query({ de }));
  }, [openNew, de]);

  // na tela de uma pessoa, repasses e reembolsos ficam na lista mas fora dos totais e da linha do mês:
  // os totais mostram só o dinheiro dela que entrou e as contas dela
  const counted = useMemo(() => (person ? entries.filter((e) => !e.isSettlement) : entries), [entries, person]);
  const s = useMemo(() => summarize(counted), [counted]);
  const accumulated = view.previousBalanceCents + s.balanceCents;
  // o bloco escuro acompanha a lista: despesas ou receitas
  const progress =
    tab === "EXPENSE"
      ? { total: s.expenseCents, done: s.paidCents, doneLabel: "pago", lineLabel: "Despesas por dia de vencimento" }
      : { total: s.incomeCents, done: s.receivedCents, doneLabel: "recebido", lineLabel: "Receitas por dia de entrada" };
  const donePercent = progress.total > 0 ? Math.min(100, Math.floor((progress.done / progress.total) * 100)) : 0;
  const missingCents = progress.total - progress.done;

  const isPastMonth = compareMonths(view.month, currentMonth) < 0;
  const isFutureMonth = compareMonths(view.month, currentMonth) > 0;
  // acerto do mês com a pessoa: segue as mudanças de situação na hora, como o resto da tela
  const closing = useMemo(() => monthClosing(entries), [entries]);
  const isCurrentMonth = view.month === currentMonth;
  const { year, month } = parseMonthKey(view.month);

  const isOverdue = (e: EntryView) =>
    e.status !== "PAID" && (isPastMonth || (isCurrentMonth && e.dueDay !== null && e.dueDay < today));

  const list = entries.filter((e) => e.type === tab);
  const lineItems = counted.filter((e) => e.type === tab);
  const accountName = account ? (paymentMethods.find((p) => p.id === account)?.name ?? null) : null;
  const shown = account ? list.filter((e) => e.paymentMethodId === account) : list;
  // na tela de uma pessoa, os acertos vão para um grupo próprio, sem se juntar às contas dela
  const settlementRows = person ? shown.filter((e) => e.isSettlement) : [];
  const regular = person ? shown.filter((e) => !e.isSettlement) : shown;

  // fora de uma conta/cartão, as despesas de cada um (duas ou mais) viram uma linha só
  const bundles = new Map<string, EntryView[]>();
  if (!account && tab === "EXPENSE") {
    for (const e of regular) {
      if (!e.paymentMethodId) continue;
      bundles.set(e.paymentMethodId, [...(bundles.get(e.paymentMethodId) ?? []), e]);
    }
    for (const [id, items] of bundles) if (items.length < 2) bundles.delete(id);
  }
  const rows: Row[] = [
    ...regular.filter((e) => !e.paymentMethodId || !bundles.has(e.paymentMethodId)).map((entry) => ({ kind: "entry" as const, entry })),
    ...[...bundles].map(([id, items]) => ({ kind: "account" as const, id, name: items[0].paymentMethodName ?? "Conta", items })),
  ];
  // o grupo de uma conta/cartão: vencida se algo venceu, paga quando tudo foi pago
  const rowState = (r: Row): "overdue" | "open" | "paid" => {
    const items = r.kind === "entry" ? [r.entry] : r.items;
    if (items.some(isOverdue)) return "overdue";
    return items.every((e) => e.status === "PAID") ? "paid" : "open";
  };
  // pelo dia de vencimento; sem dia definido vai para o fim
  const rowDay = (r: Row) => {
    const items = r.kind === "entry" ? [r.entry] : r.items.filter((e) => e.status !== "PAID").concat(r.items);
    return items.find((e) => e.dueDay !== null)?.dueDay ?? 99;
  };
  const byDay = (list: Row[]) => list.map((r, i) => ({ r, i })).sort((a, b) => rowDay(a.r) - rowDay(b.r) || a.i - b.i).map((x) => x.r);
  const rowsIn = (state: ReturnType<typeof rowState>) => byDay(rows.filter((r) => rowState(r) === state));
  const groups = [
    { title: tab === "EXPENSE" ? "Vencidas" : "Atrasadas", rows: rowsIn("overdue") },
    { title: tab === "EXPENSE" ? "A pagar" : "A receber", rows: rowsIn("open") },
    { title: tab === "EXPENSE" ? "Pagas" : "Recebidas", rows: rowsIn("paid") },
    { title: "Acertos", rows: settlementRows.map((entry) => ({ kind: "entry" as const, entry })) },
  ].filter((g) => g.rows.length > 0);
  const rowsTotal = (list: Row[]) => list.reduce((acc, r) => acc + (r.kind === "entry" ? r.entry.amountCents : sum(r.items)), 0);
  const accountTotal = sum(shown);
  const accountPaid = sum(shown.filter((e) => e.status === "PAID"));

  function sendStatus(id: string, status: TxStatus, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      applyStatus({ id, status });
      try {
        const r = await setEntryStatus({ id, status });
        if (r.ok) onDone?.();
        else setError(r.error);
      } catch (err) {
        unstable_rethrow(err);
        setError("Não foi possível salvar. Verifique a conexão e tente de novo.");
      }
    });
  }

  function toggle(e: EntryView) {
    const next: TxStatus = e.status === "PAID" ? "PENDING" : "PAID";
    const text = next === "PENDING" ? "voltou a ficar pendente" : e.type === "INCOME" ? "recebida" : "paga";
    sendStatus(e.id, next, () => setToast({ id: e.id, text: `${e.description}: ${text}`, undoStatus: e.status }));
  }

  function undo() {
    if (!toast) return;
    setToast(null);
    sendStatus(toast.id, toast.undoStatus);
  }

  return (
    <div className="overflow-x-clip">
      <div ref={swipeRef}>
        <header className="mb-3 flex items-center pr-12 lg:mb-5">
          <h1 className="mr-auto -ml-2 min-w-0">
            <button
              onClick={() => setPicking(true)}
              aria-haspopup="dialog"
              className="flex h-11 items-center gap-1 rounded-full px-2 text-xl font-semibold tracking-tight whitespace-nowrap max-[359px]:text-lg hover:bg-surface"
            >
              {MONTH_NAMES[month - 1]}
              <span className="font-normal text-ink-3">{year}</span>
              <IconChevronDown width={18} height={18} className="text-ink-3 max-[359px]:hidden" />
            </button>
          </h1>
          <Link href={monthHref(-1)} className="btn-icon" aria-label="Mês anterior">
            <IconChevronLeft />
          </Link>
          <Link href={monthHref(1)} className="btn-icon" aria-label="Próximo mês">
            <IconChevronRight />
          </Link>
        </header>

      {people.length > 0 ? (
        <OwnerPicker
          people={people}
          value={de ?? "nosso"}
          onChange={(v) => router.push(`/mes/${view.month}${query({ de: v === "nosso" ? null : v })}`)}
        />
      ) : null}

        <div className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-6">
          {/* dentro de uma conta/cartão, no celular, a lista vem logo no topo */}
        <div className={`lg:sticky lg:top-6 ${accountName ? "max-lg:hidden" : ""}`}>
            <section className="rounded-3xl bg-hero p-5 text-hero-ink">
              {person ? (
                <PersonClosingHead personId={person.id} personName={person.name} month={view.month} closing={closing} future={isFutureMonth} />
              ) : (
                <>
<h2 className="text-sm text-hero-ink-2">
              Saldo do mês{owner.kind === "todos" ? " · tudo" : ""}
            </h2>
              <p className={`mt-0.5 text-4xl font-semibold tracking-tight ${s.balanceCents < 0 ? "text-hero-negative" : ""}`}>
                {formatBRL(s.balanceCents)}
              </p>
                </>
              )}

              {lineItems.length > 0 ? (
                <div className="mt-4">
                  <MonthLine
                    month={view.month}
                    today={isCurrentMonth ? today : null}
                    label={progress.lineLabel}
                    items={lineItems.map((e) => ({
                      dueDay: e.dueDay,
                      amountCents: e.amountCents,
                      done: e.status === "PAID",
                      overdue: isOverdue(e),
                    }))}
                  />
                  <div className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
                    <span className="flex items-center gap-1.5 text-hero-ink-2">
                      <span className="h-3 w-2 rounded-[3px] bg-hero-accent" aria-hidden />
                      {donePercent}% {progress.doneLabel}
                    </span>
                    {missingCents > 0 ? (
                      <span className="tabular flex items-center gap-1.5 font-medium">
                        <span className="h-3 w-2 rounded-[3px] border-[1.5px] border-hero-ink-2" aria-hidden />
                        falta {formatBRL(missingCents)}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {person ? (
                <PersonClosingFoot personId={person.id} personName={person.name} previousDoneCents={view.personPreviousDoneCents} />
              ) : (
              <div className="mt-4 border-t border-hero-2 pt-3.5 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-hero-ink-2">
                    Saldo acumulado
                  </span>
                  <span className={`tabular font-semibold ${accumulated < 0 ? "text-hero-negative" : ""}`}>
                    {formatBRL(accumulated)}
                  </span>
                </div>
                {view.opening ? (
                  <p className="mt-0.5 text-xs text-hero-ink-2">
                    desde {monthShortLabel(view.opening.startMonth)}, começando com <span className="whitespace-nowrap">{formatBRL(view.opening.cents)}</span>
                  </p>
                ) : null}
              </div>
              )}
            </section>
            {person && !isFutureMonth ? (
              <div className="mt-3">
                <SettleActions
                  personId={person.id}
                  personName={person.name}
                  month={view.month}
                  doneCents={closing.doneCents}
                  openCount={closing.openCount}
                  paymentMethods={paymentMethods}
                />
              </div>
            ) : null}

            <div className="mt-3 grid grid-cols-2 gap-3" role="group" aria-label="O que mostrar na lista">
              {(
                [
                  ["EXPENSE", "Despesas", s.expenseCents, s.paidCents, "pagos"],
                  ["INCOME", "Receitas", s.incomeCents, s.receivedCents, "recebidos"],
                ] as const
              ).map(([type, label, total, done, doneLabel]) => {
                const active = tab === type;
                return (
                  <button
                    key={type}
                    onClick={() => setTab(type)}
                    aria-pressed={active}
                    className={`min-w-0 rounded-3xl border-2 px-4 py-3 text-left transition-colors ${
                      active ? "border-brand bg-surface" : "border-transparent bg-surface/60 hover:bg-surface"
                    }`}
                  >
                    <span className={`block text-sm font-medium ${active ? "text-brand" : "text-ink-3"}`}>{label}</span>
                    <span className="tabular mt-0.5 block font-semibold tracking-tight whitespace-nowrap sm:text-lg">{formatBRL(total)}</span>
                    <span className="tabular block text-xs text-ink-3">
                      {formatBRL(done)} {doneLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`flex flex-col gap-6 lg:mt-0 ${accountName ? "" : "mt-6"}`}>
            {error ? <Message>{error}</Message> : null}

            {accountName ? (
              <div className="card flex items-center gap-2 py-2 pr-4 pl-1">
                <Link href={`/mes/${view.month}${query({ de })}`} className="btn-icon shrink-0" aria-label="Voltar para todas">
                  <IconChevronLeft />
                </Link>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{accountName}</span>
                  <span className="tabular block text-sm text-ink-3">
                    {formatBRL(accountPaid)} {tab === "EXPENSE" ? "pagos" : "recebidos"}
                    {accountTotal > accountPaid ? `, falta ${formatBRL(accountTotal - accountPaid)}` : ""}
                  </span>
                </span>
                <span className="tabular shrink-0 font-semibold tracking-tight">{formatBRL(accountTotal)}</span>
              </div>
            ) : null}

            {groups.length === 0 ? (
              <Empty>
                Nenhuma {tab === "EXPENSE" ? "despesa" : "receita"}
                {accountName ? ` em ${accountName}` : ""} neste mês. Toque em + para lançar a primeira.
              </Empty>
            ) : null}

            {groups.map((g) => (
              <section key={g.title}>
                <SectionTitle aside={formatBRL(rowsTotal(g.rows))}>
                  {g.title} <span className="font-normal text-ink-3">{g.rows.length}</span>
                </SectionTitle>
                <ul className="card rows overflow-hidden">
                  {g.rows.map((r) =>
                    r.kind === "account" ? (
                      <AccountRow
                        key={`conta-${r.id}`}
                        name={r.name}
                        items={r.items}
                        overdueCount={r.items.filter(isOverdue).length}
                        href={`/mes/${view.month}${query({ de, conta: r.id })}`}
                      />
                    ) : (
                      <EntryRow
                        key={r.entry.id}
                        entry={r.entry}
                        overdue={isOverdue(r.entry)}
                        dueToday={r.entry.status !== "PAID" && isCurrentMonth && r.entry.dueDay === today}
                        onToggle={() => toggle(r.entry)}
                        onEdit={() => setSheet({ entry: r.entry })}
                        showAccount={!accountName}
                        ownerBadge={owner.kind === "todos" ? r.entry.ownerName : null}
                      />
                    ),
                  )}
                </ul>
              </section>
            ))}
          </div>
        </div>

        {toast ? (
          <div
            role="status"
            className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl bg-hero py-1.5 pr-2 pl-4 text-sm text-hero-ink shadow-lg lg:bottom-6"
          >
            <span className="min-w-0 truncate">{toast.text}</span>
            <button onClick={undo} className="h-11 shrink-0 rounded-xl px-3 font-semibold text-hero-accent">
              Desfazer
            </button>
          </div>
        ) : null}

      </div>

      {picking ? <MonthPicker month={view.month} currentMonth={currentMonth} onClose={() => setPicking(false)} /> : null}
      {sheet ? (
        <EntrySheet
          entry={sheet.entry}
          defaultType={tab}
          defaultPaymentMethodId={account}
          people={people}
          defaultOwnerId={defaultOwnerId(owner)}
          month={view.month}
          paymentMethods={paymentMethods}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}

/** Nosso | pessoas | Tudo. Com muitas pessoas, vira uma lista. */
function OwnerPicker({ people, value, onChange }: { people: Person[]; value: string; onChange: (value: string) => void }) {
  const options: [string, string][] = [["nosso", "Nosso"], ...people.map((p): [string, string] => [p.id, p.name]), ["todos", "Tudo"]];
  if (people.length > 3) {
    return (
      <label className="mb-3 flex items-center gap-3 lg:mb-5 lg:max-w-sm">
        <span className="text-sm font-medium text-ink-2">De quem</span>
        <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="mb-3 lg:mb-5 lg:max-w-sm">
      <Segmented label="De quem" hideLabel value={value} onChange={onChange} options={options} />
    </div>
  );
}

function AccountRow({ name, items, overdueCount, href }: { name: string; items: EntryView[]; overdueCount: number; href: string }) {
  const total = sum(items);
  const missing = sum(items.filter((e) => e.status !== "PAID"));
  const days = [...new Set(items.map((e) => e.dueDay).filter((d) => d !== null))];
  const detail = [
    `${items.length} despesas`,
    missing > 0 && missing < total ? `falta ${formatBRL(missing)}` : null,
    days.length === 1 ? `dia ${days[0]}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <li>
      <Link href={href} className="flex min-h-16 items-center gap-3 py-2.5 pr-4 pl-3 text-left max-[359px]:gap-1.5 max-[359px]:pr-2">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            missing === 0 ? "bg-brand text-on-brand" : overdueCount > 0 ? "bg-negative-soft text-negative" : "bg-surface-2 text-ink-2"
          }`}
        >
          <IconCard width={18} height={18} />
        </span>
        <span className="min-w-0 flex-1 pl-1">
          <span className={`block truncate font-medium ${missing === 0 ? "text-ink-3" : ""}`}>{name}</span>
          <span className="block truncate text-sm text-ink-3">
            {overdueCount > 0 ? <span className="font-medium text-negative">{overdueCount} vencida{overdueCount > 1 ? "s" : ""}, </span> : null}
            {detail}
          </span>
        </span>
        <span className={`tabular shrink-0 font-semibold tracking-tight whitespace-nowrap ${missing === 0 ? "text-ink-3" : ""}`}>
          {formatBRL(total)}
        </span>
        <IconChevronRight width={16} height={16} className="shrink-0 text-ink-3" />
      </Link>
    </li>
  );
}

function EntryRow({
  entry: e,
  overdue,
  dueToday,
  onToggle,
  onEdit,
  showAccount,
  ownerBadge,
}: {
  entry: EntryView;
  overdue: boolean;
  dueToday: boolean;
  onToggle: () => void;
  onEdit: () => void;
  /** Dentro de uma conta/cartão o nome dela não se repete em cada linha. */
  showAccount: boolean;
  /** Na visão "Tudo", de quem é o lançamento (null = nosso). */
  ownerBadge: string | null;
}) {
  const done = e.status === "PAID";
  const scheduled = e.status === "SCHEDULED";
  const day = e.dueDay ? `dia ${e.dueDay}` : null;
  // a situação vem primeiro: se a linha for cortada, o que se perde é o nome da conta
  const when = overdue
    ? { text: e.type === "INCOME" ? (day ? `Esperada ${day}` : "Atrasada") : day ? `Venceu ${day}` : "Vencida", color: "text-negative" }
    : dueToday
      ? { text: e.type === "INCOME" ? "Entra hoje" : "Vence hoje", color: "text-warning" }
      : scheduled
        ? { text: day ? `Agendado, ${day}` : "Agendado", color: "text-info" }
        : day
          ? { text: day, color: "" }
          : null;
  const installment = e.installment ? `${e.installment.number}/${e.installment.total}` : null;

  return (
    <li className="flex items-center">
      <button
        onClick={onToggle}
        aria-label={`${e.description}: marcar como ${done ? "pendente" : e.type === "INCOME" ? "recebida" : "paga"}`}
        className="group flex shrink-0 items-center justify-center self-stretch pr-2 pl-3"
      >
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition group-active:scale-90 ${
            done
              ? "border-brand bg-brand text-on-brand"
              : scheduled
                ? "border-info text-info"
                : overdue
                  ? "border-negative text-transparent"
                  : "border-ink-3/50 text-transparent group-hover:border-brand"
          }`}
        >
          {scheduled ? <IconClock width={16} height={16} /> : <IconCheck width={18} height={18} strokeWidth={2.4} />}
        </span>
      </button>
      <button onClick={onEdit} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 pr-4 pl-1 text-left max-[359px]:gap-1.5 max-[359px]:pr-2">
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={`truncate font-medium ${done ? "text-ink-3" : ""}`}>{e.description}</span>
            {ownerBadge ? (
              <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-2">{ownerBadge}</span>
            ) : null}
          </span>
          <span className="flex items-center gap-1 text-sm text-ink-3">
            {e.recurrenceRuleId ? (
              <>
                <IconRepeat width={13} height={13} className="shrink-0" />
                <span className="sr-only">Fixo, </span>
              </>
            ) : null}
            <span className="truncate">
              {when ? <span className={when.color ? `font-medium ${when.color}` : ""}>{when.text}</span> : null}
              {when && installment ? ", " : ""}
              {installment ? `parcela ${installment}` : null}
              {e.isSettlement ? `${when || installment ? ", " : ""}acerto` : null}
            </span>
          </span>
        </span>
        <span className="max-w-[45%] shrink-0 text-right">
          <span className={`tabular block font-semibold tracking-tight whitespace-nowrap ${done ? "text-ink-3" : e.type === "INCOME" ? "text-positive" : ""}`}>
            {formatBRL(e.amountCents)}
          </span>
          {showAccount && e.paymentMethodName ? <span className="block truncate text-sm text-ink-3">{e.paymentMethodName}</span> : null}
        </span>
        <span className="shrink-0 text-ink-3">
          <span className="sr-only">Editar</span>
          <IconPencil width={16} height={16} className="max-[359px]:hidden" />
        </span>
      </button>
    </li>
  );
}
