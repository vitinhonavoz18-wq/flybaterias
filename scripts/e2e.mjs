/**
 * Testes de ponta a ponta do site exportado (pasta out/).
 * Uso: npm run build && npm run test:e2e
 */
import { chromium } from "./pw.mjs";
import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PORT = 4173;
// E2E_BASE permite testar um servidor externo (ex.: o site publicado)
const BASE = process.env.E2E_BASE || `http://localhost:${PORT}`;
const OUT = path.resolve("out");

// Servidor estático mínimo (equivalente ao de produção)
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".mp4": "video/mp4" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, BASE).pathname);
  let f = path.join(OUT, p);
  if (!f.startsWith(OUT)) return res.writeHead(403).end();
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) {
    res.writeHead(404, { "content-type": types[".html"] });
    return res.end(fs.readFileSync(path.join(OUT, "404.html")));
  }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
if (!process.env.E2E_BASE) await new Promise((r) => server.listen(PORT, r));
void spawn;

const results = [];
const ok = (name, cond, detail = "") => {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? "✔" : "✘"} ${name}${detail ? " — " + detail : ""}`);
};

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", ...(process.env.E2E_IGNORE_TLS ? ["--ignore-certificate-errors"] : [])] });

// Scripts do Google (tag do Google / GTM) são substituídos por um arquivo vazio:
// os testes não dependem de rede externa nem enviam dados ao Google Ads.
// Exceção: E2E_BASE apontando para o site publicado (validação real).
const newContext = browser.newContext.bind(browser);
browser.newContext = async (o) => {
  const c = await newContext(o);
  if (!process.env.E2E_BASE) {
    await c.route(/^https:\/\/(www\.googletagmanager\.com|www\.googleadservices\.com|googleads\.g\.doubleclick\.net)\//, (r) =>
      r.fulfill({ status: 200, contentType: "application/javascript", body: "" })
    );
  }
  return c;
};

/** Chamadas gtag('event','conversion',...) registradas na página. */
const conversions = (page) =>
  page.evaluate(() =>
    (window.dataLayer || [])
      .filter((e) => e && typeof e === "object" && !Array.isArray(e) && e[0] === "event" && e[1] === "conversion")
      .map((e) => e[2] && e[2].send_to)
  );

async function open(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  const requests = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => requests.push(r.url()));
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  return { ctx, page, errors, requests };
}

// 1. Responsividade, overflow e console em várias larguras
for (const w of [360, 390, 768, 1024, 1440, 2560]) {
  const { ctx, page, errors } = await open({ width: w, height: 900 });
  const H = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += 700) await page.evaluate((yy) => window.scrollTo(0, yy), y);
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [];
    document.querySelectorAll("main *").forEach((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width > 0 && r.right > vw + 1 && cs.position !== "absolute" && cs.position !== "fixed") {
        let p = el.parentElement, clipped = false;
        while (p) {
          const o = getComputedStyle(p);
          if (o.overflowX === "hidden" || o.overflowX === "clip") { clipped = true; break; }
          p = p.parentElement;
        }
        if (!clipped) bad.push(el.tagName + "." + String(el.className).slice(0, 40));
      }
    });
    return bad.slice(0, 5);
  });
  ok(`[${w}px] sem rolagem horizontal involuntária`, overflow.length === 0, overflow.join(", "));
  ok(`[${w}px] sem erros no console`, errors.length === 0, errors.slice(0, 3).join(" | "));
  await ctx.close();
}

// 2. Links, CTAs e conteúdo
{
  const { ctx, page, requests } = await open({ width: 1440, height: 900 });
  ok("H1 único na página", (await page.locator("h1").count()) === 1);
  const wa = await page.$$eval('a[href*="wa.me"]', (as) => as.map((a) => a.getAttribute("href")));
  ok("links de WhatsApp válidos", wa.length >= 8 && wa.every((h) => /^https:\/\/wa\.me\/\d{12,13}(\?text=.+)?$/.test(h)), `${wa.length} links`);
  const tel = await page.$$eval('a[href^="tel:"]', (as) => as.map((a) => a.getAttribute("href")));
  ok("links de telefone presentes", tel.length >= 1 && tel.every((h) => /^tel:\+\d{12,13}$/.test(h)));
  const anchors = await page.$$eval('a[href^="/#"], a[href^="#"]', (as) => as.map((a) => a.getAttribute("href").replace("/", "")));
  const missing = [];
  for (const a of new Set(anchors)) if (a.length > 1 && !(await page.$(a))) missing.push(a);
  ok("âncoras internas existem", missing.length === 0, missing.join(", "));
  ok("JSON-LD válido", await page.$$eval('script[type="application/ld+json"]', (s) => s.every((x) => Array.isArray(JSON.parse(x.textContent)))));
  ok("botão flutuante visível no desktop", await page.locator('a[data-track-location="floating"]').isVisible());
  ok("barra fixa oculta no desktop", !(await page.locator('a[data-track="whatsapp_click"][data-track-location="mobile_bar"]').isVisible()));

  // 3D do topo: não carrega sem interação (protege a medição do Google)
  await page.waitForTimeout(2500);
  ok("3D do topo não carrega sem interação", (await page.locator("[data-hero-stage][data-3d=ready]").count()) === 0);
  // ?3d=force: o ambiente de testes não tem GPU (renderização por software)
  await page.goto(BASE + "/?3d=force", { waitUntil: "networkidle" });
  await page.mouse.move(700, 450);
  await page.mouse.move(720, 460);
  // o Three.js (maior arquivo JS) só pode ser baixado DEPOIS do carregamento da página
  await page.waitForSelector("[data-hero-stage][data-3d=ready]", { timeout: 25000 }).catch(() => null);
  const timing = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const js = performance.getEntriesByType("resource").filter((r) => r.name.includes("/_next/static/chunks/") && r.name.endsWith(".js"));
    const biggest = js.sort((x, y) => y.decodedBodySize - x.decodedBodySize)[0];
    return { load: Math.round(nav.loadEventEnd), start: Math.round(biggest.startTime), kb: Math.round(biggest.decodedBodySize / 1024) };
  });
  ok("Three.js baixado só após o carregamento da página", timing.start >= timing.load, `load ${timing.load} ms, Three.js (${timing.kb} KB) em ${timing.start} ms`);
  ok("bateria 3D do topo ativa", (await page.locator("[data-hero-stage][data-3d=ready]").count()) === 1);
  // rotação 360° por arraste no topo + iluminação/inclinação acompanhando o cursor
  const heroCanvas = page.locator("[data-hero-stage] canvas");
  ok("canvas do topo com rolagem vertical preservada (touch-action: pan-y)", (await heroCanvas.evaluate((c) => c.style.touchAction)) === "pan-y");
  const box3d = await heroCanvas.boundingBox();
  // o canvas flutua (animação) → captura pela área, sem esperar "estabilidade"
  const grab = async () => (await page.screenshot({ clip: box3d, animations: "disabled" })).toString("base64");
  const shot1 = await grab();
  await page.mouse.move(box3d.x + box3d.width / 2, box3d.y + box3d.height / 2);
  await page.mouse.down();
  await page.mouse.move(box3d.x + box3d.width / 2 + 220, box3d.y + box3d.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  ok("arrastar gira a bateria", (await grab()) !== shot1);
  const dl = await page.evaluate(() => (window.dataLayer || []).map((e) => e.event).filter(Boolean));
  ok("interação 3D rastreada", dl.includes("battery_3d_interaction"));
  ok("seções da jornada na ordem", (await page.$$eval("main > section", (ss) => ss.map((x) => x.id).filter(Boolean).join(","))) === "inicio,seletor,baterias,atendimento,duvidas");

  // Popup universal do WhatsApp: os botões abrem a identificação do veículo
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.locator('header a[data-track-location="header"]').click();
  const dlg = page.locator("dialog.lead-dialog");
  ok("WhatsApp do cabeçalho abre o popup do veículo", await dlg.evaluate((d) => d.open));
  ok("tag do Google Ads carregada no site", (await page.locator('script[src*="gtag/js?id=AW-"]').count()) === 1);
  ok("abrir o popup NÃO conta como conversão", (await conversions(page)).length === 0);
  await dlg.getByLabel("Marca do veículo").selectOption("Fiat");
  await dlg.getByLabel("Modelo do veículo").selectOption("Argo");
  await dlg.getByLabel("Ano do veículo").selectOption("2021");
  await dlg.getByText("Flex", { exact: true }).click();
  await dlg.getByRole("button", { name: /Conferir e continuar/ }).click();
  const leadMsg = new URL(await dlg.getByRole("link", { name: /Continuar no WhatsApp/ }).getAttribute("href")).searchParams.get("text");
  ok("mensagem do popup com o veículo", leadMsg.includes("Veículo: Fiat Argo") && leadMsg.includes("Ano: 2021") && leadMsg.includes("Combustível: Flex"));
  // Ida ao WhatsApp = conversão "Contato" do Google Ads (a aba do WhatsApp é bloqueada no teste)
  await page.context().route(/wa\.me|whatsapp\.com/, (r) => r.abort());
  const waTab = page.context().waitForEvent("page").catch(() => null);
  await dlg.getByRole("link", { name: /Continuar no WhatsApp/ }).click();
  await (await waTab)?.close();
  const conv = await conversions(page);
  ok("WhatsApp enviado = 1 conversão 'Contato' no Google Ads", conv.length === 1 && conv[0] === "AW-18445788791/YYQ0CJ_B9csdEPfM0dtE", JSON.stringify(conv));
  await page.waitForTimeout(1800); // o popup fecha sozinho após o envio
  await page.keyboard.press("Escape");
  await page.locator('#inicio a[data-lead-open="find"]').click();
  ok("'Encontrar minha bateria' abre o fluxo de identificação", (await dlg.locator("#lead-title").textContent()).includes("Encontre a bateria ideal"));
  await page.keyboard.press("Escape");

  // FAQ
  const first = page.locator("#duvidas details").first();
  await first.locator("summary").click();
  ok("FAQ expande", await first.evaluate((d) => d.open));
  await ctx.close();
}

// 3. Seletor inteligente (fluxo completo no celular)
{
  const { ctx, page } = await open({ width: 390, height: 844 }, { hasTouch: true, isMobile: true });
  await page.locator("#seletor").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Fiat", exact: true }).click();
  await page.getByRole("button", { name: "Argo", exact: true }).click();
  await page.getByRole("button", { name: "2021", exact: true }).click();
  await page.getByRole("button", { name: "1.3", exact: true }).click();
  await page.getByRole("button", { name: "Não", exact: true }).click();
  await page.fill("#sel-district", "Pituba");
  await page.getByRole("button", { name: /Ver resumo/ }).click();
  const link = page.getByRole("link", { name: /Consultar opções e preços/ });
  await link.waitFor();
  const href = decodeURIComponent((await link.getAttribute("href")).split("text=")[1]);
  ok(
    "mensagem do seletor completa",
    href.includes("Marca: Fiat") && href.includes("Modelo: Argo") && href.includes("Ano: 2021") && href.includes("Motorização: 1.3") && href.includes("Bairro: Pituba") && href.includes("Gostaria de saber as opções disponíveis, os valores e a entrega e instalação no meu endereço."),
  );
  const ev = await page.evaluate(() => (window.dataLayer || []).map((e) => e.event).filter(Boolean));
  ok("eventos do seletor (início e conclusão)", ev.includes("selector_start") && ev.includes("selector_complete"), ev.join(","));
  const pii = await page.evaluate(() => JSON.stringify(window.dataLayer || []).includes("Pituba"));
  ok("bairro NÃO enviado à camada de rastreamento", !pii);
  ok("barra fixa visível no celular", await page.locator('a[data-track="whatsapp_click"][data-track-location="mobile_bar"]').isVisible());
  await ctx.close();
}

// 3b. Toque no celular: arrastar na horizontal gira a bateria; na vertical, a página rola
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(BASE + "/?3d=force", { waitUntil: "networkidle" });
  const cdp = await ctx.newCDPSession(page);
  const swipe = async (x0, y0, x1, y1) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] });
    for (let k = 1; k <= 10; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * k) / 10, y: y0 + ((y1 - y0) * k) / 10 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await swipe(200, 200, 200, 190); // primeiro toque (sobre o título) inicia o carregamento do 3D
  await page.waitForSelector("[data-hero-stage][data-3d=ready]", { timeout: 25000 }).catch(() => null);
  ok("[celular] bateria 3D ativa", (await page.locator("[data-hero-stage][data-3d=ready]").count()) === 1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const bx = await page.locator("[data-hero-stage] canvas").boundingBox();
  const cy = Math.min(bx.y + bx.height / 2, 780);
  await swipe(bx.x + bx.width * 0.25, cy, bx.x + bx.width * 0.8, cy + 4);
  await page.waitForTimeout(300);
  const ev = await page.evaluate(() => (window.dataLayer || []).map((e) => e.event).filter(Boolean));
  ok("[celular] arrastar na horizontal gira a bateria", ev.includes("battery_3d_interaction"));
  const y0 = await page.evaluate(() => window.scrollY);
  await swipe(bx.x + bx.width / 2, cy, bx.x + bx.width / 2, cy - 300);
  await page.waitForTimeout(600);
  ok("[celular] gesto vertical sobre a bateria rola a página", (await page.evaluate(() => window.scrollY)) > y0 + 50);
  await ctx.close();
}

// 4. Movimento reduzido: conteúdo visível
{
  const { ctx, page } = await open({ width: 1440, height: 900 }, { reducedMotion: "reduce" });
  const op = await page.locator("#seletor-title").evaluate((el) => getComputedStyle(el).opacity);
  ok("conteúdo visível com movimento reduzido", op === "1");
  await ctx.close();
}

// 5. Páginas secundárias
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  for (const p of ["/politica-de-privacidade/", "/termos-de-uso/", "/robots.txt", "/sitemap.xml"]) {
    const r = await page.goto(BASE + p);
    ok(`página ${p} responde 200`, r.status() === 200);
  }
  const r404 = await page.goto(BASE + "/nao-existe/");
  ok("página 404 personalizada", r404.status() === 404 && (await page.content()).includes("ficou sem energia"));
  await ctx.close();
}

await browser.close();
if (!process.env.E2E_BASE) server.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} verificações passaram.`);
process.exit(failed.length ? 1 : 0);
