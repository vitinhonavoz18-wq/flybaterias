import { api } from "@/lib/validation";
import { call, options, parse } from "@/lib/api";
export const OPTIONS = options;
/** POST /api/v1/availability/check — disponibilidade AGREGADA (nunca revela lojas, repasses ou estoque) */
export async function POST(req: Request) {
  const p = await parse(req, api.availability);
  return p.ok ? call(req, "availability.check", p.data) : p.res;
}
