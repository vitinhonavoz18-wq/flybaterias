# Deploy e infraestrutura — FlyBaterias Parceiros

## Visão geral

| Item | Valor |
|---|---|
| Endereço oficial | https://parceiros.flybaterias.conectfly.com.br |
| Endereço alternativo | https://flybaterias-parceiros.vitinhonavoz18.workers.dev |
| Worker Cloudflare | `flybaterias-parceiros` (conta Conectfly) — independente do Worker `flybaterias` do site comercial |
| Arquivos estáticos | Cloudflare KV `flybaterias-parceiros-assets` (binding `STATIC`) |
| Banco/Auth/Realtime/Storage | Supabase `flybaterias-parceiros` (ref `ynraxdvmwrsugbexndaf`, São Paulo) |
| Adaptador | OpenNext para Cloudflare (`@opennextjs/cloudflare`), Next.js 16 |
| Agendador do motor | `pg_cron` no Supabase (`app.tick()` a cada 5 s) + Cron do Worker (1/min, opcional) |
| Plano | Gratuito (Workers, KV e Supabase) — Worker ≈ 1,97 MB compactado (limite 3 MB) |

```
Navegador ─► Worker flybaterias-parceiros (Cloudflare)
              ├─ arquivo estático? → KV STATIC (cache na borda; /_next/static imutável por 1 ano)
              └─ demais rotas → Next.js (OpenNext): páginas, proxy de sessão, /api/v1/*
Navegador ─► Supabase (Auth, PostgREST/RPC, Realtime, Storage) — segurança por RLS
```

## Como publicar uma atualização

```bash
cd parceiros
npm ci
npm run cf:deploy     # build OpenNext → envia ao KV só os arquivos novos → wrangler deploy
```
Pré-requisitos: `CLOUDFLARE_API_TOKEN` com **Workers Scripts: Edit**, **Workers KV Storage: Edit** e **Workers Routes/Custom Domains** (zona conectfly.com.br), e o arquivo `.env.production.local` (ou variáveis de ambiente) com:

| Variável | Onde | Observação |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | build | URL pública do projeto |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | build | chave **publicável** (`sb_publishable_…`). Nunca a service role |
| `NEXT_PUBLIC_APP_URL` | build + `vars` do wrangler | `https://parceiros.flybaterias.conectfly.com.br` |
| `NEXT_PUBLIC_APP_ENV` | build | `staging` (simulador liberado) ou `production` |
| `CRON_SECRET`, `SYSTEM_API_KEY` | secret do Worker (`wrangler secret put`) | opcionais: reforço do agendador |
| `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_WEBHOOK_API_KEY` | secret do Worker | quando houver gateway |

### Pipeline (GitHub Actions)
`.github/workflows/deploy-parceiros.yml` — só dispara com mudanças em `parceiros/**` (não toca no site comercial):
- Pull request: typecheck, lint e testes do banco (PostgreSQL de serviço). **Não publica.**
- Push na `main` ou na branch de entrega, ou execução manual: valida e executa `npm run cf:deploy`, depois verifica o endereço (HTTP 200).
- Usa o secret `CLOUDFLARE_API_TOKEN` por referência.

> **Situação em 01/12/2026:** o GitHub Actions está ativo e a etapa de **validação passa** (tipos, lint e 32 testes). A etapa de **publicação automática** para com o aviso *"Secret ausente"*, porque o repositório **não tem** o secret `CLOUDFLARE_API_TOKEN` (o site comercial também é publicado manualmente). Para ativar o deploy automático: GitHub → repositório → *Settings → Secrets and variables → Actions → New repository secret* → nome `CLOUDFLARE_API_TOKEN`, valor = token do Cloudflare com **Workers Scripts: Edit**, **Workers KV Storage: Edit** e **Workers Routes: Edit** (zona conectfly.com.br). O próprio pipeline verifica o token e mostra o resultado como anotação, sem exibir o valor. A branch de produção do pipeline é `main` (ainda não existe; a branch padrão atual é `claude/cool-wozniak-ce1bxk`). Enquanto isso, a branch de entrega também publica.

