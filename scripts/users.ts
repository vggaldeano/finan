/**
 * Gerenciamento de usuários do finan (não existe tela de cadastro).
 *
 *   npm run user:create -- <usuario> "<Nome>"     cria o usuário (e o orçamento, se ainda não existir)
 *   npm run user:password -- <usuario>            troca a senha e encerra as sessões dele
 *   npm run user:list                             lista usuários
 *   npm run user:unlock -- <usuario>              desbloqueia após muitas tentativas erradas
 *
 * A senha é pedida no terminal sem aparecer na tela.
 * Para automação: --password-stdin lê a senha da entrada padrão (uma linha).
 */
import "dotenv/config";
import { hashPassword } from "../src/lib/auth/password";
import { normalizeUsername, passwordProblem } from "../src/lib/auth/policy";

const HOUSEHOLD_NAME = "Família";

async function readHidden(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) throw new Error("Terminal sem suporte a digitação oculta. Use --password-stdin.");
  process.stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Cancelado."));
          return;
        }
        if (ch === "\u0008" || ch === "\u007f") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
        } else if (ch >= " ") {
          value += ch;
          process.stdout.write("*");
        }
      }
    };
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    stdin.on("data", onData);
  });
}

async function readStdinLine(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8").split(/\r?\n/)[0];
}

async function askNewPassword(fromStdin: boolean): Promise<string> {
  if (fromStdin) {
    const pw = await readStdinLine();
    const problem = passwordProblem(pw);
    if (problem) throw new Error(problem);
    return pw;
  }
  for (;;) {
    const pw = await readHidden("Senha (mín. 12 caracteres): ");
    const problem = passwordProblem(pw);
    if (problem) {
      console.log(problem);
      continue;
    }
    const again = await readHidden("Repita a senha: ");
    if (again !== pw) {
      console.log("As senhas não conferem. Tente de novo.");
      continue;
    }
    return pw;
  }
}

function usage(): never {
  console.log(`Uso:
  npm run user:create -- <usuario> "<Nome>"
  npm run user:password -- <usuario>
  npm run user:list
  npm run user:unlock -- <usuario>`);
  process.exit(1);
}

async function main() {
  const argv = process.argv.slice(2);
  const fromStdin = argv.includes("--password-stdin");
  const [command, rawUsername, ...rest] = argv.filter((a) => a !== "--password-stdin");
  if (!command) usage();

  const { db } = await import("../src/lib/db");
  try {
    if (command === "list") {
      const users = await db.user.findMany({
        orderBy: { createdAt: "asc" },
        include: { memberships: { include: { household: true } }, _count: { select: { sessions: true } } },
      });
      if (users.length === 0) console.log("Nenhum usuário.");
      for (const u of users) {
        const lock = u.lockedUntil && u.lockedUntil > new Date() ? "  [BLOQUEADO]" : "";
        const hh = u.memberships.map((m) => `${m.household.name} (${m.household.id}, ${m.role})`).join(", ");
        console.log(`${u.username.padEnd(20)} ${u.name.padEnd(24)} sessões: ${u._count.sessions}  orçamento: ${hh || "-"}${lock}`);
      }
      return;
    }

    if (!rawUsername) usage();
    const username = normalizeUsername(rawUsername);
    if (!username) throw new Error("Usuário inválido: use 3–32 caracteres a-z, 0-9, ponto, _ ou -.");

    if (command === "create") {
      const name = rest.join(" ").trim();
      if (!name) throw new Error('Informe o nome: npm run user:create -- <usuario> "<Nome>"');
      if (await db.user.findUnique({ where: { username } })) throw new Error(`O usuário "${username}" já existe.`);
      const passwordHash = await hashPassword(await askNewPassword(fromStdin));

      let household = await db.household.findFirst({ orderBy: { createdAt: "asc" } });
      household ??= await db.household.create({ data: { name: HOUSEHOLD_NAME } });
      const isFirst = (await db.householdMember.count({ where: { householdId: household.id } })) === 0;
      const user = await db.user.create({
        data: {
          username,
          name,
          passwordHash,
          memberships: { create: { householdId: household.id, role: isFirst ? "OWNER" : "MEMBER" } },
        },
      });
      console.log(`Usuário "${user.username}" criado no orçamento "${household.name}".`);
      console.log(`Id do orçamento (para a importação): ${household.id}`);
      return;
    }

    const user = await db.user.findUnique({ where: { username } });
    if (!user) throw new Error(`Usuário "${username}" não encontrado.`);

    if (command === "password") {
      const passwordHash = await hashPassword(await askNewPassword(fromStdin));
      await db.$transaction([
        db.user.update({
          where: { id: user.id },
          data: { passwordHash, passwordChangedAt: new Date(), failedLogins: 0, lockedUntil: null },
        }),
        db.session.deleteMany({ where: { userId: user.id } }),
      ]);
      console.log(`Senha de "${username}" alterada. Sessões abertas foram encerradas.`);
      return;
    }

    if (command === "unlock") {
      await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
      console.log(`Usuário "${username}" desbloqueado.`);
      return;
    }

    usage();
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(`Erro: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
