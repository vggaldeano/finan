import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import type { Prisma } from "../generated/prisma/client";
import type { ChangeText } from "./change-text";
import { db } from "./db";
import { formatBRL, toCents } from "./money";
import { addMonths, currentMonthKey, dateToMonthKey, monthToDate, type MonthKey } from "./month";
import { monthName, settlementNotice } from "./person-month";
import type { StatementItem } from "./person-statement";
import { pushChanges } from "./push";
import { billDates, dateFromDueKey, dueDate, dueKey, dueTitle, dueWhen } from "./reminders";

export const NOTIFICATION_DAYS = 90;
/** Desfazer dentro deste prazo remove a notificação em vez de criar outra. */
const UNDO_WINDOW_MS = 60_000;

type Actor = { id: string; householdId: string };
type ChangeInput = {
  text: ChangeText;
  month?: MonthKey | null;
  transactionId?: string | null;
  statusChange?: { from: string; to: string };
};

/** Avisa as outras pessoas da família. Chamar dentro da transação da própria alteração. */
export async function notifyChange(tx: Prisma.TransactionClient, actor: Actor, input: ChangeInput): Promise<void> {
  const members = await tx.householdMember.findMany({
    where: { householdId: actor.householdId, userId: { not: actor.id } },
    select: { userId: true },
  });
  let recipients = members.map((m) => m.userId);
  const { statusChange, transactionId } = input;

  if (statusChange && transactionId && recipients.length > 0) {
    // Só some a notificação ainda não lida: quem já leu precisa saber que voltou atrás.
    const undone = await tx.notification.findMany({
      where: {
        householdId: actor.householdId,
        transactionId,
        actorId: actor.id,
        action: `${statusChange.to}>${statusChange.from}`,
        readAt: null,
        createdAt: { gte: new Date(Date.now() - UNDO_WINDOW_MS) },
      },
      select: { id: true, userId: true },
    });
    if (undone.length > 0) {
      await tx.notification.deleteMany({ where: { id: { in: undone.map((n) => n.id) } } });
      const skip = new Set(undone.map((n) => n.userId));
      recipients = recipients.filter((id) => !skip.has(id));
    }
  }
  if (recipients.length === 0) return;

  const ids = recipients.map(() => randomUUID());
  await tx.notification.createMany({
    data: recipients.map((userId, i) => ({
      id: ids[i],
      householdId: actor.householdId,
      userId,
      actorId: actor.id,
      type: "CHANGE" as const,
      title: input.text.title.slice(0, 255),
      detail: input.text.detail,
      month: input.month ? monthToDate(input.month) : null,
      transactionId: transactionId ?? null,
      action: statusChange ? `${statusChange.from}>${statusChange.to}` : null,
    })),
  });
  // roda depois da resposta; se a transação for desfeita, as notificações não existem e nada é enviado
  after(() => pushChanges(ids));
}

/** Cria os avisos de contas que vencem hoje e amanhã e dá como lidos os que perderam o sentido. */
export async function syncDueNotifications(householdId: string, now: Date = new Date()): Promise<void> {
  const dates = billDates(now);
  const [rows, members, open] = await Promise.all([
    db.transaction.findMany({
      where: {
        householdId,
        type: "EXPENSE",
        status: "PENDING",
        dueDay: { not: null },
        month: { in: dates.months.map(monthToDate) },
      },
      select: { id: true, type: true, status: true, description: true, amount: true, month: true, dueDay: true },
    }),
    db.householdMember.findMany({ where: { householdId }, select: { userId: true } }),
    db.notification.findMany({
      where: { householdId, type: "DUE", readAt: null },
      select: { id: true, transactionId: true, dedupeKey: true },
    }),
  ]);

  const wanted = rows.flatMap((t) => {
    const month = dateToMonthKey(t.month);
    const when = dueWhen({ ...t, month }, dates);
    if (!when || t.dueDay === null) return [];
    const date = dueDate(month, t.dueDay);
    return members.map(({ userId }) => ({
      householdId,
      userId,
      type: "DUE" as const,
      title: dueTitle(t.description, when, date).slice(0, 255),
      detail: formatBRL(toCents(t.amount)),
      month: t.month,
      transactionId: t.id,
      dedupeKey: dueKey(userId, t.id, date, when),
    }));
  });
  if (wanted.length > 0) {
    const existing = await db.notification.findMany({
      where: { dedupeKey: { in: wanted.map((w) => w.dedupeKey) } },
      select: { dedupeKey: true },
    });
    const have = new Set(existing.map((e) => e.dedupeKey));
    const missing = wanted.filter((w) => !have.has(w.dedupeKey));
    if (missing.length > 0) await db.notification.createMany({ data: missing, skipDuplicates: true });
  }

  // conta paga, agendada, excluída ou com a data mudada: o aviso antigo deixa de contar
  if (open.length > 0) {
    const ids = [...new Set(open.flatMap((n) => (n.transactionId ? [n.transactionId] : [])))];
    const current = await db.transaction.findMany({
      where: { id: { in: ids }, householdId, type: "EXPENSE", status: "PENDING", dueDay: { not: null } },
      select: { id: true, month: true, dueDay: true },
    });
    const dateOf = new Map(current.map((t) => [t.id, dueDate(dateToMonthKey(t.month), t.dueDay!)]));
    const stale = open.filter(
      (n) => !n.transactionId || !n.dedupeKey || dateOf.get(n.transactionId) !== dateFromDueKey(n.dedupeKey),
    );
    if (stale.length > 0) {
      await db.notification.updateMany({ where: { id: { in: stale.map((n) => n.id) } }, data: { readAt: now } });
    }
  }
  await syncSettlementNotifications(householdId, now);
}

