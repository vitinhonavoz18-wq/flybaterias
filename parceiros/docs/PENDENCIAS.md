# Integrações e pendências (transparência)

| Item | Situação |
|---|---|
| Projeto Supabase de produção/homologação | **Não criado** (aguarda autorização). Migrations prontas e testadas em PostgreSQL 16. |
| Deploy Cloudflare | Configuração pronta (OpenNext + wrangler + cron); não publicado. |
| WhatsApp (notificações automáticas) | Mensagens prontas com link `wa.me`; outbox `background_jobs` gera eventos `webhook.order_*`. Falta conector (n8n/WhatsApp Business API). |
| n8n | Consumir `background_jobs`/API v1; não é responsável por consistência. |
| Gateway de pagamento | Webhook genérico com HMAC e idempotência pronto; falta escolher gateway e mapear payload. |
| Google Ads (conversões offline) | Pedidos guardam gclid/UTM; exportação para o Google Ads pendente. |
| Notificações push com app fechado | Notificações do navegador com aba aberta + PWA instalável. Web Push (VAPID) pendente. |
| Mapa interativo | Cobertura em tabela; áreas por polígono já suportadas no banco, sem editor visual de mapa. |
| Geocodificação de endereços | Lat/lng por geolocalização do aparelho ou manual; CEP via ViaCEP. Serviço de geocodificação pendente. |
| Base de aplicações veiculares | Estrutura pronta com fonte/verificação; **dados reais precisam ser carregados** de fonte confiável. |
| Itens múltiplos por pedido | v1 = 1 modelo de bateria × quantidade. |
| Emissão fiscal | Depende do modelo validado pela contabilidade. |
| Testes E2E logados (Kanban em tempo real entre dispositivos) | Exigem projeto Supabase; lógica coberta pelos testes de banco. |

## Limpeza dos dados de demonstração (no lançamento)

Os dados demo continuam no ambiente porque os testes automáticos no endereço publicado (`test:live`, `journey.mjs`, `audit-live.mjs`) dependem deles. Quando a primeira loja real for aprovada, executar **nesta ordem**:

1. **Backup**: Supabase → Database → Backups (o plano gratuito mantém backup diário) **e** cópia em esquema separado:
   `create schema archive_demo;` + `create table archive_demo.<tabela> as select * from public.<tabela> where <filtro demo>;` para stores, store_products, orders, order_offers, financial_transactions, payouts, payout_items, customers, leads.
2. **Desligar o simulador**: `update public.platform_settings set enable_simulator = false;` e publicar com `NEXT_PUBLIC_APP_ENV=production`.
3. **Desativar** (não apagar) as lojas demo: `update public.stores set is_online = false, status = 'suspended' where is_demo or trade_name like '[DEMO]%';`
4. **Bloquear as contas demo**: `update auth.users set banned_until = 'infinity' where email like '%@demo.flybaterias.test';` (a conta do proprietário não é afetada).
5. O **ledger financeiro é imutável** por desenho: lançamentos demo não são apagados; ficam identificados pelos pedidos `[DEMO]` e são excluídos dos relatórios por filtro de loja demo.
6. Apagar registros só se houver necessidade real, depois do backup, e apenas os comprovadamente demo (`is_demo`, `[DEMO]`, `@demo.flybaterias.test`). Em caso de dúvida, preservar.

Contas de teste criadas na auditoria final: `nova.loja{,2,3,4,5}@demo.flybaterias.test` e `funcionario.nova{,2,3,4,5}@demo.flybaterias.test` (lojas `[DEMO] Loja Nova Rio Vermelho …`, já offline).
