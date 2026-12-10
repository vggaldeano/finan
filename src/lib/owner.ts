/**
 * "De quem": lançamentos sem pessoa são "Nosso"; os de uma pessoa (ex.: "Mãe") ficam à parte.
 * O filtro vai no endereço como ?de= (ausente = nosso, "todos" = tudo, ou o id da pessoa).
 */
export type Person = { id: string; name: string };

export type OwnerFilter = { kind: "nosso" } | { kind: "todos" } | { kind: "pessoa"; id: string; name: string };

export const NOSSO: OwnerFilter = { kind: "nosso" };

/** Lê o ?de= do endereço. Pessoa desconhecida vale como "nosso". */
export function parseOwnerFilter(value: unknown, people: Person[]): OwnerFilter {
  if (value === "todos") return { kind: "todos" };
  const p = typeof value === "string" ? people.find((x) => x.id === value) : undefined;
  return p ? { kind: "pessoa", id: p.id, name: p.name } : NOSSO;
}

/** Valor do ?de= para o filtro, ou null quando é o padrão ("nosso"). */
export function ownerParam(filter: OwnerFilter): string | null {
  return filter.kind === "todos" ? "todos" : filter.kind === "pessoa" ? filter.id : null;
}

/** Condição do Prisma para os lançamentos do filtro. */
export function ownerWhere(filter: OwnerFilter): { ownerId?: string | null } {
  return filter.kind === "nosso" ? { ownerId: null } : filter.kind === "pessoa" ? { ownerId: filter.id } : {};
}

/** Id da pessoa para um lançamento novo aberto com esse filtro (null = nosso). */
export function defaultOwnerId(filter: OwnerFilter): string | null {
  return filter.kind === "pessoa" ? filter.id : null;
}

/** Junta parâmetros de endereço, deixando de fora os vazios: query({ de: "x", conta: null }) → "?de=x". */
export function query(params: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : "";
}