/** Pessoa e mês de um aviso de acerto, tirados da chave: "acerto:{pessoa}:{mês}:{valor}:{usuário}". */
export function settlementKeyParts(key: string | null): { personId: string; month: MonthKey } | null {
  const m = key?.match(/^acerto:([^:]+):(d{4}-d{2}):/);
  return m ? { personId: m[1], month: m[2] as MonthKey } : null;
}

/**
 * Avisa quando o mês de uma pessoa pode ser acertado (tudo aconteceu, ou o mês acabou) e ainda
 * sobra ou falta dinheiro dela. Olha os três últimos meses; o aviso some quando o mês é acertado.
 * O valor entra na chave: se mudar, o aviso antigo dá lugar a um novo.
 */
async function syncSettlementNotifications(householdId: string, now: Date): Promise<void> {
  const current = currentMonthKey(now);
  const months = [addMonths(current, -2), addMonths(current, -1), current];
  const [rows, members, open] = await Promise.all([
    db.transaction.findMany({
      where: { householdId, ownerId: { not: null }, month: { in: months.map(monthToDate) } },
      select: { ownerId: true, month: true, type: true, status: true, amount: true, isSettlement: true, owner: { select: { name: true } } },
    }),
    db.householdMember.findMany({ where: { householdId }, select: { userId: true } }),
    db.notification.findMany({ where: { householdId, type: "SETTLEMENT", readAt: null }, select: { id: true, dedupeKey: true } }),
  ]);

  const groups = new Map<string, { personId: string; name: string; month: MonthKey; items: StatementItem[] }>();
  for (const t of rows) {
    const month = dateToMonthKey(t.month);
    const k = `${t.ownerId}:${month}`;
    const g = groups.get(k) ?? { personId: t.ownerId!, name: t.owner?.name ?? "", month, items: [] };
    g.items.push({ type: t.type, status: t.status, amountCents: toCents(t.amount), isSettlement: t.isSettlement });
    groups.set(k, g);
  }

  const wanted = [...groups.values()].flatMap((g) => {
    const s = settlementNotice(g.items, g.month, current);
    if (!s) return [];
    const signed = s.type === "EXPENSE" ? s.amountCents : -s.amountCents;
    return members.map(({ userId }) => ({
      householdId,
      userId,
      type: "SETTLEMENT" as const,
      // sem valor no título: ele também vai para a tela bloqueada do celular
      title: `${g.name}: acerto de ${monthName(g.month).replace(/ de d+$/, "")}`.slice(0, 255),
      detail: `${s.type === "EXPENSE" ? "Devolver" : "Cobrar"} ${formatBRL(s.amountCents)}`,
      month: monthToDate(g.month),
      dedupeKey: `acerto:${g.personId}:${g.month}:${signed}:${userId}`,
    }));
  });
  if (wanted.length > 0) {
    const existing = await db.notification.findMany({
      where: { dedupeKey: { in: wanted.map((w) => w.dedupeKey) } },
      select: { dedupeKey: true },
    });
    const have = new Set(existing.map((e) => e.dedupeKey));
    const missing = wanted.filter((w) => !have.has(w.dedupeKey));
    if (missing.length > 0) await db.notification.createMany({ data: missing, skipDuplicates: true });
  }

  // mês acertado ou valor mudado: o aviso antigo deixa de contar
  const keep = new Set(wanted.map((w) => w.dedupeKey));
  const stale = open.filter((n) => !n.dedupeKey || !keep.has(n.dedupeKey));
  if (stale.length > 0) {
    await db.notification.updateMany({ where: { id: { in: stale.map((n) => n.id) } }, data: { readAt: now } });
  }
}

/** Número do sino. Uma falha aqui não pode derrubar as telas do app. */
export async function getUnreadCount(user: Actor): Promise<number> {
  try {
    await syncDueNotifications(user.householdId);
    return await db.notification.count({ 
      where: { userId: user.id, householdId: user.householdId, readAt: null, createdAt: { gte: notificationCutoff() } },
    });
  } catch (err) {
    console.error("[avisos] falha ao contar:", err);
    return 0;
  }
}

export function notificationCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - NOTIFICATION_DAYS * 864e5);
}
