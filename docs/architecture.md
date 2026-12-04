# Arquitetura
- **Frontend/Backend**: Next.js 16 (App Router, Server Actions), publicado como Node.js Web App na Hostinger
- **Database**: MySQL (Hostinger)
- **ORM**: Prisma 7 com `@prisma/adapter-mariadb`
- **Login**: usuário e senha próprios (sem Google, sem tela de cadastro)
  - senha com hash Argon2id (`@node-rs/argon2`), mínimo de 12 caracteres
  - sessão em cookie `__Host-finan_session` (HttpOnly, Secure, SameSite=Lax), 30 dias, renovada com o uso;
    o banco guarda só o SHA-256 do token
  - bloqueio: 5 erros seguidos bloqueiam o usuário por 15 min; 20 erros por IP em 15 min bloqueiam o IP
  - `src/proxy.ts` barra quem não tem cookie; `requireUser()` valida a sessão em toda página e Server Action
  - contas criadas no terminal: `npm run user:create -- <usuario> "<Nome>"`
- **Estilização**: Tailwind CSS 4 com componentes próprios (`src/app/globals.css`), mobile-first, tema claro/escuro.
  Cores só pelos tokens de `globals.css`. Barra inferior no celular, menu lateral a partir de 1024px
- **PWA**: `src/app/manifest.ts` + `public/sw.js` (cache só de arquivos estáticos; dados nunca ficam no aparelho)
- **Notificações**: `src/lib/notifications.ts` grava o sino na mesma transação da alteração; `src/lib/push.ts` envia
  ao celular (Web Push, `web-push`) depois da resposta; `POST /api/avisos` é a rotina diária, protegida por `CRON_SECRET`

## Pastas
- `src/app/(app)/` — telas privadas: `mes/[mes]`, `fixos`, `relatorios`, `ajustes`
- `src/components/` — navegação (`app-nav`), folha modal sobre `<dialog>` (`sheet`), campos e títulos (`ui`), ícones
- `src/app/login/` — tela e ações de login
- `src/lib/` — regras de domínio (`month`, `money`, `schedule`, `balance`, `finance`) e `auth/`
- `src/lib/planilha/` — leitura da planilha antiga
- `scripts/` — `users.ts` (contas) e `import-planilha.ts` (importação)
