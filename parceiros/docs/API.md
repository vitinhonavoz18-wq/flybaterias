# API pública v1

Especificação completa: `GET /api/v1/openapi.json`. Autenticação: `Authorization: Bearer <chave>` (Admin → Configurações → Integrações; a chave aparece uma vez).

| Método | Rota | Escopo | Observações |
|---|---|---|---|
| GET | `/api/v1/vehicles?make=&model=&year=` | catalog:read | |
| GET | `/api/v1/batteries?vehicle_id=&technology=` | catalog:read | Só fichas revisadas e aplicações verificadas |
| POST | `/api/v1/availability/check` | availability:check | Retorna só `available`, `price_cents`, `estimated_minutes` |
| POST | `/api/v1/leads` | leads:write | Não cria pedido |
| POST | `/api/v1/quotes` | quotes:write | Preço FlyBaterias, validade configurável |
| POST | `/api/v1/orders` | orders:write | **Idempotency-Key obrigatório**; aciona o motor |
| GET | `/api/v1/orders/:id` | orders:read | Status público, sem dados de loja |
| POST | `/api/v1/webhooks/payment` | (HMAC) | `X-Signature` = HMAC-SHA256(corpo, PAYMENT_WEBHOOK_SECRET) |

Erros: 400 inválido · 401 chave · 403 escopo · 404 · 413 payload · 422 regra de negócio · 429 limite.

**Fase 1 recomendada:** o site continua mandando o cliente para o WhatsApp; a equipe usa a Central comercial. Depois, o site pode chamar `availability/check` e `leads` e, por fim, `orders`.
