import { db } from "@/lib/db";
import { verifyAgainstDummy } from "@/lib/auth/password";

export const dynamic = "force-dynamic";

/** Só o tipo/código do erro: nunca a mensagem, que pode conter host ou usuário do banco. */
function errorCode(err: unknown): string {
  const text = err instanceof Error ? err.message + JSON.stringify(err) : "";
  if (text.includes("max_connections_per_hour")) return "limite de conexões por hora da Hostinger";
  const e = err as { name?: string; code?: string; cause?: { kind?: string; code?: string; originalCode?: string } };
  return [e?.name, e?.code, e?.cause?.kind, e?.cause?.code ?? e?.cause?.originalCode].filter(Boolean).join(" / ") || "desconhecido";
}

/** Diagnóstico da publicação: confere banco e módulo de senha sem revelar dados. */
export async function GET() {
  const url = process.env.DATABASE_URL;
  let host = "ausente";
  if (url) {
    try {
      const h = new URL(url).hostname;
      host = h === "localhost" || h === "127.0.0.1" ? h : "remoto";
    } catch {
      host = "invalida";
    }
  }

  let banco = "ok";
  try {
    await db.user.count();
  } catch (err) {
    console.error("[saude] banco:", err);
    banco = `erro: ${errorCode(err)}`;
  }

  let senha = "ok";
  try {
    await verifyAgainstDummy("teste");
  } catch (err) {
    console.error("[saude] argon2:", err);
    senha = `erro: ${errorCode(err)}`;
  }

  const ok = banco === "ok" && senha === "ok";
  return Response.json(
    { ok, databaseUrl: host, banco, senha, node: process.version },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
