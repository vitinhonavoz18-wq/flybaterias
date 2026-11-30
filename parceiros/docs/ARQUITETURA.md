# Arquitetura

```
Navegador (Next.js / React) ──supabase-js (chave pública + sessão)──► Supabase
   │                                                     ├─ PostgreSQL: tabelas + RLS + funções (motor)
   │                                                     ├─ Auth (e-mail/senha, verificação, recuperação)
   │                                                     ├─ Realtime (orders, order_offers, notifications, stores)
   │                                                     ├─ Storage privado (documentos, fotos, comprovantes)
   │                                                     └─ pg_cron: app.tick() a cada 5 s
Site comercial / n8n / gateway ──► /api/v1/* (Next route handlers) ──► public.api_v1(chave, ação, payload)
Cloudflare Cron (1/min) ──► /api/cron/tick ──► api_v1('system.tick')   (reforço ao pg_cron)
```

- **Multi-tenant:** cada loja é um tenant (`stores`). Pertença via `store_members(role)`. Equipe interna em `platform_staff(role)`. Permissões **só** dessas tabelas (nunca de `user_metadata`).
- **Schema `app`:** funções internas (motor, financeiro, auditoria). Sem permissão de execução para usuários. A interface chama wrappers em `public` que validam papel e loja.
- **Sem chave administrativa no app:** o Next.js usa apenas a chave pública. Equipe é convidada por token (`store_invitations`), não pela API de admin.
- **Dinheiro:** inteiros em centavos. **Tempo:** UTC no banco, `America/Bahia` na interface e nas regras de horário. `app.now()` permite relógio simulado SOMENTE quando `allow_fake_clock = true` (testes).
- **Tempo real resiliente:** pedidos e ofertas ficam persistidos; o painel usa Realtime **e** verificação periódica (8 s), e sincroniza ao reconectar/voltar à aba.
- **Fila persistente:** estado do motor vive nas tabelas; `app.tick()` expira ofertas vencidas (`FOR UPDATE SKIP LOCKED`), retoma pedidos parados (recuperação após falhas) e encerra intervalos. `background_jobs` é a outbox para integrações (webhooks n8n/WhatsApp), com deduplicação.
- **Escala:** índices nos caminhos do motor (`store_products(battery_id)`, ofertas pendentes, pedidos por loja/status); avaliação considera só lojas que vendem o produto.

## Banco (principais tabelas)
profiles, platform_staff, platform_settings, stores, store_members, store_documents, store_operating_hours, store_service_areas, store_bank_accounts, delivery_drivers, store_invitations, brands, battery_categories, batteries, vehicles, vehicle_battery_applications, store_products, product_price_history, inventory_movements, inventory_reservations, customers, customer_addresses, leads, quotes, pricing_rules, orders, order_financials (snapshot imutável), order_status_history, order_offers (tentativas), order_distribution_evaluations (monitor), order_photos, incidents, incident_events, financial_transactions (ledger imutável), payments, payouts, payout_items, expenses, notifications, audit_logs, background_jobs, api_clients, api_rate_limits, api_idempotency.

Disponibilidade da loja (online/intervalo) fica em colunas de `stores` (`is_online`, `cooldown_until`), e itens do pedido em `orders` (1 bateria × quantidade) — simplificação consciente para a v1.
