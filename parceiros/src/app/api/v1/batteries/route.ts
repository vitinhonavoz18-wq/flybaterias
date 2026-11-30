import { call, options } from "@/lib/api";
export const OPTIONS = options;
/** GET /api/v1/batteries?vehicle_id=&technology= — somente fichas revisadas, sem preços ou estoque */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const p: Record<string, unknown> = {};
  const vid = u.searchParams.get("vehicle_id"); if (vid && /^[0-9a-f-]{36}$/i.test(vid)) p.vehicle_id = vid;
  const t = u.searchParams.get("technology"); if (t && /^[a-z]{2,12}$/.test(t)) p.technology = t;
  return call(req, "batteries.list", p);
}
