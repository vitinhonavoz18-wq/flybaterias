import { api } from "@/lib/validation";
import { call, options, parse } from "@/lib/api";
export const OPTIONS = options;
/** POST /api/v1/leads — cadastra lead (não cria pedido nem reserva estoque) */
export async function POST(req: Request) {
  const p = await parse(req, api.lead);
  return p.ok ? call(req, "leads.create", p.data) : p.res;
}
