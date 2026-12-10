import { formatBRL } from "./money";

export type EntrySnapshot = {
  type: "INCOME" | "EXPENSE";
  description: string;
  amountCents: number;
  dueDay: number | null;
  status: "PENDING" | "SCHEDULED" | "PAID";
  notes: string | null;
  paymentMethodName: string | null;
  /** De quem é (null = nosso). Fora da comparação quando não informado. */
  ownerName?: string | null;
};

/** O título não leva valores em R$ (pode aparecer na tela bloqueada); eles ficam no detalhe. */
export type ChangeText = { title: string; detail: string | null };

export function statusLabel(type: EntrySnapshot["type"], status: EntrySnapshot["status"]): string {
  if (status === "SCHEDULED") return "agendado";
  if (type === "INCOME") return status === "PAID" ? "recebido" : "a receber";
  return status === "PAID" ? "pago" : "a pagar";
}

export function statusChangeText(actor: string, e: Pick<EntrySnapshot, "type" | "description" | "status">): ChangeText {
  return { title: `${actor} marcou ${e.description} como ${statusLabel(e.type, e.status)}`, detail: null };
}

type Comparable = Omit<EntrySnapshot, "status" | "type" | "notes"> &
  Partial<Pick<EntrySnapshot, "status" | "type" | "notes">>;

/** Lista do que mudou, ou vazia se nada mudou. */
export function diffLines(before: Comparable, after: Comparable): string[] {
  const lines: string[] = [];
  const add = (label: string, a: string, b: string) => {
    if (a !== b) lines.push(`${label}: de ${a} para ${b}`);
  };
  const typeName = (t: Comparable["type"]) => (t === "INCOME" ? "receita" : "despesa");
  add("Descrição", before.description, after.description);
  add("Valor", formatBRL(before.amountCents), formatBRL(after.amountCents));
  add("Dia", String(before.dueDay ?? "nenhum"), String(after.dueDay ?? "nenhum"));
  add("Conta/cartão", before.paymentMethodName ?? "nenhum", after.paymentMethodName ?? "nenhum");
  add("Tipo", typeName(before.type), typeName(after.type));
  if (before.ownerName !== undefined && after.ownerName !== undefined) {
    add("De quem", before.ownerName ?? "nosso", after.ownerName ?? "nosso");
  }
  if (before.status && after.status && before.status !== after.status) {
    add("Situação", statusLabel(before.type ?? "EXPENSE", before.status), statusLabel(after.type ?? "EXPENSE", after.status));
  }
  if ((before.notes || null) !== (after.notes || null)) lines.push("Observação alterada");
  return lines;
}

/** Texto da edição de um lançamento, ou null se nada mudou. */
export function entryUpdateText(
  actor: string,
  before: EntrySnapshot,
  after: EntrySnapshot,
  scopeNote: string | null = null,
): ChangeText | null {
  const lines = diffLines(before, after);
  if (lines.length === 0) return null;
  if (lines.length === 1 && before.status !== after.status) return statusChangeText(actor, after);
  return {
    title: `${actor} editou ${before.description}`,
    detail: [...lines, ...(scopeNote ? [scopeNote] : [])].join("\n"),
  };
}
