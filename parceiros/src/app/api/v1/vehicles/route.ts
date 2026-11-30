import { call, options } from "@/lib/api";
export const OPTIONS = options;
/** GET /api/v1/vehicles?make=&model=&year= */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const p: Record<string, unknown> = {};
  for (const k of ["make", "model"]) { const v = u.searchParams.get(k); if (v) p[k] = v.slice(0, 60); }
  const y = Number(u.searchParams.get("year")); if (y > 1950 && y < 2100) p.year = y;
  return call(req, "vehicles.list", p);
}
