/**
 * Utilitários de teste do banco: executa comandos "como" um usuário específico,
 * exatamente como o Supabase faz (papel authenticated + id do usuário no JWT),
 * e com relógio controlado (sem esperar 20 minutos de verdade).
 */
import pg from "pg";

export const db = new pg.Pool({
  host: process.env.PGHOST ?? "localhost",
  user: process.env.PGUSER ?? "postgres",
  password: process.env.PGPASSWORD ?? "postgres",
  database: process.env.PGDATABASE ?? "flyb_test",
  max: 8,
});

let clock = new Date("2026-12-01T17:00:00Z"); // terça-feira, 14h em Salvador
export const setClock = (iso: string | Date) => { clock = new Date(iso); };
export const advance = (minutes: number, seconds = 0) => { clock = new Date(clock.getTime() + minutes * 60_000 + seconds * 1000); };
export const now = () => clock;

/** Executa em transação como o usuário informado (null = superusuário/sistema). */
export async function as<T = any>(userId: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  const c = await db.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.fake_now', $1, true)", [clock.toISOString()]);
    if (userId) {
      await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
      await c.query("set local role authenticated");
    }
    const r = await c.query(sql, params);
    await c.query("commit");
    return r.rows as T[];
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
export const one = async <T = any>(userId: string | null, sql: string, params: unknown[] = []) => (await as<T>(userId, sql, params))[0];
export const sys = <T = any>(sql: string, params: unknown[] = []) => as<T>(null, sql, params);

export async function anon<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = await db.connect();
  try {
    await c.query("begin");
    await c.query("set local role anon");
    const r = await c.query(sql, params);
    await c.query("commit");
    return r.rows as T[];
  } catch (e) { await c.query("rollback").catch(() => {}); throw e; } finally { c.release(); }
}

let seq = 0;
export async function createUser(name: string): Promise<string> {
  seq++;
  const email = `${name.toLowerCase().replace(/\W+/g, ".")}.${Date.now()}.${seq}@teste.flyb`;
  const r = await sys(`insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), $2) returning id`,
    [email, JSON.stringify({ full_name: name })]);
  return r[0].id;
}
export async function emailOf(id: string) { return (await sys(`select email from public.profiles where id = $1`, [id]))[0].email as string; }

export async function makeStaff(role: string, name = role) {
  const id = await createUser(name);
  await sys(`insert into public.platform_staff (user_id, role) values ($1, $2)`, [id, role]);
  return id;
}

export interface StoreFx { id: string; owner: string; productId?: string }

/** Cria loja aprovada, online, 24h, cobrindo Salvador, com o produto informado. */
export async function makeStore(opts: { name: string; payout: number; stock: number; battery: string; lat?: number; lng?: number;
  area?: "city" | "none" | { kind: string; [k: string]: unknown }; online?: boolean; approved?: boolean; travelFee?: number; open24h?: boolean; capacity?: number }) {
  const owner = await createUser(`Dono ${opts.name}`);
  const cnpj = String(10_000_000_000_000 + Math.floor(Math.random() * 89_999_999_999_999)).slice(0, 14);
  const id = (await one(owner, `select public.create_store($1::jsonb) id`, [JSON.stringify({
    trade_name: opts.name, legal_name: `${opts.name} LTDA`, cnpj, phone: "71999990000", cep: "40000000", street: "Rua Teste", number: "1",
    neighborhood: "Centro", city: "Salvador", state: "BA", lat: opts.lat ?? -12.97, lng: opts.lng ?? -38.5 })])).id as string;
  await sys(`update public.stores set open_24h = $2, max_concurrent_orders = $3 where id = $1`, [id, opts.open24h ?? true, opts.capacity ?? 5]);
  const area = opts.area ?? "city";
  if (area === "city") await sys(`insert into public.store_service_areas (store_id, kind, city, travel_fee_cents) values ($1, 'city', 'Salvador', $2)`, [id, opts.travelFee ?? 0]);
  else if (area !== "none") {
    await sys(`insert into public.store_service_areas (store_id, kind, city, neighborhood, radius_km, cep_start, cep_end, travel_fee_cents)
      values ($1, $2, $3, $4, $5, $6, $7, $8)`, [id, area.kind, area.city ?? null, area.neighborhood ?? null, area.radius_km ?? null, area.cep_start ?? null, area.cep_end ?? null, opts.travelFee ?? 0]);
  }
  if (opts.approved ?? true) await sys(`update public.stores set status = 'approved' where id = $1`, [id]);
  if (opts.online ?? true) await sys(`update public.stores set is_online = true where id = $1`, [id]);
  const productId = (await one(owner, `insert into public.store_products (store_id, battery_id, payout_cents, stock_qty) values ($1, $2, $3, $4) returning id`,
    [id, opts.battery, opts.payout, opts.stock])).id as string;
  return { id, owner, productId };
}

export async function catalogFixture() {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  const brand = (await sys(`insert into public.brands (name, slug) values ($1, $1) returning id`, [`Marca ${suffix}`]))[0].id;
  const cat = (await sys(`insert into public.battery_categories (slug, name) values ($1, 'Automotivas') returning id`, [`auto-${suffix}`]))[0].id;
  const battery = (await sys(`insert into public.batteries (brand_id, category_id, model, sku, ampere_hours) values ($1, $2, 'Teste 60Ah', $3, 60) returning id`,
    [brand, cat, `SKU-${suffix}`]))[0].id;
  return { brand, cat, battery, sku: `SKU-${suffix}` };
}

export async function resetEngineState() {
  await sys(`update public.platform_settings set allow_fake_clock = true, cooldown_minutes = 20, offer_timeout_seconds = 60, allow_cooldown_bypass = true,
    default_min_margin_cents = 3000, default_margin_fixed_cents = 8000, default_margin_percent_bps = 0, payment_fee_bps = 0, tax_bps = 0, enable_simulator = true`);
  // isola cada cenário: desliga lojas de cenários anteriores
  await sys(`update public.stores set is_online = false, cooldown_until = null`);
  await sys(`update public.order_offers set status = 'cancelled' where status = 'pending'`);
}

export function orderPayload(battery: string, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ customer_name: "Cliente Teste", customer_phone: "71988887777", city: "Salvador", neighborhood: "Pituba",
    cep: "41810000", lat: -12.99, lng: -38.46, battery_id: battery, sale_price_cents: 36000, vehicle_make: "Fiat", vehicle_model: "Argo",
    vehicle_year: 2021, ...extra });
}

export async function expectError(p: Promise<unknown>, re: RegExp) {
  try { await p; } catch (e) { if (!re.test((e as Error).message)) throw new Error(`Erro inesperado: ${(e as Error).message}`); return; }
  throw new Error(`Esperava erro ${re}`);
}
