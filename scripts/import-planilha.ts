/**
 * Importa a planilha "Orçamento Familiar" para o banco do finan.
 *
 *   npm run import:planilha -- "<arquivo.xlsx>" --dry-run
 *   npm run import:planilha -- "<arquivo.xlsx>" --household <id> [--paid-until 2026-11] [--replace]
 *
 * --dry-run     só lê e confere os totais; não grava nada (não precisa de banco)
 * --household   id do orçamento (Household) que recebe os dados
 * --paid-until  meses até este (inclusive) sem status na coluna K entram como Pago/Recebido.
 *               Padrão: mês anterior ao atual.
 * --replace     apaga o que foi importado antes e importa de novo
 * --so-total-da-planilha
 *               NÃO importa as receitas listadas que a fórmula do Saldo da planilha não soma
 *               (ex.: Vale, PLR). Padrão: importa (as de valor zero são sempre ignoradas).
 */
import "dotenv/config";
import { addMonths, compareMonths, currentMonthKey, isMonthKey, monthToDate, type MonthKey } from "../src/lib/month";
import { centsToDecimalString, formatBRL } from "../src/lib/money";
import { groupInstallments, parsePlanilha, type ParsedItem } from "../src/lib/planilha/parse";
import { openPlanilha } from "../src/lib/planilha/read-xlsx";
import { reconcile } from "../src/lib/planilha/reconcile";

const IMPORT_PREFIX = "xlsx:";

function parseArgs(argv: string[]) {
  const args = { file: "", dryRun: false, household: "", paidUntil: "", replace: false, includeOutside: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--so-total-da-planilha") args.includeOutside = false;
    else if (a === "--replace") args.replace = true;
    else if (a === "--household") args.household = argv[++i] ?? "";
    else if (a === "--paid-until") args.paidUntil = argv[++i] ?? "";
    else if (!a.startsWith("--")) args.file = a;
    else throw new Error(`Opção desconhecida: ${a}`);
  }
  if (!args.file) throw new Error("Informe o caminho do arquivo .xlsx");
  if (!args.paidUntil) args.paidUntil = addMonths(currentMonthKey(), -1);
  if (!isMonthKey(args.paidUntil)) throw new Error("--paid-until deve ser AAAA-MM");
  if (!args.dryRun && !args.household) throw new Error("Informe --household <id> (ou use --dry-run)");
  return args;
}

function statusFor(item: ParsedItem, paidUntil: MonthKey): "PENDING" | "SCHEDULED" | "PAID" {
  if (item.kStatus === "OK") return "PAID";
  if (item.kStatus === "AGENDADO") return "SCHEDULED";
  if (item.kStatus === "NAO_PAGO") return "PENDING";
  return compareMonths(item.month, paidUntil) <= 0 ? "PAID" : "PENDING";
}

