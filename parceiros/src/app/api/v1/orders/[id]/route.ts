import { call, json, options } from "@/lib/api";
export const OPTIONS = options;
/** GET /api/v1/orders/:id — andamento público do pedido (sem dados de loja) */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "not_found" }, 404);
  return call(req, "orders.get", { order_id: id });
}
