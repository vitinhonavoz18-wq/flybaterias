/**
 * Auditoria no ambiente publicado:
 *  A) 30 ciclos de autenticação (Super Admin desktop, lojista desktop, lojista celular):
 *     login → área protegida → recarregar → nova aba → sair → área protegida exige login.
 *     + sessão adulterada/expirada é recusada.
 *  B) Responsividade: 6 larguras × tema claro/escuro, sem rolagem lateral.
 *  C) API v1 simulando o site comercial: chave temporária (criada e revogada no teste, nunca impressa),
 *     catálogo, disponibilidade, lead, orçamento, pedido com idempotência, consulta e erros.
 * Uso: E2E_BASE=... DEMO_PASSWORD=... NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... node tests/e2e/audit-live.mjs
 */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const { createClient } = require("@supabase/supabase-js");

const BASE = process.env.E2E_BASE, PW = process.env.DEMO_PASSWORD, SHOTS = process.env.E2E_SHOTS;
const SB = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY];
const ADMIN = "super@demo.flybaterias.test", STORE = "lojista1@demo.flybaterias.test";
const results = [];
const test = async (name, fn) => { const t = Date.now(); try { const extra = await fn(); results.push(["✔", name, extra ?? `${Date.now() - t} ms`]); } catch (e) { results.push(["✘", name, e.message.split("\n")[0]]); } };
const assert = (c, m) => { if (!c) throw new Error(m); };
async function api(email) { const sb = createClient(...SB, { auth: { persistSession: false } }); const r = await sb.auth.signInWithPassword({ email, password: PW }); if (r.error) throw r.error; return sb; }
async function login(page, email) {
  await page.goto(BASE + "/entrar"); await page.fill("#email", email); await page.fill("#password", PW);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 30000 });
}
async function logout(page) {
  const visible = page.locator('button[aria-label="Sair"]:visible');
  if (!(await visible.count())) await page.getByRole("button", { name: "Abrir menu" }).click();
  await visible.first().click();
  await page.waitForURL(/\/entrar|\/$/, { timeout: 20000 });
}

const browser = await chromium.launch();
const pageErrors = [];

// ---------------- A) 30 ciclos de autenticação ----------------
const profiles = [
  { name: "Super Admin (desktop)", email: ADMIN, home: "/admin", heading: "Dashboard global", ctx: { viewport: { width: 1440, height: 900 } } },
  { name: "Lojista (desktop)", email: STORE, home: "/painel", heading: /Bom dia|Boa tarde|Boa noite/, ctx: { viewport: { width: 1366, height: 900 } } },
  { name: "Lojista (celular)", email: STORE, home: "/painel", heading: /Bom dia|Boa tarde|Boa noite/, ctx: { ...devices["Pixel 7"] } },
];
let cycles = 0, cycleFail = [];
for (const pr of profiles) {
  for (let i = 0; i < 10; i++) {
    const ctx = await browser.newContext(pr.ctx); const p = await ctx.newPage(); p.on("pageerror", (e) => pageErrors.push(e.message));
    try {
      await login(p, pr.email);
      await p.goto(BASE + pr.home); await p.getByText(pr.heading).first().waitFor({ timeout: 20000 });
      await p.reload(); await p.getByText(pr.heading).first().waitFor({ timeout: 20000 });
      assert(new URL(p.url()).pathname.startsWith(pr.home), "perdeu a sessão ao recarregar");
      const tab = await ctx.newPage(); await tab.goto(BASE + pr.home); await tab.getByText(pr.heading).first().waitFor({ timeout: 20000 }); await tab.close();
      await logout(p);
      await p.goto(BASE + pr.home); await p.waitForURL(/\/entrar/, { timeout: 20000 });
      cycles++;
    } catch (e) { cycleFail.push(`${pr.name} #${i + 1}: ${e.message.split("\n")[0]}`); if (SHOTS) await p.screenshot({ path: `${SHOTS}/auth-falha-${cycleFail.length}.png` }).catch(() => {}); }
    await ctx.close();
  }
}
await test("A1. 30 ciclos login → recarregar → nova aba → sair → rota protegida exige login", async () => {
  assert(!cycleFail.length, `${cycleFail.length} falha(s): ${cycleFail.slice(0, 3).join(" | ")}`);
  return `${cycles}/30 ciclos`;
});
await test("A2. Sessão adulterada/expirada não dá acesso", async () => {
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await login(p, STORE);
  const cookies = await ctx.cookies();
  const auth = cookies.filter((c) => c.name.includes("auth-token"));
  assert(auth.length, "cookie de sessão não encontrado");
  await ctx.clearCookies();
  await ctx.addCookies(auth.map((c) => ({ ...c, value: c.value.slice(0, Math.floor(c.value.length / 2)) + "AAAAexpirado" })));
  await p.evaluate(() => localStorage.clear());
  await p.goto(BASE + "/painel/financeiro");
  await p.waitForURL(/\/entrar/, { timeout: 20000 });
  await ctx.close();
});

