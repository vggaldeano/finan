import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../generated/prisma/client";

/**
 * A Hostinger limita o usuário do banco a 500 conexões por hora. Por padrão o pool mantém 10
 * abertas o tempo todo e reabre cada uma que o servidor fecha por inatividade, o que estoura o
 * limite até sem ninguém usando o app. Com minimumIdle 0, só abre conexão quando há consulta.
 */
export function withPoolLimits(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  if (!url.searchParams.has("connectionLimit")) url.searchParams.set("connectionLimit", "3");
  if (!url.searchParams.has("minimumIdle")) url.searchParams.set("minimumIdle", "0");
  return url.toString();
}

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não configurada (veja .env.example)");
  return new PrismaClient({ adapter: new PrismaMariaDb(withPoolLimits(url)) });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Cliente Prisma único por processo: cada cliente a mais teria o próprio pool de conexões. */
export const db: PrismaClient = globalForPrisma.prisma ?? createClient();

globalForPrisma.prisma = db;
