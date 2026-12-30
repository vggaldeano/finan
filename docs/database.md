# Modelo de Dados (Prisma/MySQL)
Schema: `prisma/schema.prisma`. Valores em `Decimal(12,2)`; o mês de competência é um `DATE` do dia 1.

- **User** — usuário, nome, hash da senha, contador de falhas e bloqueio
- **Session** — id = SHA-256 do token do cookie, validade, último uso, navegador
- **LoginAttempt** — histórico de tentativas (limite por usuário e por IP)
- **Household / HouseholdMember** — o orçamento da família e quem participa dele; `balanceStartMonth` e
  `openingBalance` recomeçam o saldo acumulado em um mês
- **PushSubscription** — aparelho que recebe avisos; ligado à Session, então sair da conta encerra os avisos
- **Notification** — sino: uma linha por destinatário, com texto pronto, `readAt` e `dedupeKey` (vencimentos e acertos:
  `acerto:{pessoa}:{mês}:{valor}:{usuário}`)
- **PaymentMethod** — contas e cartões (Nubank, Itaú, …)
- **Person** — alguém de fora da família cujo dinheiro passa pelas nossas contas (ex.: "Mãe"). Transaction,
  InstallmentPlan e RecurrenceRule têm `ownerId` (nulo = "Nosso"); só se exclui uma pessoa sem lançamentos.
  `Transaction.isSettlement` marca os acertos com ela (repasse = despesa dela; reembolso = receita dela),
  que ficam fora de entradas, saídas e relatórios. O acerto fica no mês que ele fecha. "Passar a falta para o mês
  seguinte" grava dois acertos sem conta: uma receita dela no mês fechado e uma despesa dela no seguinte, que se anulam
- **Category** — opcional, para relatórios futuros
- **Transaction** — receitas e despesas (tipo, valor, mês, dia, status Pendente/Agendado/Pago,
  conta, parcela n/N, recorrência, `importKey` da antiga importação da planilha, hoje sem uso)
- **InstallmentPlan** — compra parcelada; ao criar, gera uma Transaction por parcela
- **RecurrenceRule** — lançamento fixo mensal; `generatedUntil` registra até onde já gerou, para um
  lançamento apagado não voltar

## Migrações na Hostinger
O usuário MySQL da hospedagem compartilhada não pode criar bancos, então `prisma migrate dev` (que usa
um banco temporário) não funciona. Para mudar o schema:

```
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > prisma/migrations/<AAAAMMDDhhmmss>_<nome>/migration.sql
npm run db:deploy
```
