# Roadmap de Implementação
1. ✅ Projeto Next.js + repositório GitHub
2. ✅ MySQL (Hostinger) e Prisma — migrações aplicadas
3. ✅ Login com usuário e senha (Argon2id, sessões, bloqueio de tentativas)
4. ✅ Lançamentos (CRUD), status, contas/cartões
5. ✅ Parcelamentos e recorrências
6. ✅ Tela do mês (mobile), relatórios, ajustes
7. ✅ PWA (manifest, ícones, service worker)
8. ✅ Importador da planilha (72 meses conferidos); removido em 30/12/2026, depois que o histórico foi apagado
9. ✅ Usuários criados. O histórico da planilha (1.540 lançamentos) foi importado e apagado em 03/12/2026,
   com cópia guardada fora do repositório; desde então os lançamentos são feitos no próprio app
10. ✅ Publicado na Hostinger (https://finan.facilo.com.br)
11. ✅ Edição visível, saldo inicial, sino de notificações e avisos no celular
    (no ar falta: chaves VAPID e `CRON_SECRET` no hPanel e o cron diário; veja "Avisos no celular")
12. ✅ Novo visual: navegação com botão +, folhas de edição, tela do mês por situação, layout para desktop,
    linha do mês, paleta azul-noite e exclusão de contas e cartões em Ajustes

## Publicação na Hostinger (Node.js Web App)
- hPanel → Websites → Node.js → criar app a partir do repositório GitHub
- Versão do Node: 22 ou mais nova
- Variável de ambiente: `DATABASE_URL` (no servidor, prefira o host `localhost`)
- Limite da Hostinger: 500 conexões por hora por usuário do banco. `src/lib/db.ts` limita o pool por isso;
  se estourar, o `/saude` avisa e o acesso volta quando a hora do limite vira
- Diagnóstico: `/saude` mostra se o banco e o módulo de senha funcionam no servidor
- Comando de build: `npm ci && npm run db:deploy && npm run build`
- Comando de início: `npm start`
- Depois de publicar: criar os usuários (`npm run user:create`) apontando para o banco de produção

## Avisos no celular
1. `npm run push:keys` gera `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `CRON_SECRET`. Cadastre as três no hPanel, mais
   `VAPID_SUBJECT` com o endereço do site, e faça um novo deploy. Trocar as chaves depois obriga a reativar cada aparelho.
2. Cron diário às 11:00 UTC (8h de Brasília; confira o fuso no hPanel):
   `curl -fsS -X POST -H "Authorization: Bearer <CRON_SECRET>" https://finan.facilo.com.br/api/avisos`

A build da Hostinger não aplica migrações: rode `npm run db:deploy` antes de publicar código que muda o banco.
