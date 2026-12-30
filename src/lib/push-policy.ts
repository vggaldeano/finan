import { createHash, timingSafeEqual } from "node:crypto";

export type PushPayload = { title: string; body: string; tag: string };

const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

/** Só serviços de push conhecidos: o servidor não pode ser usado para chamar outros endereços. */
export function isAllowedEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && u.port === "" && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** Confere "Authorization: Bearer <segredo>" em tempo constante. */
export function bearerMatches(header: string | null, secret: string): boolean {
  if (!secret) return false;
  return timingSafeEqual(Buffer.from(sha256(header ?? "")), Buffer.from(sha256(`Bearer ${secret}`)));
}

function listNames(names: string[]): string {
  const shown = names.slice(0, 4);
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} e mais ${rest}` : shown.join(", ");
}

/** Aviso das 8h. Sem valores em R$: aparece na tela bloqueada. */
/** `settlements`: títulos dos avisos de acerto novos (ex.: "Mãe: acerto de janeiro"), já sem valores. */
export function duePayload(today: string[], tomorrow: string[], settlements: string[] = []): PushPayload | null {
  const total = today.length + tomorrow.length;
  if (total === 0 && settlements.length === 0) return null;
  const lines = [
    ...(today.length ? [`Hoje: ${listNames(today)}`] : []),
    ...(tomorrow.length ? [`Amanhã: ${listNames(tomorrow)}`] : []),
    ...settlements.slice(0, 3),
  ];
  const title =
    total === 0
      ? settlements.length === 1
        ? "Mês pronto para acertar"
        : "Meses prontos para acertar"
      : total === 1
        ? "1 conta a vencer"
        : `${total} contas a vencer`;
  return { title, body: lines.join("\n"), tag: "vencimentos" };
}

/** Várias alterações seguidas viram um aviso só. `titles` nunca leva valores. */
export function changesPayload(actor: string, titles: string[]): PushPayload {
  return {
    title: "Alteração no orçamento",
    body: titles.length === 1 ? titles[0] : `${actor} fez ${titles.length} alterações`,
    tag: "alteracoes",
  };
}
