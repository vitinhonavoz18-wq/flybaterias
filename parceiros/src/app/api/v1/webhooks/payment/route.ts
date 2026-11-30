import { createHmac, timingSafeEqual } from "node:crypto";
import { api } from "@/lib/validation";
import { json } from "@/lib/api";
import { supabaseAnon } from "@/lib/supabase/server";

/**
 * POST /api/v1/webhooks/payment — eventos do gateway de pagamento.
 * Assinatura HMAC-SHA256 do corpo no cabeçalho X-Signature (hex), com PAYMENT_WEBHOOK_SECRET.
 * Eventos repetidos NÃO duplicam o recebimento (idempotente por provider + external_id).
 * Adapter genérico: ao contratar o gateway, mapeie o payload dele para este formato.
 */
export async function POST(req: Request) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  const key = process.env.PAYMENT_WEBHOOK_API_KEY;
  if (!secret || !key) return json({ error: "not_configured", message: "Gateway de pagamento ainda não configurado." }, 503);
  const raw = await req.text();
  if (raw.length > 32_000) return json({ error: "payload_too_large" }, 413);
  const sig = req.headers.get("x-signature") ?? "";
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return json({ error: "invalid_signature" }, 401);
  let body: unknown; try { body = JSON.parse(raw); } catch { return json({ error: "invalid_json" }, 400); }
  const p = api.payment.safeParse(body);
  if (!p.success) return json({ error: "invalid_request" }, 400);
  const { data, error } = await supabaseAnon().rpc("api_v1", { p_key: key, p_action: "payments.webhook", p_payload: p.data });
  if (error) return json({ error: "unprocessable", message: error.message.slice(0, 200) }, 422);
  return json(data);
}
