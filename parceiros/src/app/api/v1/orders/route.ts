import { api } from "@/lib/validation";
import { call, json, options, parse } from "@/lib/api";
export const OPTIONS = options;
/** POST /api/v1/orders — confirma pedido (exige Idempotency-Key) e aciona o motor */
export async function POST(req: Request) {
  const p = await parse(req, api.order);
  if (!p.ok) return p.res;
  const idem = req.headers.get("idempotency-key") ?? p.data.idempotency_key;
  if (!idem) return json({ error: "idempotency_key_required" }, 400);
  return call(req, "orders.create", { ...p.data, idempotency_key: idem });
}