// ---------------- B) Responsividade + tema escuro ----------------
await test("B. 6 larguras × claro/escuro: landing, login, painel, pedidos, admin sem rolagem lateral", async () => {
  const widths = [360, 390, 768, 1024, 1440, 1920];
  const problems = []; let checks = 0;
  for (const scheme of ["light", "dark"]) {
    const ctxS = await browser.newContext({ colorScheme: scheme, viewport: { width: 1366, height: 900 } }); const ps = await ctxS.newPage(); await login(ps, STORE);
    const ctxA = await browser.newContext({ colorScheme: scheme, viewport: { width: 1366, height: 900 } }); const pa = await ctxA.newPage(); await login(pa, ADMIN);
    for (const w of widths) {
      for (const [p, path] of [[ps, "/"], [ps, "/painel"], [ps, "/painel/pedidos"], [ps, "/painel/financeiro"], [pa, "/admin"], [pa, "/admin/comercial"]]) {
        await p.setViewportSize({ width: w, height: w < 768 ? 800 : 900 });
        await p.goto(BASE + path); await p.waitForLoadState("networkidle").catch(() => {}); await p.waitForTimeout(400);
        const r = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - window.innerWidth, dark: document.documentElement.classList.contains("dark"), bg: getComputedStyle(document.body).backgroundColor }));
        checks++;
        if (r.over > 1) problems.push(`${path}@${w}px ${scheme}: +${r.over}px`);
        if (scheme === "dark" && !r.dark && !/rgb\((\d|[1-4]\d), (\d|[1-4]\d), (\d|[1-6]\d)\)/.test(r.bg)) problems.push(`${path}@${w}px: tema escuro não aplicado (${r.bg})`);
        if (SHOTS && (w === 360 || w === 1440) && ["/painel", "/admin"].includes(path)) await p.screenshot({ path: `${SHOTS}/resp-${path.replace(/\//g, "_")}-${w}-${scheme}.png` });
      }
    }
    await ctxS.close(); await ctxA.close();
  }
  assert(!problems.length, problems.slice(0, 5).join(" | "));
  return `${checks} combinações sem problemas`;
});

