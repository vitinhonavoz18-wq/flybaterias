import { api } from "@/lib/validation";
import { call, options, parse } from "@/lib/api";
export const OPTIONS = options;
/** POST /api/v1/quotes — gera orçamento com o preço FlyBaterias */
export async function POST(req: Request) {
  const p = await parse(req, api.quote);
  return p.ok ? call(req, "quotes.create", p.data) : p.res;
}
