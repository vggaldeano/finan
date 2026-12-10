/**
 * Marca como de uma pessoa (ex.: "Mãe") os lançamentos ainda "nossos" cuja descrição começa com um prefixo,
 * como os que vieram da planilha na seção "Mãe" ("Mãe - Aluguel").
 *
 *   npm run owner:tag -- "Mãe" --prefix "Mãe - " --dry-run     só mostra o que seria marcado
 *   npm run owner:tag -- "Mãe" --prefix "Mãe - "               marca
 *
 * A pessoa precisa existir (Ajustes > Pessoas que você controla). Com um só orçamento no banco,
 * ele é usado; com mais de um, informe --household <id>.
 */
import "dotenv/config";
import { formatBRL, toCents } from "../src/lib/money";
import { dateToMonthKey } from "../src/lib/month";

function parseArgs(argv: string[]) {
  const args = { person: "", prefix: "", household: "", dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--prefix") args.prefix = argv[++i] ?? "";
    else if (a === "--household") args.household = argv[++i] ?? "";
    else if (!a.startsWith("--") && !args.person) args.person = a;
    else throw new Error(`Opção desconhecida: ${a}`);
  }
  if (!args.person || !args.prefix) throw new Error('Uso: npm run owner:tag -- "<pessoa>" --prefix "<início da descrição>" [--dry-run]');
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { db } = await import("../src/lib/db");
  try {
    const households = await db.household.findMany({ where: args.household ? { id: args.household } : {}, select: { id: true } });
    if (households.length !== 1) throw new Error(households.length === 0 ? "Orçamento não encontrado" : "Há mais de um orçamento: informe --household <id>");
    const householdId = households[0].id;
    const person = await db.person.findFirst({ where: { householdId, name: args.person } });
    if (!person) throw new Error(`"${args.person}" não está cadastrada em Ajustes > Pessoas que você controla`);

    const where = { householdId, ownerId: null, description: { startsWith: args.prefix } };
    const [entries, rules, plans] = await Promise.all([
      db.transaction.findMany({ where, orderBy: { month: "asc" }, select: { description: true, month: true, type: true, amount: true } }),
      db.recurrenceRule.count({ where }),
      db.installmentPlan.count({ where }),
    ]);
    for (const t of entries) {
      console.log(`  ${dateToMonthKey(t.month)}  ${t.type === "INCOME" ? "+" : "-"}${formatBRL(toCents(t.amount)).padStart(14)}  ${t.description}`);
    }
    console.log(`\n${entries.length} lançamento(s), ${rules} fixo(s) e ${plans} parcelamento(s) começam com "${args.prefix}".`);
    if (args.dryRun) {
      console.log("--dry-run: nada foi gravado.");
      return;
    }
    await db.$transaction([
      db.transaction.updateMany({ where, data: { ownerId: person.id } }),
      db.recurrenceRule.updateMany({ where, data: { ownerId: person.id } }),
      db.installmentPlan.updateMany({ where, data: { ownerId: person.id } }),
    ]);
    console.log(`Marcados como de ${person.name}.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
