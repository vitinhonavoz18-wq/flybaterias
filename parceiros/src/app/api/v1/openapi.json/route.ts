import { NextResponse } from "next/server";
import { env } from "@/lib/env";

const err = { $ref: "#/components/responses/Error" };
const spec = {
  openapi: "3.1.0",
  info: {
    title: "FlyBaterias Parceiros — API pública v1",
    version: "1.0.0",
    description: "API para o site comercial e integrações (n8n, gateway). NUNCA revela identidade de fornecedores, preços de repasse, estoque individual ou margens. Autenticação: `Authorization: Bearer <chave>` (Admin → Integrações). Limite de requisições por chave. Operações de criação aceitam `Idempotency-Key`.",
  },
  servers: [{ url: env.appUrl }],
  security: [{ bearer: [] }],
  components: {
    securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
    responses: { Error: { description: "Erro", content: { "application/json": { schema: { type: "object", properties: { error: { type: "string", enum: ["unauthorized", "forbidden", "rate_limited", "invalid_request", "not_found", "unprocessable", "idempotency_key_required"] }, message: { type: "string" } } } } } } },
    parameters: { IdempotencyKey: { name: "Idempotency-Key", in: "header", schema: { type: "string", maxLength: 120 }, description: "Repetir a mesma chave devolve a mesma resposta sem duplicar." } },
    schemas: {
      Availability: { type: "object", required: ["battery_id"], properties: { battery_id: { type: "string", format: "uuid" }, quantity: { type: "integer" }, city: { type: "string" }, neighborhood: { type: "string" }, cep: { type: "string" }, lat: { type: "number" }, lng: { type: "number" } } },
      Lead: { type: "object", required: ["name"], properties: { name: { type: "string" }, phone: { type: "string" }, vehicle: { type: "string" }, neighborhood: { type: "string" }, notes: { type: "string" }, source: { type: "string" }, utm_source: { type: "string" }, utm_medium: { type: "string" }, utm_campaign: { type: "string" }, gclid: { type: "string" } } },
      Order: { type: "object", required: ["battery_id", "sale_price_cents", "customer_name", "customer_phone", "neighborhood", "city"], properties: { battery_id: { type: "string", format: "uuid" }, sale_price_cents: { type: "integer", description: "Preço confirmado com o consumidor (centavos). Normalmente vindo de um orçamento." }, quote_id: { type: "string", format: "uuid" }, customer_name: { type: "string" }, customer_phone: { type: "string" }, street: { type: "string" }, address_number: { type: "string" }, neighborhood: { type: "string" }, city: { type: "string" }, cep: { type: "string" }, vehicle_make: { type: "string" }, vehicle_model: { type: "string" }, vehicle_year: { type: "integer" }, payment_method: { type: "string" } } },
    },
  },
  paths: {
    "/api/v1/vehicles": { get: { summary: "Consultar veículos", parameters: [{ name: "make", in: "query", schema: { type: "string" } }, { name: "model", in: "query", schema: { type: "string" } }, { name: "year", in: "query", schema: { type: "integer" } }], responses: { 200: { description: "Lista de veículos" }, 401: err, 429: err } } },
    "/api/v1/batteries": { get: { summary: "Consultar baterias / aplicações (somente fichas revisadas)", parameters: [{ name: "vehicle_id", in: "query", schema: { type: "string" } }, { name: "technology", in: "query", schema: { type: "string" } }], responses: { 200: { description: "Lista" }, 401: err } } },
    "/api/v1/availability/check": { post: { summary: "Cobertura regional e disponibilidade agregada", requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/Availability" } } } }, responses: { 200: { description: "{ available, price_cents, estimated_minutes, message }" }, 400: err, 401: err } } },
    "/api/v1/leads": { post: { summary: "Cadastrar lead (não cria pedido)", parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }], requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/Lead" } } } }, responses: { 201: { description: "{ lead_id }" }, 400: err } } },
    "/api/v1/quotes": { post: { summary: "Gerar orçamento", parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }], responses: { 201: { description: "{ available, quote_id, price_cents, valid_until }" } } } },
    "/api/v1/orders": { post: { summary: "Confirmar pedido e acionar o motor de distribuição", parameters: [{ $ref: "#/components/parameters/IdempotencyKey" }], requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/Order" } } } }, responses: { 201: { description: "{ order_id, number, status }" }, 400: err, 403: err } } },
    "/api/v1/orders/{id}": { get: { summary: "Consultar andamento", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: { description: "{ order_id, number, status, eta_at }" }, 404: err } } },
    "/api/v1/webhooks/payment": { post: { summary: "Eventos de pagamento (HMAC no cabeçalho X-Signature)", security: [], responses: { 200: { description: "{ payment_id, status }" }, 401: err, 503: err } } },
  },
};
export function GET() { return NextResponse.json(spec, { headers: { "Cache-Control": "public, max-age=300" } }); }
