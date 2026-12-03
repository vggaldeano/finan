# Roadmap de Implementação
1. ✅ Projeto Next.js + repositório GitHub
2. ✅ MySQL (Hostinger) e Prisma — migrações aplicadas
3. ✅ Login com usuário e senha (Argon2id, sessões, bloqueio de tentativas)
4. ✅ Lançamentos (CRUD), status, contas/cartões
5. ✅ Parcelamentos e recorrências
6. ✅ Tela do mês (mobile), relatórios, ajustes
7. ✅ PWA (manifest, ícones, service worker)
8. ✅ Importador da planilha (72 meses conferidos)
9. ✅ Usuários criados e histórico importado (1.540 lançamentos, 63 parcelamentos)
10. ✅ Publicado na Hostinger (https://finan.facilo.com.br)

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