## Problemas resolvidos

### Erro 401 no envio dos arquivos estáticos
**Causa:** o "Static Assets" do Workers envia arquivos para `/workers/assets/upload` usando um **token temporário (JWT)** da sessão de upload. No ambiente de execução usado (proxy que injeta a credencial oficial do Cloudflare no cabeçalho `Authorization`), esse JWT era substituído e o Cloudflare respondia 401. Não era token expirado, conta errada nem falta de escopo.
**Solução:** arquivos estáticos publicados no **Workers KV** pela API oficial (autenticação normal), com chaves endereçadas pelo conteúdo (`a/<sha256>`), mesmo padrão já usado em outros projetos da conta (`casal-imoveis-assets`). O Worker (`worker.ts`) serve esses arquivos com `Content-Type`, `ETag` e cache na borda (Cache API) e repassa o resto ao Next.js. Benefícios extras: envio incremental (só arquivos novos) e rollback seguro (versões antigas continuam no KV).

### Limite de tamanho do Worker
Embutir os arquivos no Worker resultaria em ≈ 3,05 MB (acima de 3 MB). Com o KV, o Worker contém só código: **≈ 1,97 MB compactado**. Os arquivos estáticos (82 arquivos, ≈ 2,7 MB) ficam fora do bundle.

### Sessão perdida logo após o login (corrigido em produção)
Condição de corrida: a tela de login navegava antes do estado de autenticação ser atualizado e o layout do painel redirecionava de volta ao login. Correções: o login aguarda `refresh()` do estado; o estado marca "carregando" durante a troca; o `proxy.ts` usa `getClaims()` (validação local da assinatura) e não expulsa o usuário em falhas temporárias de rede.

## Rollback
1. Versões: `npx wrangler deployments list` (ou Cloudflare → Workers → flybaterias-parceiros → *Deployments*).
2. Voltar: `npx wrangler rollback <version-id>` (ou botão *Rollback* no painel). Os arquivos estáticos antigos continuam no KV, então a versão anterior funciona imediatamente.
3. Banco: migrations são apenas aditivas; para desfazer uma mudança de banco, criar uma migration corretiva (nunca apagar dados).

## Supabase — configuração de autenticação (painel do Supabase)
*Authentication → URL Configuration*:
- **Site URL:** `https://parceiros.flybaterias.conectfly.com.br`
- **Redirect URLs:** `https://parceiros.flybaterias.conectfly.com.br/**` e `https://flybaterias-parceiros.vitinhonavoz18.workers.dev/**`

Sem isso, os links dos e-mails (confirmação de cadastro e recuperação de senha) apontam para `localhost`. Login com senha, sessão e logout não dependem dessa configuração.

## Monitoramento
- Logs do Worker: Cloudflare → Workers → flybaterias-parceiros → *Logs* (observability ativo) ou `npx wrangler tail flybaterias-parceiros`.
- Banco: Supabase → *Logs* e *Advisors*; agendador em `select * from cron.job_run_details order by start_time desc limit 20;`.
- Testes no ambiente publicado: `E2E_BASE=<url> DEMO_PASSWORD=<senha demo> NEXT_PUBLIC_SUPABASE_URL=… NEXT_PUBLIC_SUPABASE_ANON_KEY=… npm run test:live`.

## Dados de demonstração
O ambiente atual é de **homologação** e contém dados fictícios marcados com `[DEMO]`/`is_demo`. As contas `*@demo.flybaterias.test` usam uma senha que não está no repositório. Antes de operar com lojas reais: remover ou desativar as contas demo (Supabase → Authentication → Users), definir `NEXT_PUBLIC_APP_ENV=production` e `enable_simulator=false`.
