import { json } from "@/lib/api";
import { supabaseAnon } from "@/lib/supabase/server";

/** Processador do motor (expira ofertas, retoma pedidos parados). Chamado pelo Cron do Cloudflare. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
  const key = process.env.SYSTEM_API_KEY;
  if (!key) return json({ error: "not_configured" }, 503);
  const { data, error } = await supabaseAnon().rpc("api_v1", { p_key: key, p_action: "system.tick", p_payload: {} });
  if (error) return json({ error: error.message }, 500);
  return json(data);
}
