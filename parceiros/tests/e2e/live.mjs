/**
 * Testes no AMBIENTE PUBLICADO (homologação), com contas de demonstração isoladas.
 * Uso: E2E_BASE=https://... DEMO_PASSWORD=... E2E_SHOTS=./shots node tests/e2e/live.mjs
 * Gera somente pedidos marcados como SIMULAÇÃO. Não envia mensagens nem cria cobranças/repasses reais.
 */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const { createClient } = require("@supabase/supabase-js");

const BASE = process.env.E2E_BASE;
const PW = process.env.DEMO_PASSWORD;
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SHOTS = process.env.E2E_SHOTS;
if (!BASE || !PW || !SB_URL || !SB_KEY) { console.error("Defina E2E_BASE, DEMO_PASSWORD, NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY"); process.exit(2); }

const results = [];
const test = async (name, fn) => { try { await fn(); results.push(["✔", name]); } catch (e) { results.push(["✘", name, e.message.split("\n")[0]]); } };
const assert = (c, m) => { if (!c) throw new Error(m); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }); };

async function client(email) {
  const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password: PW });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return sb;
}

async function cleanup() {
  const admin = await client("super@demo.flybaterias.test");
  const { data } = await admin.from("orders").select("id").eq("source", "simulacao").like("customer_name", "%Validação deploy%").not("status", "in", "(finalizado,cancelado)");
  for (const o of data ?? []) await admin.rpc("cancel_order", { p_order: o.id, p_reason: "Limpeza de validação de deploy" });
}
await cleanup();
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => { if (r.status() >= 500 && r.url().startsWith(BASE)) errors.push(`${r.status()} ${r.url()}`); });

  await test("HTTPS, página inicial, CSS, imagens e fonte", async () => {
    const r = await page.goto(BASE + "/");
    assert(r.status() === 200 && BASE.startsWith("https://"), `HTTP ${r.status()}`);
    assert((await page.textContent("h1")).includes("A FlyBaterias traz os clientes"), "título");
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector("section")).backgroundColor);
    assert(bg !== "rgba(0, 0, 0, 0)", "CSS não aplicado");
    const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src));
    assert(!broken.length, `imagens quebradas: ${broken.join(", ")}`);
    await shot(page, "01-landing");
  });

  await test("Rotas privadas exigem login", async () => {
    for (const p of ["/painel", "/admin"]) { await page.goto(BASE + p); await page.waitForURL(/\/entrar/, { timeout: 15000 }); }
  });

  await test("Login com senha errada é recusado", async () => {
    await page.goto(BASE + "/entrar");
    await page.fill("#email", "lojista1@demo.flybaterias.test");
    await page.fill("#password", "senha-errada-123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByText("E-mail ou senha incorretos").waitFor({ timeout: 15000 });
  });

  await test("Login do lojista → dashboard com dados reais", async () => {
    await page.fill("#email", "lojista1@demo.flybaterias.test");
    await page.fill("#password", PW);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/painel$/, { timeout: 20000 });
    await page.getByText("Pedidos recebidos hoje").waitFor({ timeout: 15000 });
    await page.getByText("[DEMO] Baterias Pituba Express").first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(1500);
    await shot(page, "02-painel-dashboard");
  });

  await test("Sessão persiste após recarregar", async () => {
    await page.reload();
    await page.waitForURL(/\/painel$/);
    await page.getByText("Pedidos recebidos hoje").waitFor({ timeout: 15000 });
  });

  await test("Ranking de competitividade: posições anônimas, sem dados de concorrentes na rede", async () => {
    const bodies = [];
    const onResp = async (r) => { if (/rpc\/(store_competitiveness|simulate_price)/.test(r.url())) bodies.push(await r.text().catch(() => "")); };
    page.on("response", onResp);
    await page.goto(BASE + "/painel/ranking");
    await page.getByRole("heading", { name: "Ranking de competitividade" }).waitFor();
    await page.locator('[data-testid="rank-card"]').first().waitFor({ timeout: 20000 });
    await page.getByText("Sua loja").first().waitFor();
    await page.locator('[data-testid="rank-card"]', { has: page.getByText("Sua loja") }).first().getByRole("button", { name: "Editar preço" }).click();
    await page.getByRole("button", { name: "Simular posição" }).click();
    await page.getByText(/Com R\$\s.*: \d+º de \d+/).waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.waitForTimeout(500);
    page.off("response", onResp);
    const all = bodies.join(" ");
    assert(bodies.length >= 2, "respostas do ranking não capturadas");
    for (const other of ["Barra Energia", "Iguatemi Power", "Cabula Car", "trade_name", "cnpj", "owner"]) assert(!all.includes(other), `vazou: ${other}`);
    await shot(page, "03b-ranking");
  });

  await test("Notificações e desempenho da loja", async () => {
    await page.goto(BASE + "/painel/notificacoes");
    await page.getByRole("heading", { name: "Notificações" }).waitFor();
    await page.goto(BASE + "/painel/desempenho");
    await page.locator('[data-testid="sales-summary"]').getByText("Valor líquido da loja").waitFor({ timeout: 15000 });
  });

  await test("Kanban de pedidos carrega", async () => {
    await page.goto(BASE + "/painel/pedidos");
    await page.getByRole("heading", { name: "Pedidos em tempo real", exact: true }).waitFor();
    for (const c of ["Preparando", "Saiu para instalação", "Entrega finalizada"]) await page.getByRole("heading", { name: c, exact: true }).waitFor();
    await page.waitForTimeout(2000);
    await shot(page, "03-kanban");
  });

  await test("Catálogo, preços e estoque carregam", async () => {
    await page.goto(BASE + "/painel/catalogo");
    await page.getByText("DEMO-", { exact: false }).first().waitFor({ timeout: 15000 });
    await shot(page, "04-catalogo");
    await page.goto(BASE + "/painel/catalogo/adicionar");
    await page.getByText("Adicionar ao meu catálogo").first().waitFor({ timeout: 15000 }).catch(() => page.getByText("Já está no seu catálogo").first().waitFor());
  });

  await test("Disponibilidade, financeiro e notificações", async () => {
    await page.goto(BASE + "/painel/disponibilidade"); await page.getByText("Capacidade e horários").waitFor();
    await page.goto(BASE + "/painel/financeiro"); await page.getByText("Valores pagos").waitFor();
    await page.waitForTimeout(1500); await shot(page, "05-financeiro");
    await page.getByRole("button", { name: /Notificações/ }).click(); await page.getByText("não lida(s)").waitFor();
    await page.keyboard.press("Escape");
  });

  await test("Lojista NÃO acessa o admin", async () => {
    await page.goto(BASE + "/admin");
    await page.waitForURL(/\/painel/, { timeout: 15000 });
  });

  await test("Logout", async () => {
    await page.goto(BASE + "/painel");
    await page.getByRole("button", { name: "Sair" }).first().click();
    await page.waitForURL(/\/entrar/, { timeout: 15000 });
    await page.goto(BASE + "/painel"); await page.waitForURL(/\/entrar/, { timeout: 15000 });
  });

  await test("Login do Super Admin → painel administrativo", async () => {
    await page.goto(BASE + "/entrar");
    await page.fill("#email", "super@demo.flybaterias.test");
    await page.fill("#password", PW);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(/\/admin$/, { timeout: 20000 });
    await page.getByText("Dashboard global").first().waitFor();
    await page.waitForTimeout(2000); await shot(page, "06-admin-dashboard");
  });

  await test("Admin: lojas, catálogo, margens, financeiro, monitor, central, configurações", async () => {
    const pages = [["/admin/lojas", "Lojas cadastradas"], ["/admin/catalogo/produtos", "Catálogo universal"], ["/admin/margens", "Gestão de preços e margens"],
      ["/admin/financeiro/dashboard", "Dashboard financeiro"], ["/admin/distribuicao", "Monitor do motor"], ["/admin/comercial", "Central comercial"],
      ["/admin/configuracoes/regras", "Regras de distribuição"], ["/admin/crm", "CRM comercial"]];
    for (const [p, t] of pages) { await page.goto(BASE + p); await page.getByRole("heading", { name: t }).waitFor({ timeout: 15000 }); }
    await page.goto(BASE + "/admin/lojas/ativas"); await page.getByText("[DEMO] Barra Energia Auto").waitFor();
    await shot(page, "07-admin-lojas");
  });

  await test("Cadastro de lojista: formulário e validações", async () => {
    const p2 = await browser.newPage();
    await p2.goto(BASE + "/cadastro");
    await p2.getByRole("button", { name: "Continuar" }).click();
    await p2.getByText("Informe o nome completo").waitFor();
    await p2.close();
  });

  const mobile = await browser.newPage({ ...devices["iPhone 13"] });
  await test("Responsividade mobile do painel (sem rolagem lateral)", async () => {
    await mobile.goto(BASE + "/entrar");
    await mobile.fill("#email", "lojista2@demo.flybaterias.test");
    await mobile.fill("#password", PW);
    await mobile.getByRole("button", { name: "Entrar" }).click();
    await mobile.waitForURL(/\/painel$/, { timeout: 20000 });
    await mobile.getByText("Pedidos recebidos hoje").waitFor({ timeout: 15000 });
    const over = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(over <= 1, `transborda ${over}px`);
    await mobile.waitForTimeout(1500); await shot(mobile, "08-painel-mobile");
  });

  // ---------------- Motor de distribuição no banco publicado (pedidos de SIMULAÇÃO) ----------------
  await test("Motor: menor preço elegível, aceite, intervalo de 20 min e isolamento", async () => {
    const admin = await client("super@demo.flybaterias.test");
    const { data: bat } = await admin.from("batteries").select("id").eq("sku", "DEMO-MOU-60").single();
    // garante estado limpo: lojas demo fora de intervalo é responsabilidade do servidor; só lemos.
    const { data: before } = await admin.rpc("check_availability", { p_battery: bat.id, p_qty: 1, p_lat: -12.99, p_lng: -38.46, p_cep: null, p_neighborhood: "Pituba", p_city: "Salvador", p_sale_cents: 45000 });
    // Regra: elegíveis primeiro; se TODAS as candidatas estão só em intervalo, vale a exceção configurável.
    const { data: st } = await admin.from("platform_settings").select("allow_cooldown_bypass").single();
    let pickable = before.stores.filter((s) => s.eligible);
    const bypass = !pickable.length && st.allow_cooldown_bypass;
    if (bypass) pickable = before.stores.filter((s) => s.cooldown_only);
    pickable.sort((a, b) => a.total_cost_cents - b.total_cost_cents);
    const { data: sim, error } = await admin.rpc("simulate_order", { p: { battery_id: bat.id, neighborhood: "Pituba", city: "Salvador", lat: -12.99, lng: -38.46, sale_price_cents: 45000, customer_name: "Validação deploy", customer_phone: "71900000000" } });
    if (error) throw error;
    if (!pickable.length) { assert(sim.distribution.result === "manual_queue", "sem candidatas deveria ir à fila manual"); return; }
    assert(sim.distribution.result === "offered", `resultado ${JSON.stringify(sim.distribution)}`);
    const { data: offer } = await admin.from("order_offers").select("id, store_id, cooldown_bypass, stores(trade_name, owner_id)").eq("id", sim.distribution.offer_id).single();
    assert(offer.store_id === pickable[0].store_id, `escolheu ${offer.stores.trade_name}, esperado ${pickable[0].store_name}`);
    assert(offer.cooldown_bypass === bypass, "marcação da exceção de intervalo incorreta");
    // descobre qual lojista demo é o dono e aceita como ele
    let owner = null;
    for (let i = 1; i <= 5; i++) {
      const c = await client(`lojista${i}@demo.flybaterias.test`);
      const { data: acc } = await c.rpc("my_access");
      if (acc.stores.some((s) => s.store_id === offer.store_id)) { owner = c; break; }
      // isolamento: outro lojista não vê o pedido nem a oferta
      const { data: o } = await c.from("orders").select("id").eq("id", sim.order_id);
      assert(!o.length, "outra loja enxergou o pedido");
    }
    assert(owner, "dono não encontrado");
    const { data: acc, error: e2 } = await owner.rpc("accept_offer", { p_offer: offer.id });
    if (e2) throw e2;
    assert(acc.result === "accepted", "aceite");
    const again = await owner.rpc("accept_offer", { p_offer: offer.id });
    assert(again.data?.result === "already_accepted", "aceite duplo não idempotente");
    const { data: panel } = await owner.rpc("store_status_panel", { p_store: offer.store_id });
    const mins = (new Date(panel.cooldown_until) - new Date(panel.server_now)) / 60000;
    assert(mins > 19 && mins <= 20.1, `intervalo ${mins} min`);
    // segundo pedido vai para OUTRA loja (a primeira está em intervalo)
    const { data: sim2 } = await admin.rpc("simulate_order", { p: { battery_id: bat.id, neighborhood: "Pituba", city: "Salvador", lat: -12.99, lng: -38.46, sale_price_cents: 45000, customer_name: "Validação deploy 2", customer_phone: "71900000000" } });
    if (sim2.distribution.result === "offered") {
      const { data: o2 } = await admin.from("order_offers").select("store_id, cooldown_bypass").eq("id", sim2.distribution.offer_id).single();
      assert(o2.store_id !== offer.store_id || o2.cooldown_bypass, "loja em intervalo recebeu pedido sem exceção");
    }
    // limpeza: cancela os pedidos de validação (devolve estoque)
    await admin.rpc("cancel_order", { p_order: sim.order_id, p_reason: "Validação de deploy (simulação)" });
    await admin.rpc("cancel_order", { p_order: sim2.order_id, p_reason: "Validação de deploy (simulação)" });
  });

  await test("Motor: monitor registra motivos de desclassificação", async () => {
    const admin = await client("super@demo.flybaterias.test");
    const { data } = await admin.from("order_distribution_evaluations").select("reasons, selected").order("id", { ascending: false }).limit(20);
    assert(data.length > 0 && data.some((r) => r.selected), "sem avaliações");
  });

  await test("API pública sem chave = 401; anônimo não lê tabelas", async () => {
    const r = await fetch(BASE + "/api/v1/vehicles"); assert(r.status === 401, `HTTP ${r.status}`);
    const anon = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
    const { data, error } = await anon.from("stores").select("id").limit(1);
    assert(error || !data?.length, "anônimo leu lojas");
  });

  await test("Sem erros 500 nem erros de JavaScript nas páginas", async () => {
    assert(!errors.length, errors.slice(0, 3).join(" | "));
  });
} finally {
  await browser.close();
  await cleanup().catch(() => {});
}
for (const r of results) console.log(r.join(" "));
const failed = results.filter((r) => r[0] === "✘").length;
console.log(`\n${results.length - failed}/${results.length} testes no ambiente publicado aprovados`);
process.exit(failed ? 1 : 0);
