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
