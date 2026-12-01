import { NextResponse } from "next/server";
import type { z } from "zod";
import { supabaseAnon } from "@/lib/supabase/server";

/**
 * Camada HTTP da API pública v1. Toda regra (chave, escopo, limite de requisições,
 * idempotência e o que pode ser revelado) é aplicada no BANCO pela função api_v1.
 */
const CORS = {
  "Access-Control-Allow-Origin": process.env.API_CORS_ORIGIN ?? "https://flybaterias.conectfly.com.br",
  "Access-Control-Allow-Headers": "authorization, content-type, idempotency-key, x-api-key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store",
};
export const options = () => new NextResponse(null, { status: 204, headers: CORS });

export function apiKey(req: Request) {
  const h = req.headers.get("authorization");
  if (h?.toLowerCase().startsWith("bearer ")) return h.slice(7).trim();
  return req.headers.get("x-api-key")?.trim() ?? "";
}

export function json(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: CORS }); }

function mapError(message: string) {
  if (/unauthorized/.test(message)) return json({ error: "unauthorized", message: "Chave de API inválida ou ausente." }, 401);
  if (/forbidden_scope/.test(message)) return json({ error: "forbidden", message: "A chave não tem permissão para esta operação." }, 403);
  if (/rate_limited/.test(message)) return json({ error: "rate_limited", message: "Limite de requisições excedido. Tente em 1 minuto." }, 429);
  if (/not_found/.test(message)) return json({ error: "not_found" }, 404);
  if (/idempotency_key_required/.test(message)) return json({ error: "idempotency_key_required", message: "Envie o cabeçalho Idempotency-Key." }, 400);
  if (/invalid_payload|unknown_action/.test(message)) return json({ error: "invalid_request", message }, 400);
  return json({ error: "unprocessable", message: message.replace(/^.*ERROR:\s*/, "").slice(0, 300) }, 422);
}

export async function call(req: Request, action: string, payload: Record<string, unknown> = {}) {
  const key = apiKey(req);
  if (!key) return json({ error: "unauthorized", message: "Envie Authorization: Bearer <chave>." }, 401);
  const idem = req.headers.get("idempotency-key");
  const { data, error } = await supabaseAnon().rpc("api_v1", { p_key: key, p_action: action, p_payload: idem ? { ...payload, idempotency_key: idem } : payload });
  if (error) return mapError(error.message);
  return json(data, action.endsWith(".create") ? 201 : 200);
}

export async function parse<T extends z.ZodTypeAny>(req: Request, schema: T): Promise<{ ok: true; data: z.infer<T> } | { ok: false; res: NextResponse }> {
  // Autenticação antes de qualquer validação: sem chave, nada sobre o formato esperado é revelado.
  if (!apiKey(req)) return { ok: false, res: json({ error: "unauthorized", message: "Envie Authorization: Bearer <chave>." }, 401) };
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 32_000) return { ok: false, res: json({ error: "payload_too_large" }, 413) };
  let body: unknown;
  try { body = await req.json(); } catch { return { ok: false, res: json({ error: "invalid_json" }, 400) }; }
  const r = schema.safeParse(body);
  if (!r.success) return { ok: false, res: json({ error: "invalid_request", issues: r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400) };
  return { ok: true, data: r.data };
}
