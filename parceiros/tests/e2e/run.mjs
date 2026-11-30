/**
 * Testes de navegador (fumaça) das telas públicas, proteção de rotas e API.
 * Uso: npm run build && npm run test:e2e   (E2E_BASE=http://... para testar um ambiente publicado)
 * Os fluxos logados (Kanban em tempo real, aceite) exigem um projeto Supabase configurado.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.E2E_BASE ?? "http://localhost:3299";
const SHOTS = process.env.E2E_SHOTS;
let server;
if (!process.env.E2E_BASE) {
  server = spawn("npx", ["next", "start", "-p", "3299"], { stdio: "ignore", env: { ...process.env }, detached: true });
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
}
const results = [];
const test = async (name, fn) => { try { await fn(); results.push(["✔", name]); } catch (e) { results.push(["✘", name, e.message]); } };
const assert = (c, m) => { if (!c) throw new Error(m); };

const browser = await chromium.launch();
try {
  const desk = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await test("Landing: título, CTAs e seções", async () => {
    await desk.goto(BASE + "/");
    const h1 = await desk.textContent("h1");
    assert(h1.includes("Sua loja vende baterias") && h1.includes("A FlyBaterias traz os clientes"), "título");
    for (const t of ["Quero ser parceiro", "Cadastrar minha loja", "Já sou parceiro — acessar painel", "Como funciona", "Perguntas frequentes"]) assert(await desk.getByText(t).first().isVisible(), t);
    assert((await desk.locator("#como-funciona li").count()) === 7, "7 passos");
    if (SHOTS) await desk.screenshot({ path: `${SHOTS}/landing.png`, fullPage: true });
  });
  await test("Landing não inventa números de clientes/depoimentos", async () => {
    const body = await desk.textContent("body");
    assert(!/\d+\s*(mil\s*)?(clientes|lojas parceiras|pedidos entregues)/i.test(body), "número inventado");
  });
  await test("CTA leva ao cadastro em etapas", async () => {
    await desk.getByRole("link", { name: /Quero ser parceiro/ }).first().click();
    await desk.waitForURL(/\/cadastro/);
    assert(await desk.getByText("Responsável").first().isVisible(), "stepper");
    await desk.getByRole("button", { name: "Continuar" }).click();
    assert(await desk.getByText("Informe o nome completo").isVisible(), "validação de nome");
    await desk.fill("input[name=password]", "abc");
    await desk.getByRole("button", { name: "Continuar" }).click();
    assert(await desk.getByText("Mínimo de 8 caracteres").isVisible(), "validação de senha");
    if (SHOTS) await desk.screenshot({ path: `${SHOTS}/cadastro.png` });
  });
  await test("Login renderiza e links de recuperação", async () => {
    await desk.goto(BASE + "/entrar");
    assert(await desk.getByRole("button", { name: "Entrar" }).isVisible(), "botão entrar");
    await desk.getByText("Esqueci minha senha").click();
    await desk.waitForURL(/recuperar-senha/);
  });
  await test("Área logada sem sessão volta para o login", async () => {
    for (const p of ["/painel", "/admin", "/entregador"]) {
      await desk.goto(BASE + p);
      await desk.waitForURL(/\/entrar|\/painel|\/entregador/, { timeout: 8000 });
      if (p === "/entregador") continue;
      await desk.waitForURL(/\/entrar/, { timeout: 8000 });
    }
  });
  await test("Termos e privacidade publicados", async () => {
    await desk.goto(BASE + "/termos-de-parceria"); assert((await desk.textContent("h1")).includes("Termos"), "termos");
    await desk.goto(BASE + "/privacidade"); assert((await desk.textContent("h1")).includes("Privacidade"), "privacidade");
  });
  await test("Modo escuro alterna e persiste", async () => {
    await desk.goto(BASE + "/entrar");
    const before = await desk.evaluate(() => document.documentElement.classList.contains("dark"));
    await desk.getByRole("button", { name: /Ativar modo/ }).click();
    await desk.reload();
    const after = await desk.evaluate(() => document.documentElement.classList.contains("dark"));
    assert(before !== after, "tema não persistiu");
  });
  await test("API v1: sem chave → 401, documentação OpenAPI disponível", async () => {
    let r = await fetch(BASE + "/api/v1/vehicles"); assert(r.status === 401, `vehicles ${r.status}`);
    r = await fetch(BASE + "/api/v1/orders", { method: "POST", body: "{}", headers: { "content-type": "application/json", authorization: "Bearer x" } }); assert(r.status === 400, `orders ${r.status}`);
    r = await fetch(BASE + "/api/v1/openapi.json"); const j = await r.json(); assert(j.openapi?.startsWith("3.") && j.paths["/api/v1/orders"], "openapi");
    r = await fetch(BASE + "/api/cron/tick", { method: "POST" }); assert(r.status === 401, `cron ${r.status}`);
    r = await fetch(BASE + "/api/v1/webhooks/payment", { method: "POST", body: "{}" }); assert([401, 503].includes(r.status), `webhook ${r.status}`);
  });
  await test("Cabeçalhos de segurança", async () => {
    const r = await fetch(BASE + "/");
    assert(r.headers.get("x-frame-options") === "DENY" && r.headers.get("x-content-type-options") === "nosniff", "headers");
    assert(!r.headers.get("x-powered-by"), "x-powered-by exposto");
  });
  const mobile = await browser.newPage({ ...devices["iPhone 13"] });
  await test("Responsividade: sem rolagem horizontal no celular", async () => {
    for (const p of ["/", "/cadastro", "/entrar", "/termos-de-parceria"]) {
      await mobile.goto(BASE + p);
      const over = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(over <= 1, `${p} transborda ${over}px`);
    }
    await mobile.goto(BASE + "/");
    if (SHOTS) await mobile.screenshot({ path: `${SHOTS}/landing-mobile.png`, fullPage: true });
  });
  await test("PWA: manifest e service worker", async () => {
    const m = await (await fetch(BASE + "/manifest.webmanifest")).json(); assert(m.name === "FlyBaterias Parceiros", "manifest");
    assert((await fetch(BASE + "/sw.js")).ok, "sw");
  });
} finally {
  await browser.close();
  if (server) { try { process.kill(-server.pid, "SIGTERM"); } catch { /* já encerrado */ } }
}
for (const r of results) console.log(r.join(" "));
const failed = results.filter((r) => r[0] === "✘").length;
console.log(`\n${results.length - failed}/${results.length} testes de navegador aprovados`);
if (SHOTS) fs.existsSync(SHOTS);
process.exit(failed ? 1 : 0);
