# Deploy

## 1. Supabase
1. Crie um projeto **dedicado** (ex.: `flybaterias-parceiros`, região São Paulo).
2. Aplique as migrations em ordem (`supabase/migrations`), pelo SQL Editor ou `supabase db push`.
3. Auth → URL Configuration: Site URL = endereço do painel; Redirect URLs: `<url>/auth/callback`. Ative confirmação de e-mail.
4. Database → Extensions: confirme `pg_cron` (a migration agenda `app.tick()` a cada 5 s).
5. Crie sua conta pelo `/cadastro` e rode `select app.grant_platform_role('seu@email', 'SUPER_ADMIN');`.
6. (Somente homologação) dados demo: `select set_config('app.allow_demo_seed','on',false);` + conteúdo de `supabase/seed.sql` na mesma execução.

## 2. Cloudflare (OpenNext)
```bash
cd parceiros
npm run cf:build           # gera .open-next
npx wrangler secret put CRON_SECRET
npx wrangler secret put SYSTEM_API_KEY      # chave com escopo system:tick
npm run cf:deploy
```
Variáveis públicas (`NEXT_PUBLIC_*`) precisam estar no ambiente **no momento do build**. O Worker `flybaterias-parceiros` é separado do Worker do site. Domínio sugerido: `parceiros.conectfly.com.br` (descomente `routes` no `wrangler.jsonc`).

## 3. Checklist de produção
- [ ] `NEXT_PUBLIC_APP_ENV=production` (desliga simulador) e `enable_simulator=false`
- [ ] Nenhum dado demo no banco de produção
- [ ] Margens, taxas e tributos revisados pelo financeiro/contabilidade
- [ ] Termos e política revisados pelo jurídico
- [ ] Teste completo com 2 lojas reais em homologação
