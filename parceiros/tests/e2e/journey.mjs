/**
 * Jornada completa de uma loja nova, 100% pela interface publicada, com 3 sessões simultâneas
 * (nova lojista, funcionário da loja e Super Admin). Mede a propagação em tempo real.
 * Uso: E2E_BASE=... DEMO_PASSWORD=... NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... E2E_SHOTS=dir node tests/e2e/journey.mjs
 * Contas de teste: nova.loja@demo.flybaterias.test e funcionario.nova@demo.flybaterias.test (criadas confirmadas).
 */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const { createClient } = require("@supabase/supabase-js");

const BASE = process.env.E2E_BASE, PW = process.env.DEMO_PASSWORD, SHOTS = process.env.E2E_SHOTS;
const SB = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY];
const OWNER = process.env.JOURNEY_OWNER ?? "nova.loja@demo.flybaterias.test", EMPLOYEE = process.env.JOURNEY_EMPLOYEE ?? "funcionario.nova@demo.flybaterias.test", ADMIN = "super@demo.flybaterias.test";
const results = []; const metrics = {};
let stop = false;
// Retomada (diagnóstico): JOURNEY_FROM="25d" JOURNEY_ORDER=<número> continua a partir de uma etapa com um pedido existente.
let resumeFrom = process.env.JOURNEY_FROM;
const step = async (name, fn) => {
  if (resumeFrom && !name.startsWith(resumeFrom)) { results.push(["↷", name, "retomada: etapa anterior já validada"]); return; }
  if (resumeFrom) { resumeFrom = null; await resume(); }
  if (stop) { results.push(["⏭", name, "bloqueado por etapa anterior"]); return; }
  const t = Date.now();
  try { await fn(); results.push(["✔", name, `${Date.now() - t} ms`]); }
  catch (e) {
    results.push(["✘", name, e.message.split("\n")[0]]); stop = true;
    if (SHOTS) for (const [n, p] of [["owner", owner], ["emp", emp], ["admin", admin]]) await p.screenshot({ path: `${SHOTS}/falha-${n}.png` }).catch(() => {});
  }
};
const assert = (c, m) => { if (!c) throw new Error(m); };
const shot = (p, n) => SHOTS ? p.screenshot({ path: `${SHOTS}/j-${n}.png` }) : null;
function cnpj() {
  const n = Array.from({ length: 12 }, (_, i) => (i < 8 ? Math.floor(Math.random() * 10) : [0, 0, 0, 1][i - 8]));
  const dv = (arr) => { const w = arr.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const r = arr.reduce((s, d, i) => s + d * w[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
  n.push(dv(n)); n.push(dv(n)); return n.join("");
}
async function api(email) { const sb = createClient(...SB, { auth: { persistSession: false } }); const r = await sb.auth.signInWithPassword({ email, password: PW }); if (r.error) throw r.error; return sb; }
async function login(page, email) {
  await page.goto(BASE + "/entrar"); await page.fill("#email", email); await page.fill("#password", PW);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 30000 });
}

const browser = await chromium.launch();
const ctxOwner = await browser.newContext({ viewport: { width: 1920, height: 1080 }, geolocation: { latitude: -13.0108, longitude: -38.4893 }, permissions: ["geolocation"] });
const ctxEmp = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const owner = await ctxOwner.newPage(), emp = await ctxEmp.newPage(), admin = await ctxAdmin.newPage();
const pageErrors = [];
for (const p of [owner, emp, admin]) p.on("pageerror", (e) => pageErrors.push(e.message));
let STORE = `[DEMO] Loja Nova Rio Vermelho ${Date.now() % 10000}`;
let storeId, orderId, orderNumber;
async function resume() {
  orderNumber = Number(process.env.JOURNEY_ORDER);
  const sb = await api(ADMIN);
  const { data } = await sb.from("orders").select("id, store_id, stores(trade_name)").eq("number", orderNumber).single();
  orderId = data.id; storeId = data.store_id; STORE = data.stores.trade_name;
  await login(owner, OWNER); await owner.goto(BASE + "/painel/pedidos");
  await login(emp, EMPLOYEE); await emp.goto(BASE + "/painel/pedidos");
  await login(admin, ADMIN); await admin.goto(BASE + `/admin/pedidos?id=${orderId}`);
}

try {
  await step("1-2. Landing → Quero ser parceiro → formulário do responsável", async () => {
    await owner.goto(BASE + "/");
    await owner.getByRole("link", { name: /Quero ser parceiro/ }).first().click();
    await owner.waitForURL(/\/cadastro/);
    await owner.getByText("Nome completo do responsável").waitFor();
  });
  await step("3. Responsável entra (conta confirmada) e cai no cadastro da loja", async () => {
    await login(owner, OWNER);
    await owner.waitForURL(/\/cadastro\/loja/, { timeout: 20000 });
    await owner.getByText("Dados da empresa").waitFor();
  });
  await step("4-5. Dados da empresa, endereço e localização", async () => {
    const f = owner.locator("form");
    await f.locator('input[name="trade_name"]').fill(STORE);
    await f.locator('input[name="legal_name"]').fill(STORE + " LTDA");
    await f.locator('input[name="cnpj"]').fill(cnpj());
    await f.locator('input[name="phone"]').fill("71987654321");
    await f.locator('input[name="cep"]').fill("41950000");
    await f.locator('input[name="street"]').fill("Rua Fonte do Boi");
    await f.locator('input[name="number"]').fill("120");
    await f.locator('input[name="neighborhood"]').fill("Rio Vermelho");
    await f.locator('input[name="city"]').fill("Salvador");
    await f.locator('input[name="state"]').fill("BA");
    await owner.getByRole("button", { name: /Usar minha localização/ }).click();
    await owner.getByText(/-13\.01/).waitFor();
    await owner.getByRole("button", { name: "Salvar e continuar" }).click();
    await owner.getByText("Capacidade operacional").waitFor({ timeout: 20000 });
  });
  await step("7-8. Horários (24h) e dados operacionais", async () => {
    await owner.getByLabel("Atendimento 24 horas").click();
    await owner.getByRole("button", { name: "Salvar e continuar" }).click();
    await owner.getByRole("heading", { name: "Área de atendimento" }).waitFor({ timeout: 20000 });
  });
  await step("6. Área de atendimento por bairros", async () => {
    await owner.locator("label", { hasText: /^Bairros$/ }).locator("..").locator("input").fill("Rio Vermelho, Ondina, Pituba");
    await owner.getByRole("button", { name: /Adicionar área/ }).click();
    await owner.getByText("Rio Vermelho — Salvador").waitFor();
    await owner.getByRole("button", { name: /Continuar/ }).click();
    await owner.getByText("Dados financeiros para repasse").waitFor();
  });
  await step("9. Dados financeiros fictícios", async () => {
    const f = owner.locator("form");
    await f.locator('input[name="holder_name"]').fill(STORE + " LTDA");
    await f.locator('input[name="holder_document"]').fill(cnpj());
    await f.locator('input[name="bank_name"]').fill("[DEMO] Banco Teste");
    await f.locator('input[name="agency"]').fill("0001");
    await f.locator('input[name="account"]').fill("12345-6");
    await f.locator('input[name="pix_key"]').fill("pix-teste@demo.flybaterias.test");
    await owner.getByRole("button", { name: "Salvar e continuar" }).click();
    await owner.getByText("Documentação e análise").waitFor({ timeout: 20000 });
  });
  await step("10-11. Documento, termos e envio para análise", async () => {
    await owner.locator('input[type="file"]').setInputFiles({ name: "cartao-cnpj.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% documento de teste FlyBaterias\n%%EOF") });
    await owner.getByText("Cartão CNPJ").last().waitFor({ timeout: 20000 });
    for (const cb of await owner.locator('input[type="checkbox"]').all()) await cb.check();
    await owner.getByRole("button", { name: "Enviar cadastro para análise" }).click();
    await owner.getByRole("heading", { name: "Cadastro em análise" }).waitFor({ timeout: 20000 });
    await shot(owner, "01-cadastro-enviado");
  });
  await step("13-14. Plataforma mostra 'Aguardando aprovação'", async () => {
    await owner.goto(BASE + "/painel");
    await owner.getByText("Situação da loja: Aguardando aprovação").waitFor({ timeout: 20000 });
    const toggle = owner.getByRole("button", { name: /Offline|Online/ }).first();
    assert(await toggle.isDisabled(), "loja não aprovada não pode ficar online");
  });
  await step("15-17. Super Admin localiza e aprova a loja pela interface", async () => {
    await login(admin, ADMIN);
    await admin.goto(BASE + "/admin/lojas/aguardando");
    await admin.getByRole("link", { name: STORE }).click();
    await admin.waitForURL(/\/admin\/lojas\/loja\/[0-9a-f-]{36}/, { timeout: 20000 });
    storeId = admin.url().split("/").pop().split("?")[0];
    await admin.getByRole("button", { name: "Aprovar", exact: true }).first().click();
    await admin.getByRole("button", { name: "Confirmar" }).click();
    await admin.getByText("Status atualizado").waitFor({ timeout: 15000 });
    await shot(admin, "02-admin-aprovou");
  });
  await step("18. Lojista vê a loja aprovada (sem recarregar a sessão)", async () => {
    await owner.reload();
    await owner.getByText("Bom dia").or(owner.getByText("Boa tarde")).or(owner.getByText("Boa noite")).first().waitFor({ timeout: 20000 });
    assert(!(await owner.getByText("Situação da loja").isVisible()), "banner de análise ainda visível");
  });
  await step("19-21. Adiciona bateria ao catálogo com preço e estoque", async () => {
    await owner.goto(BASE + "/painel/catalogo/adicionar");
    await owner.getByPlaceholder("Nome, modelo ou SKU").fill("DEMO-MOU-60");
    const card = owner.locator("div.card", { hasText: "DEMO-MOU-60" }).first();
    await card.getByRole("button", { name: /Adicionar ao meu catálogo/ }).click();
    await owner.getByPlaceholder("R$ 0,00").fill("250,00");
    await owner.getByRole("dialog").locator('input[inputmode="numeric"]').fill("6");
    await owner.getByRole("dialog").getByRole("button", { name: "Adicionar ao catálogo" }).click();
    await card.getByText("Já está no seu catálogo").waitFor({ timeout: 20000 });
    await owner.goto(BASE + "/painel/catalogo");
    await owner.locator("tr", { hasText: "DEMO-MOU-60" }).first().waitFor({ timeout: 20000 });
  });
  await step("Equipe: proprietária convida funcionário e ele aceita o convite", async () => {
    await owner.goto(BASE + "/painel/equipe");
    await owner.getByRole("button", { name: /Convidar pessoa/ }).click();
    await owner.getByRole("dialog").locator('input[type="email"]').fill(EMPLOYEE);
    await owner.getByRole("button", { name: "Gerar convite" }).click();
    const link = await owner.getByRole("dialog").locator("input[readonly]").inputValue();
    await owner.keyboard.press("Escape");
    await login(emp, EMPLOYEE);
    await emp.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
    await emp.getByRole("button", { name: "Aceitar convite" }).click();
    await emp.waitForURL(/\/painel/, { timeout: 20000 });
    await emp.getByText(STORE).first().waitFor({ timeout: 20000 });
  });
  await step("22. Disponibilidade: loja fica online", async () => {
    await owner.goto(BASE + "/painel/pedidos");
    await owner.getByRole("button", { name: /Offline/ }).first().click();
    await owner.getByText("Loja online!").waitFor();
    await emp.goto(BASE + "/painel/pedidos");
    await emp.getByRole("heading", { name: "Pedidos em tempo real", exact: true }).waitFor();
  });
  await step("Pedido criado na Central Comercial (venda confirmada) → oferta chega em tempo real", async () => {
    await admin.goto(BASE + "/admin/comercial");
    const inputs = admin.locator("label", { hasText: /^Nome$/ }).locator("..").locator("input");
    await inputs.fill("[DEMO] Cliente Jornada");
    await admin.locator("label", { hasText: "Telefone / WhatsApp" }).locator("..").locator("input").fill("71990001122");
    await admin.locator("label", { hasText: /^Marca$/ }).locator("..").locator("input").fill("[DEMO] Fiat");
    await admin.locator("label", { hasText: /^Modelo$/ }).locator("..").locator("input").fill("Argo");
    await admin.locator("label", { hasText: /^Ano$/ }).locator("..").locator("input").fill("2021");
    await admin.locator("label", { hasText: /^Rua$/ }).locator("..").locator("input").fill("Rua da Paciência");
    await admin.locator("label", { hasText: /^Nº$/ }).locator("..").locator("input").fill("50");
    await admin.locator("label", { hasText: /^Bairro$/ }).locator("..").locator("input").fill("Rio Vermelho");
    await admin.getByPlaceholder("Modelo ou SKU").fill("DEMO-MOU-60");
    await admin.getByRole("button", { name: /Linha DEMO 60Ah/ }).filter({ hasText: "DEMO-MOU-60" }).first().click();
    await admin.getByRole("button", { name: /Consultar fornecedores/ }).click();
    await admin.getByText("Fornecedores analisados").waitFor({ timeout: 20000 });
    const sale = admin.locator("label", { hasText: "Preço de venda ao consumidor" }).locator("..").locator("input");
    await sale.fill("360,00"); await sale.blur(); await admin.waitForTimeout(1500);
    const row = admin.locator("tr", { hasText: STORE });
    await row.getByText("Elegível").waitFor();
    await shot(admin, "03-central-comercial");
    await admin.getByLabel(/O cliente aprovou o orçamento/).check().catch(async () => admin.locator('input[type="checkbox"]').last().check());
    const t0 = Date.now();
    await admin.getByRole("button", { name: /Confirmar venda e distribuir/ }).click();
    await admin.getByText(/Venda confirmada — pedido #/).waitFor({ timeout: 20000 });
    orderNumber = Number((await admin.getByText(/Venda confirmada — pedido #/).textContent()).match(/#(\d+)/)[1]);
    await Promise.all([
      owner.getByText(`Novo pedido #${orderNumber}`).waitFor({ timeout: 30000 }).then(() => { metrics.oferta_proprietaria_ms = Date.now() - t0; }),
      emp.getByText(`Novo pedido #${orderNumber}`).waitFor({ timeout: 30000 }).then(() => { metrics.oferta_funcionario_ms = Date.now() - t0; }),
    ]);
    await shot(owner, "04-oferta-modal");
  });
  await step("23-24. Contagem regressiva visível e aceite pela proprietária", async () => {
    await owner.getByText("Tempo para aceitar").waitFor();
    await owner.getByText(/R\$\s*250,00/).first().waitFor();
    const vals = await owner.getByTestId("offer-values").innerText();
    assert(/Valor da venda[\s\S]*360,00/i.test(vals) && /Comissão FlyBaterias[\s\S]*110,00/i.test(vals) && /Você recebe[\s\S]*250,00/i.test(vals), `valores do popup: ${vals.replace(/\s+/g, " ")}`);
    assert(!(await owner.getByTestId("offer-popup").getByText("[DEMO] Cliente Jornada").count()), "nome do cliente exposto antes do aceite");
    const t0 = Date.now();
    await owner.getByRole("button", { name: "ACEITAR PEDIDO" }).click();
    await owner.getByText(`Pedido #${orderNumber} aceito!`).waitFor({ timeout: 15000 });
    await emp.locator('section[data-column="preparando"] article', { hasText: `#${orderNumber}` }).getByText("Aceito", { exact: true }).waitFor({ timeout: 30000 });
    metrics.aceite_no_kanban_funcionario_ms = Date.now() - t0;
    await owner.getByText(/Próxima oportunidade|min/).first().waitFor().catch(() => {});
    const sb = await api(ADMIN);
    const { data } = await sb.from("orders").select("id, delivery_code, status").eq("number", orderNumber).single();
    orderId = data.id; assert(data.status === "aceito", "status no banco");
  });
  await step("25a. Funcionário inicia preparação (botão) e proprietária vê em tempo real", async () => {
    const t0 = Date.now();
    await emp.locator("article", { hasText: `#${orderNumber}` }).getByRole("button", { name: "Iniciar preparação" }).click();
    await owner.locator('section[data-column="preparando"] article', { hasText: `#${orderNumber}` }).getByText("Em preparação", { exact: true }).waitFor({ timeout: 30000 });
    metrics.etapa_propagacao_ms = Date.now() - t0;
  });
  const dragTo = async (column) => {
    const dt = await owner.evaluateHandle(() => new DataTransfer());
    await owner.locator("article", { hasText: `#${orderNumber}` }).dispatchEvent("dragstart", { dataTransfer: dt });
    const target = owner.locator(`section[data-column="${column}"]`);
    await target.dispatchEvent("dragover", { dataTransfer: dt });
    await target.dispatchEvent("drop", { dataTransfer: dt });
  };
  await step("25b. Arrastar e soltar: Preparando → Saiu para instalação", async () => {
    await dragTo("instalacao");
    await emp.locator('section[data-column="instalacao"] article', { hasText: `#${orderNumber}` }).getByText("A caminho", { exact: true }).waitFor({ timeout: 30000 });
  });
  await step("25c. Transição inválida bloqueada (voltar para Preparando)", async () => {
    const dt = await owner.evaluateHandle(() => new DataTransfer());
    await owner.locator("article", { hasText: `#${orderNumber}` }).dispatchEvent("dragstart", { dataTransfer: dt });
    const target = owner.locator('section[data-column="preparando"]');
    await target.dispatchEvent("dragover", { dataTransfer: dt });
    await target.dispatchEvent("drop", { dataTransfer: dt });
    await owner.getByText("Etapa não permitida").waitFor({ timeout: 10000 });
  });
  await step("25d. No local → Em instalação", async () => {
    await owner.locator("article", { hasText: `#${orderNumber}` }).getByRole("button", { name: "Cheguei no local" }).click();
    await owner.locator('section[data-column="instalacao"] article', { hasText: `#${orderNumber}` }).getByText("No local", { exact: true }).waitFor({ timeout: 30000 });
    await owner.locator("article", { hasText: `#${orderNumber}` }).getByRole("button", { name: "Iniciar instalação" }).click();
    await admin.goto(BASE + `/admin/pedidos?id=${orderId}`);
    await admin.getByRole("dialog").getByText("Em instalação").first().waitFor({ timeout: 30000 });
  });
  await step("26. Finalização com código de entrega (código errado é recusado)", async () => {
    const sb = await api(ADMIN);
    const { data } = await sb.from("orders").select("delivery_code").eq("id", orderId).single();
    await owner.locator("article", { hasText: `#${orderNumber}` }).locator("button").first().click();
    const sheet = owner.getByRole("dialog");
    await sheet.getByRole("button", { name: "Finalizar pedido" }).click();
    const wrong = data.delivery_code === "0000" ? "1111" : "0000";
    await sheet.getByPlaceholder("0000").fill(wrong);
    await sheet.getByRole("button", { name: "Confirmar finalização" }).click();
    await owner.getByText("Código de entrega incorreto").waitFor({ timeout: 15000 });
    await sheet.getByPlaceholder("0000").fill(data.delivery_code);
    await sheet.getByRole("button", { name: "Confirmar finalização" }).click();
    await owner.getByText("Finalizado").first().waitFor({ timeout: 15000 });
    await admin.getByRole("dialog").getByText("Finalizado").first().waitFor({ timeout: 30000 });
    await shot(admin, "05-admin-finalizado");
  });
  await step("27. Registro financeiro: lojista vê R$ 250 em análise; financeiro valida, programa e paga", async () => {
    await owner.keyboard.press("Escape");
    await owner.goto(BASE + "/painel/financeiro");
    await owner.locator("div.card", { hasText: "Pedidos em análise" }).getByText("R$ 250,00").waitFor({ timeout: 20000 });
    await admin.goto(BASE + "/admin/financeiro/repasses");
    const row = admin.locator("tr", { hasText: `#${orderNumber}` });
    await row.locator('input[type="checkbox"]').check();
    await admin.getByRole("button", { name: "Validar selecionados" }).click();
    await admin.getByText(/validado/).waitFor();
    await admin.getByRole("tab", { name: /Pendentes/ }).click();
    await admin.locator("tr", { hasText: `#${orderNumber}` }).locator('input[type="checkbox"]').check();
    await admin.getByRole("button", { name: /Programar repasse/ }).click();
    await admin.getByText(/repasse\(s\) programado/).waitFor();
    const prow = admin.locator("tr", { hasText: STORE });
    await prow.getByRole("button", { name: "Marcar como pago" }).click();
    await admin.getByRole("dialog").getByRole("button", { name: "Confirmar pagamento" }).waitFor();
    assert(await admin.getByRole("dialog").getByRole("button", { name: "Confirmar pagamento" }).isDisabled(), "pagamento sem referência deveria estar bloqueado");
    await admin.getByRole("dialog").locator("input").first().fill("TESTE-E2E-PIX-0001");
    await admin.getByRole("dialog").getByRole("button", { name: "Confirmar pagamento" }).click();
    await admin.getByText("Repasse marcado como realizado").waitFor();
    await owner.goto(BASE + "/painel/financeiro/repasses");
    await owner.getByText("Realizado").first().waitFor({ timeout: 20000 });
    await owner.goto(BASE + "/painel/financeiro/extrato");
    await owner.getByText("Repasse pago").first().waitFor();
    await shot(owner, "06-extrato");
  });
  await step("Isolamento: outra loja não vê o pedido, o catálogo nem os repasses da loja nova", async () => {
    // Bloqueado = lista vazia (RLS) ou recusa explícita de permissão (42501). Qualquer outro erro reprova.
    const hidden = (r, what) => {
      if (r.error) { assert(r.error.code === "42501" || /permission denied/i.test(r.error.message), `${what}: erro inesperado ${r.error.message}`); return; }
      assert(!r.data.length, `${what} visível`);
    };
    const other = await api("lojista1@demo.flybaterias.test");
    hidden(await other.from("orders").select("id").eq("id", orderId), "pedido");
    hidden(await other.from("store_products").select("id").eq("store_id", storeId), "catálogo");
    hidden(await other.from("payouts").select("id").eq("store_id", storeId), "repasses");
    hidden(await other.from("store_bank_accounts").select("store_id").eq("store_id", storeId), "dados bancários");
    hidden(await (await api(OWNER)).from("order_financials").select("*").eq("order_id", orderId), "margem para o lojista");
  });
  await step("Celular: Kanban e painel sem rolagem lateral", async () => {
    const m = await browser.newContext({ ...devices["Pixel 7"] }); const p = await m.newPage();
    await login(p, OWNER); await p.goto(BASE + "/painel/pedidos"); await p.getByRole("heading", { name: "Pedidos em tempo real", exact: true }).waitFor();
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(over <= 1, `transborda ${over}px`); await shot(p, "07-kanban-celular"); await m.close();
  });
  await step("Sem erros de JavaScript nas 3 sessões", async () => { assert(!pageErrors.length, pageErrors.slice(0, 2).join(" | ")); });
} finally {
  await browser.close();
}
for (const r of results) console.log(r.join(" | "));
console.log("Métricas de tempo real (ms):", JSON.stringify(metrics));
const failed = results.filter((r) => r[0] !== "✔").length;
console.log(`\n${results.length - failed}/${results.length} etapas da jornada aprovadas`);
process.exit(failed ? 1 : 0);