// ---------------- C) API v1 (site comercial) ----------------
let key = null, clientId = null; const createdOrders = [];
const admin = await api(ADMIN);
const call = (method, path, body, headers = {}) => fetch(BASE + "/api/v1" + path, {
  method, headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined,
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
try {
  await test("C0. Super Admin cria chave de API com escopos mínimos (valor não exibido)", async () => {
    const { data, error } = await admin.rpc("create_api_client", { p_name: "[DEMO] Teste integração site comercial", p_scopes: ["catalog:read", "availability:check", "leads:write", "quotes:write", "orders:write", "orders:read"], p_rate: 120 });
    if (error) throw error; key = data.api_key; clientId = data.id; assert(/^fbp_/.test(key), "formato da chave");
  });
  const { data: bat } = await admin.from("batteries").select("id").eq("sku", "DEMO-MOU-60").single();
  await test("C1. Catálogo: veículos e baterias (sem preços nem estoque de lojas)", async () => {
    const v = await call("GET", "/vehicles"); assert(v.status === 200, `veículos ${v.status}`);
    const b = await call("GET", "/batteries"); assert(b.status === 200, `baterias ${b.status}`);
    const txt = JSON.stringify(b.body); assert(!/payout|stock_qty|store_id/.test(txt), "vazou dado de loja");
  });
  await test("C2. Disponibilidade por bairro (sem identificar lojas)", async () => {
    const r = await call("POST", "/availability/check", { battery_id: bat.id, city: "Salvador", neighborhood: "Pituba" });
    assert(r.status === 200, `status ${r.status} ${JSON.stringify(r.body)}`);
    assert(!/store_name|trade_name|payout/.test(JSON.stringify(r.body)), "vazou loja/repasse");
    return `disponível=${JSON.stringify(r.body.available ?? r.body.data?.available)}`;
  });
  let leadId, quoteId;
  await test("C3. Lead com UTM/gclid e idempotência (mesma chave = mesmo lead)", async () => {
    const payload = { name: "[DEMO] Cliente API", phone: "71990002233", vehicle: "[DEMO] Onix 2020", neighborhood: "Pituba", source: "google_ads", utm_source: "google", utm_campaign: "teste-integracao", gclid: "TESTE-GCLID", external_ref: "site-teste-1" };
    const idem = `lead-teste-${Date.now()}`;
    const a = await call("POST", "/leads", payload, { "idempotency-key": idem }); assert(a.status === 200 || a.status === 201, `status ${a.status} ${JSON.stringify(a.body)}`);
    const b = await call("POST", "/leads", payload, { "idempotency-key": idem });
    leadId = a.body.lead_id ?? a.body.id ?? a.body.data?.lead_id;
    const idB = b.body.lead_id ?? b.body.id ?? b.body.data?.lead_id;
    assert(leadId && idB === leadId, "repetição gerou outro lead");
    assert(b.body.idempotent_replay === true, "repetição não sinalizada como replay");
  });
  await test("C4. Orçamento", async () => {
    const r = await call("POST", "/quotes", { battery_id: bat.id, lead_id: leadId, city: "Salvador", neighborhood: "Pituba" }, { "idempotency-key": `quote-teste-${Date.now()}` });
    assert(r.status === 200 || r.status === 201, `status ${r.status} ${JSON.stringify(r.body)}`); quoteId = r.body.quote_id ?? r.body.id;
  });
  let orderId;
  await test("C5. Pedido confirmado com Idempotency-Key: repetido 3× em paralelo gera 1 pedido", async () => {
    const idem = `pedido-teste-${Date.now()}`;
    const body = { idempotency_key: idem, battery_id: bat.id, sale_price_cents: 36000, lead_id: leadId, quote_id: quoteId, customer_name: "[DEMO] Cliente API", customer_phone: "71990002233", street: "Av. Paulo VI", address_number: "100", neighborhood: "Pituba", city: "Salvador", state: "BA", payment_method: "pix", service_mode: "entrega_instalacao", utm_source: "google", gclid: "TESTE-GCLID" };
    const rs = await Promise.all([1, 2, 3].map(() => call("POST", "/orders", body, { "idempotency-key": idem })));
    for (const r of rs) assert(r.status === 200 || r.status === 201, `status ${r.status} ${JSON.stringify(r.body)}`);
    const ids = new Set(rs.map((r) => r.body.order_id)); assert(ids.size === 1, `gerou ${ids.size} pedidos`);
    orderId = [...ids][0]; createdOrders.push(orderId);
    const { count } = await admin.from("orders").select("id", { count: "exact", head: true }).eq("id", orderId); assert(count === 1, "pedido não está no banco");
    return `pedido ${rs[0].body.order_number ?? orderId.slice(0, 8)} único`;
  });
  await test("C6. Consulta do pedido pelo site: sem dados da loja nem repasse", async () => {
    const r = await call("GET", `/orders/${orderId}`); assert(r.status === 200, `status ${r.status}`);
    assert(!/store|payout|margin|trade_name/.test(JSON.stringify(r.body)), "vazou dado interno");
  });
  await test("C7. Erros: sem chave 401, chave inválida 401, sem idempotência 400, dados inválidos 400/422, escopo ausente 403", async () => {
    const saved = key;
    key = null; assert((await call("POST", "/leads", { name: "x" })).status === 401, "sem chave");
    key = "fbp_invalida000000000000000000"; assert((await call("POST", "/leads", { name: "Teste" })).status === 401, "chave inválida");
    key = saved;
    const noIdem = await call("POST", "/orders", { battery_id: bat.id, sale_price_cents: 1, customer_name: "Te", customer_phone: "71990002233", neighborhood: "x", city: "y" }); assert(noIdem.status === 400, `sem idempotência ${noIdem.status}`);
    const bad = await call("POST", "/leads", { name: "" }); assert([400, 422].includes(bad.status), `inválido ${bad.status}`);
    const { data: ro } = await admin.rpc("create_api_client", { p_name: "[DEMO] Teste escopo", p_scopes: ["catalog:read"], p_rate: 10 });
    key = ro.api_key; const f = await call("POST", "/leads", { name: "Teste escopo" }); key = saved;
    await admin.rpc("revoke_api_client", { p_id: ro.id });
    assert(f.status === 403, `escopo ${f.status}`);
  });
  await test("C8. Chave revogada deixa de funcionar imediatamente", async () => {
    await admin.rpc("revoke_api_client", { p_id: clientId }); clientId = null;
    const r = await call("GET", "/vehicles"); assert(r.status === 401, `status ${r.status}`);
  });
} finally {
  if (clientId) await admin.rpc("revoke_api_client", { p_id: clientId });
  for (const id of createdOrders) await admin.rpc("cancel_order", { p_order: id, p_reason: "Teste de integração da API (dados de demonstração)" });
}
await test("Sem erros de JavaScript durante os ciclos", async () => { assert(!pageErrors.length, pageErrors.slice(0, 2).join(" | ")); });
await browser.close();
for (const r of results) console.log(r.join(" | "));
const failed = results.filter((r) => r[0] !== "✔").length;
console.log(`\n${results.length - failed}/${results.length} verificações aprovadas`);
process.exit(failed ? 1 : 0);
