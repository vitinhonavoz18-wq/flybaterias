# FlyBaterias Parceiros

Plataforma da **FlyBaterias** (ecossistema Conectfly) que conecta a demanda captada pela FlyBaterias a uma **rede de lojas parceiras** de baterias automotivas. A FlyBaterias anuncia, atende e vende; o **motor de distribuição** escolhe automaticamente a loja elegível de **menor custo**, que aceita, entrega e instala.

**No ar (homologação):** https://parceiros.flybaterias.conectfly.com.br — admin em `/admin`, cadastro de parceiros em `/cadastro`. Publicação e rollback: [docs/DEPLOY.md](docs/DEPLOY.md).

> Independente do site comercial (`../` — flybaterias.conectfly.com.br). Nenhum arquivo do site foi alterado além de excluir esta pasta da verificação dele.

## Módulos

| Área | Rota | Quem usa |
|---|---|---|
| Landing de captação de parceiros, termos e privacidade | `/`, `/termos-de-parceria`, `/privacidade` | Público |
| Cadastro em 6 etapas (salva o progresso) | `/cadastro`, `/cadastro/loja` | Lojista |
| Painel do lojista: dashboard, Kanban em tempo real, oferta com alerta sonoro, histórico, catálogo/preços/estoque (importação CSV, massa, histórico), disponibilidade, áreas, entregadores, equipe, desempenho, financeiro, configurações | `/painel/*` | Owner, gerente, atendente |
| Área do entregador (mobile) | `/entregador` | Entregador |
| Super Admin: dashboard, pedidos ao vivo, **central comercial**, CRM, **monitor do motor**, ocorrências, cobertura, lojas/aprovação, catálogo universal, margens, financeiro (ledger, recebimentos, repasses, conciliação, despesas, rentabilidade), marketing/CAC, configurações, usuários, API, auditoria, simulador | `/admin/*` | Equipe FlyBaterias |
| API pública v1 + OpenAPI | `/api/v1/*`, `/api/v1/openapi.json` | Site comercial, n8n, gateway |

## Tecnologia

Next.js 16 (App Router) · React 19 · TypeScript strict · Tailwind CSS 4 · componentes no estilo shadcn/ui sobre Radix · Lucide · Recharts · React Hook Form + Zod · **Supabase** (PostgreSQL, Auth, Realtime, Storage, pg_cron) · Cloudflare Workers via OpenNext.

**Decisão central:** todas as regras críticas (distribuição, estoque, intervalo de 20 min, aceite, financeiro, permissões) rodam **dentro do PostgreSQL**, em funções transacionais com travas de linha e RLS. O navegador nunca decide loja, preço ou prioridade. Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Rodar localmente

```bash
cd parceiros
npm install
cp .env.example .env.local      # preencha URL e chave pública do Supabase
npm run dev                     # http://localhost:3200
```

Banco: aplique `supabase/migrations/*.sql` em ordem (Supabase CLI `supabase db push` ou SQL Editor). Dados fictícios (só desenvolvimento): veja `supabase/seed.sql`.

Primeiro Super Admin (no SQL Editor, depois que a pessoa criar a conta):
```sql
select app.grant_platform_role('email@empresa.com', 'SUPER_ADMIN');
```

## Testes

```bash
npm run test:db     # recria banco local e roda os testes do banco (motor, estoque, financeiro, segurança)
npm run test        # banco + unitários
npm run build && npm run test:e2e   # navegador (Playwright)
npm run lint && npm run typecheck
npm run test:live   # ambiente publicado (ver docs/DEPLOY.md → Monitoramento)
```
Resultado atual: [docs/RELATORIO-DE-TESTES.md](docs/RELATORIO-DE-TESTES.md).

## Documentação
- [Arquitetura](docs/ARQUITETURA.md) · [Regras de negócio](docs/REGRAS-DE-NEGOCIO.md) · [Segurança e LGPD](docs/SEGURANCA.md)
- [Deploy](docs/DEPLOY.md) · [API](docs/API.md) · [Pendências e integrações](docs/PENDENCIAS.md)