function guessPaymentType(name: string): "CARTAO" | "CONTA" | "OUTRO" {
  if (/cart[aã]o/i.test(name)) return "CARTAO";
  if (/ita[uú]|nubank|santander|xp|bradesco|inter|c6|caixa|banco/i.test(name)) return "CONTA";
  return "OUTRO";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { read, formula, lastRow } = await openPlanilha(args.file);
  const { months, warnings } = parsePlanilha(read, lastRow, formula);
  const checks = reconcile(months);

  const allItems = months.flatMap((m) => m.items);
  // receitas fora do total com valor zero não acrescentam nada: sempre ignoradas
  const outside = allItems.filter((i) => !i.inSheetTotal && i.amountCents !== 0);
  for (const m of months) {
    m.items = m.items.filter((i) => i.inSheetTotal || (args.includeOutside && i.amountCents !== 0));
  }
  const affectedMonths = [...new Set(outside.map((i) => i.month))];
  const groups = groupInstallments(months);

  // ---------- relatório
  const items = months.flatMap((m) => m.items);
  console.log(`\nMeses lidos: ${months.length} (${months[0]?.month} a ${months.at(-1)?.month})`);
  console.log(
    `Lançamentos: ${items.length} (${items.filter((i) => i.type === "INCOME").length} receitas, ` +
      `${items.filter((i) => i.type === "EXPENSE").length} despesas)`,
  );
  console.log(`Parcelamentos identificados: ${groups.length}`);
  const methods = [...new Set(items.map((i) => i.paymentMethodName).filter(Boolean))] as string[];
  console.log(`Contas/cartões na coluna K: ${methods.join(", ") || "(nenhum)"}`);
  console.log(`Sem status na coluna K: Pago até ${args.paidUntil}, Pendente depois.\n`);

  console.log("Conferência mês a mês (lido x totais da planilha):");
  for (const c of checks) {
    const line =
      `  ${c.month}  receitas ${formatBRL(c.incomeCents).padStart(14)}  ` +
      `despesas ${formatBRL(c.expenseCents).padStart(14)}  pago(OK) ${formatBRL(c.okCents).padStart(14)}`;
    const notes = c.notes.length ? `  (obs.: ${c.notes.join("; ")})` : "";
    console.log(c.ok ? `${line}  ✔${notes}` : `${line}  ✘ ${c.problems.join("; ")}${notes}`);
  }
  const bad = checks.filter((c) => !c.ok);
  console.log(`\n${checks.length - bad.length}/${checks.length} meses conferem com a planilha (receitas e despesas).`);
  console.log(
    "obs.: o \"pago\" da planilha (SUMIF) às vezes não cobre todas as linhas; essas diferenças são da fórmula.",
  );

  if (outside.length) {
    console.log(
      `\nReceitas listadas mas FORA do Saldo da planilha (${outside.length}) — ` +
        (args.includeOutside ? "SERÃO importadas:" : "NÃO serão importadas (--so-total-da-planilha):"),
    );
    for (const it of outside) {
      console.log(`  ${it.month}  linha ${String(it.row).padEnd(5)} ${it.rawDescription.padEnd(30)} ${formatBRL(it.amountCents)}`);
    }
    if (args.includeOutside) {
      console.log(
        `Por isso, no app o saldo destes meses fica maior que o da planilha: ${affectedMonths.join(", ")}.`,
      );
    }
  }
  if (warnings.length) {
    console.log(`\nAvisos (${warnings.length}):`);
    for (const w of warnings) console.log(`  - ${w}`);
  }

  if (args.dryRun) {
    console.log("\n--dry-run: nada foi gravado.");
    return;
  }

  // ---------- gravação
  const { db } = await import("../src/lib/db");
  try {
    const household = await db.household.findUnique({ where: { id: args.household } });
    if (!household) throw new Error(`Orçamento ${args.household} não encontrado`);

    const existing = await db.transaction.count({
      where: { householdId: household.id, importKey: { startsWith: IMPORT_PREFIX } },
    });
    if (existing > 0 && !args.replace) {
      throw new Error(`Já existem ${existing} lançamentos importados. Use --replace para importar de novo.`);
    }

    await db.$transaction(
      async (tx) => {
        if (existing > 0) {
          const planIds = await tx.transaction.findMany({
            where: { householdId: household.id, importKey: { startsWith: IMPORT_PREFIX }, installmentPlanId: { not: null } },
            select: { installmentPlanId: true },
            distinct: ["installmentPlanId"],
          });
          await tx.transaction.deleteMany({
            where: { householdId: household.id, importKey: { startsWith: IMPORT_PREFIX } },
          });
          // remove parcelamentos que ficaram sem lançamentos
          for (const { installmentPlanId } of planIds) {
            const left = await tx.transaction.count({ where: { installmentPlanId } });
            if (left === 0) await tx.installmentPlan.delete({ where: { id: installmentPlanId! } });
          }
        }

        const methodIds = new Map<string, string>();
        for (const name of methods) {
          const pm = await tx.paymentMethod.upsert({
            where: { householdId_name: { householdId: household.id, name } },
            update: {},
            create: { householdId: household.id, name, type: guessPaymentType(name) },
          });
          methodIds.set(name, pm.id);
        }

        const planByItem = new Map<ParsedItem, string>();
        for (const g of groups) {
          const first = g.items[0];
          const plan = await tx.installmentPlan.create({
            data: {
              householdId: household.id,
              type: g.type,
              description: g.description,
              totalInstallments: g.total,
              installmentAmount: centsToDecimalString(first.amountCents),
              startMonth: monthToDate(g.startMonth),
              dueDay: first.dueDay,
              paymentMethodId: first.paymentMethodName ? methodIds.get(first.paymentMethodName) : null,
            },
          });
          for (const it of g.items) planByItem.set(it, plan.id);
        }

        const data = items.map((it) => {
          const status = statusFor(it, args.paidUntil);
          const planId = planByItem.get(it) ?? null;
          return {
            householdId: household.id,
            type: it.type,
            description: planId ? it.description : it.rawDescription,
            amount: centsToDecimalString(it.amountCents),
            month: monthToDate(it.month),
            dueDay: it.dueDay,
            status,
            paymentMethodId: it.paymentMethodName ? methodIds.get(it.paymentMethodName) : null,
            installmentPlanId: planId,
            installmentNumber: planId ? it.installment!.number : null,
            importKey: `${IMPORT_PREFIX}${it.month}:R${it.row}:${it.type === "INCOME" ? "C" : "F"}`,
          };
        });
        for (let i = 0; i < data.length; i += 500) {
          await tx.transaction.createMany({ data: data.slice(i, i + 500) });
        }
      },
      { timeout: 120_000 },
    );
    console.log(`\nImportação concluída: ${items.length} lançamentos e ${groups.length} parcelamentos.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(`\nErro: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
