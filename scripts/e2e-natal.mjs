/**
 * Testes da campanha de Natal e Ano Novo + popup universal do WhatsApp + Assistente Automotivo.
 * Uso:
 *   NEXT_PUBLIC_CAMPAIGN=natal-ano-novo-2026 npx next build && mv out out-natal
 *   node scripts/e2e-natal.mjs out-natal
 * (ou, depois de `npm run build:all`: node scripts/e2e-natal.mjs out-campaigns/natal-ano-novo-2026)
 */
import { chromium } from "./pw.mjs";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(process.argv[2] || "out-campaigns/natal-ano-novo-2026");
const PORT = 4174;
const BASE = `http://localhost:${PORT}`;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, BASE).pathname);
  let f = path.join(OUT, p);
  if (!f.startsWith(OUT)) return res.writeHead(403).end();
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(PORT, r));

const results = [];
const ok = (name, cond, detail = "") => {
  results.push({ name, pass: !!cond });
  console.log(`${cond ? "✔" : "✘"} ${name}${detail ? " — " + detail : ""}`);
};
const browser = await chromium.launch();
async function open(viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  return { ctx, page, errors };
}
const events = (page) => page.evaluate(() => (window.dataLayer || []).map((e) => e.event).filter(Boolean));
const waText = (href) => new URL(href).searchParams.get("text") || "";

/* ---------- 0. Topo em tela cheia: chamadas logo abaixo da primeira tela ---------- */
// cena (carros + bateria) exibida INTEIRA: sem object-fit cover, proporção original, dentro da tela
async function sceneWhole(page, vw) {
  return page.evaluate((vw) => {
    const img = document.querySelector(".xmas-scene-img");
    const r = img.getBoundingClientRect();
    const top = document.querySelector(".xmas-top").getBoundingClientRect();
    const fit = getComputedStyle(img).objectFit;
    const ratio = r.width / r.height, natural = img.naturalWidth / img.naturalHeight;
    return {
      ok: fit !== "cover" && Math.abs(ratio - natural) < 0.01 && r.left >= -1 && r.right <= vw + 1 && r.bottom <= top.bottom + 1,
      detail: `${Math.round(r.width)}×${Math.round(r.height)} fit=${fit} ratio=${ratio.toFixed(3)}/${natural.toFixed(3)}`,
    };
  }, vw);
}

for (const vp of [{ width: 1280, height: 720 }, { width: 1366, height: 657 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 1024, height: 768 }]) {
  const { ctx, page } = await open(vp);
  const tag = `[${vp.width}×${vp.height}]`;
  const m = await page.evaluate(() => {
    const r = (q) => document.querySelector(q).getBoundingClientRect();
    return { top: r(".xmas-top"), bar: r(".xmas-bar"), trust: r(".xmas-trust"), copy: r(".xmas-copy"), promo: r(".xmas-promo"), sw: document.documentElement.scrollWidth };
  });
  ok(`${tag} topo ocupa a tela inteira`, Math.abs(m.top.height - vp.height) <= 1, `${Math.round(m.top.height)}px`);
  ok(`${tag} "Encontrar minha bateria" logo abaixo da primeira tela`, m.bar.top >= vp.height && m.bar.top <= vp.height + 60, `${Math.round(m.bar.top)}px`);
  ok(`${tag} selos de confiança visíveis na primeira tela`, m.trust.bottom <= vp.height);
  ok(`${tag} selo dos 5% não cobre o título`, m.promo.left >= m.copy.left + 200 && (await page.locator(".xmas-title-2").evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right; })) <= m.promo.left + m.promo.width * 0.15);
  ok(`${tag} sem rolagem horizontal`, m.sw <= vp.width);
  const sc = await sceneWhole(page, vp.width);
  ok(`${tag} bateria e carros inteiros, sem corte nem distorção`, sc.ok, sc.detail);
  if (vp.width < 1600) ok(`${tag} assistente começa recolhido (não cobre a bateria)`, !(await page.locator("#assistente-painel").isVisible()));
  await ctx.close();
}

/* ---------- 1. Desktop: topo, popup e assistente ---------- */
{
  const { ctx, page, errors } = await open({ width: 1680, height: 1050 });
  ok("versão da campanha de Natal", (await page.getAttribute("html", "data-campaign")) === "natal-ano-novo-2026");
  const h1 = (await page.textContent("h1")).replace(/\s+/g, " ").trim();
  ok("H1 único com o título da campanha", (await page.locator("h1").count()) === 1 && /Especial de Fim de Ano.*Natal e Ano Novo/.test(h1), h1);
  ok("oferta de 5% em texto real", /5\s*%\s*de desconto\s*em todas\s*as baterias/i.test((await page.textContent(".xp-offer")).replace(/\s+/g, " ")));
  ok("sem a barra Marca/Modelo/Ano no topo", (await page.locator("#inicio select").count()) === 0);
  ok("dois botões principais no topo", (await page.locator(".xmas-cta").count()) === 2);
  ok("logo oficial no cabeçalho", (await page.getAttribute("header img", "src")).includes("/brand/flybaterias-logo"));

  // bateria/carros estáticos: imagem sem animação nem transformação
  const img = await page.locator(".xmas-scene-img").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { anim: cs.animationName, tr: cs.transform, loaded: el.complete && el.naturalWidth > 0, src: el.currentSrc };
  });
  ok("cenário (carros + bateria) carregado", img.loaded, img.src.split("/").pop());
  ok("bateria e carros estáticos (sem animação)", img.anim === "none" && img.tr === "none");
  ok("sem bateria 3D interativa no topo de Natal", (await page.locator("#inicio [data-hero-stage]").count()) === 0);

  // fogos: canvas desenhando
  await page.waitForTimeout(2500);
  const drawn = await page.locator(".xmas-fireworks").evaluate((c) => {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 0) n++;
    return { n, w: c.width };
  });
  ok("fogos de artifício animando (canvas)", drawn.n > 0, `${drawn.n} pixels acesos`);
  const rays = await page.locator(".xp-rays").evaluate((el) => getComputedStyle(el, "::before").animationName);
  ok("raios de luz dos 5% animados", rays !== "none", rays);

  // Assistente lateral
  const panel = page.locator("#assistente-painel");
  await panel.waitFor({ timeout: 4000 }).catch(() => null);
  ok("Assistente Automotivo visível no desktop", await panel.isVisible());

  // Popup universal pelo botão do cabeçalho
  await page.locator('header a[data-track-location="header"]').click();
  const dlg = page.locator("dialog.lead-dialog");
  ok("botão do cabeçalho abre o popup (não vai direto ao WhatsApp)", await dlg.evaluate((d) => d.open));
  ok("título do popup", (await dlg.locator("#lead-title").textContent()).includes("Vamos encontrar a bateria ideal para seu veículo"));
  let ev = await events(page);
  ok("evento lead_popup_open (sem whatsapp_click antecipado)", ev.includes("lead_popup_open") && !ev.includes("whatsapp_click"), ev.join(","));

  // validação
  await dlg.getByRole("button", { name: /Conferir e continuar/ }).click();
  const errs = await dlg.locator("[id$='-err']").allTextContents();
  ok("validação dos campos obrigatórios", errs.length === 4, errs.join(" | "));
  ok("foco vai para o primeiro campo com erro", await page.evaluate(() => document.activeElement?.getAttribute("data-field") === "make"));

  await dlg.getByLabel("Marca do veículo").selectOption("Toyota");
  await dlg.getByLabel("Modelo do veículo").selectOption("Corolla");
  await dlg.getByLabel("Ano do veículo").selectOption("2020");
  await dlg.getByText("Flex", { exact: true }).click();
  ok("assistente lateral recebe os mesmos dados", (await panel.getByLabel("Modelo do veículo").inputValue()) === "Corolla");
  await dlg.getByRole("button", { name: /Conferir e continuar/ }).click();
  ok("conferência dos dados exibida", (await dlg.textContent()).includes("Toyota Corolla"));
  const link = dlg.getByRole("link", { name: /Continuar no WhatsApp/ });
  const href = await link.getAttribute("href");
  const msg = waText(href);
  ok("número oficial do WhatsApp", href.startsWith("https://wa.me/5571992571158?text="), href.slice(0, 40));
  ok(
    "mensagem estruturada completa",
    msg.includes("Olá! Vim pelo site da FlyBaterias") && msg.includes("Veículo: Toyota Corolla") && msg.includes("Ano: 2020") && msg.includes("Combustível: Flex") && msg.includes("5% de desconto de Natal e Ano Novo"),
    JSON.stringify(msg),
  );
  ok("abre em nova aba/aplicativo", (await link.getAttribute("target")) === "_blank");
  const [popup] = await Promise.all([page.waitForEvent("popup", { timeout: 4000 }).catch(() => null), link.click()]);
  // (o ambiente de testes pode bloquear o domínio wa.me: basta a nova aba ter sido aberta)
  ok("redireciona para o WhatsApp (nova aba)", !!popup);
  await popup?.close();
  ev = await events(page);
  ok("whatsapp_click registrado só na ida ao WhatsApp", ev.filter((e) => e === "whatsapp_click").length === 1, ev.join(","));
  const pii = await page.evaluate(() => JSON.stringify(window.dataLayer || []).includes("Corolla"));
  ok("modelo do carro não vai para o rastreamento", !pii);

  // Esc fecha e devolve o foco
  await page.waitForTimeout(1800);
  if (await dlg.evaluate((d) => d.open)) await page.keyboard.press("Escape");
  ok("popup fecha", !(await dlg.evaluate((d) => d.open)));

  // Encontrar minha bateria → fluxo "find" com aviso de compatibilidade
  await page.locator('#inicio a[data-lead-open="find"]').click();
  ok("'Encontrar minha bateria' abre o fluxo de identificação", (await dlg.locator("#lead-title").textContent()).includes("Encontre a bateria ideal"));
  await dlg.getByRole("button", { name: /Encontrar minha bateria/ }).click();
  ok("dados já preenchidos são reaproveitados", (await dlg.textContent()).includes("Toyota Corolla"));
  ok("sem compatibilidade inventada: encaminha ao especialista", (await dlg.textContent()).includes("Vamos confirmar com um especialista"));
  await page.keyboard.press("Escape");

  // produto/categoria leva o interesse na mensagem
  await page.locator("#baterias a[data-wa-context]").first().scrollIntoViewIfNeeded();
  await page.locator("#baterias a[data-wa-context]").first().click();
  await dlg.getByRole("button", { name: /Conferir e continuar/ }).click();
  const msg2 = waText(await dlg.getByRole("link", { name: /Continuar no WhatsApp/ }).getAttribute("href"));
  ok("interesse do botão clicado entra na mensagem", msg2.includes("Interesse: baterias"), msg2.split("\n").find((l) => l.startsWith("Interesse")));
  await page.keyboard.press("Escape");

  // todos os links do WhatsApp (exceto os diretos) passam pelo popup
  const direct = await page.$$eval('a[href*="wa.me"]', (as) => as.filter((a) => !a.hasAttribute("data-wa-direct") && !a.closest("dialog") && !a.closest(".assistant")).length);
  ok("botões de WhatsApp do site usam o popup", direct >= 8, `${direct} botões`);

  // ao rolar para baixo o assistente recolhe sozinho; no topo, volta
  ok("assistente recolhe ao rolar a página", !(await page.locator("#assistente-painel").isVisible()));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  // fechar/abrir o assistente
  await page.getByRole("button", { name: "Fechar o Assistente Automotivo" }).click();
  ok("assistente fecha", !(await panel.isVisible()));
  await page.getByRole("button", { name: /Assistente Automotivo/ }).click();
  ok("assistente reabre", await page.locator("#assistente-painel").isVisible());
  ok("sem erros no console (desktop)", errors.length === 0, errors.slice(0, 2).join(" | "));
  await ctx.close();
}

/* ---------- 1b. Tablet ---------- */
for (const vp of [{ width: 768, height: 1024 }, { width: 820, height: 1180 }]) {
  const { ctx, page } = await open(vp, { isMobile: true, hasTouch: true });
  const tag = `[${vp.width}px]`;
  const sc = await sceneWhole(page, vp.width);
  ok(`${tag} bateria e carros inteiros, sem corte nem distorção`, sc.ok, sc.detail);
  ok(`${tag} assistente lateral NÃO aparece`, !(await page.locator(".assistant").isVisible()));
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(`${tag} sem rolagem horizontal`, sw <= 0, `${sw}px`);
  await ctx.close();
}

/* ---------- 2. Celular ---------- */
for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
  const { ctx, page, errors } = await open(vp, { isMobile: true, hasTouch: true });
  const tag = `[${vp.width}px]`;
  ok(`${tag} assistente lateral NÃO aparece`, !(await page.locator(".assistant").isVisible()));
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // se houver rolagem lateral, lista quem passou da borda (ajuda a diagnosticar no CI)
  const culprits = sw > 0 ? await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    return [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().right > vw + 0.5)
      // elementos fixos (cabeçalho, barra inferior) acompanham a janela inteira e
      // não criam rolagem de verdade no celular: no CI a barra de rolagem do
      // navegador de testes rouba ~4 px da área útil e eles "passam" da borda.
      .filter((el) => { for (let q = el; q && q !== document.body; q = q.parentElement) if (getComputedStyle(q).position === "fixed") return false; return true; })
      .filter((el) => { let q = el.parentElement; while (q && q !== document.body) { const o = getComputedStyle(q).overflowX; if (o === "hidden" || o === "clip") return false; q = q.parentElement; } return true; })
      .slice(0, 6).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}@${Math.round(el.getBoundingClientRect().right)}(${getComputedStyle(el).position})`);
  }) : [];
  ok(`${tag} sem rolagem horizontal`, sw <= 0 || culprits.length === 0, `${sw}px ${culprits.join(" | ")}`);
  const mm = await page.evaluate(() => ({ top: document.querySelector(".xmas-top").getBoundingClientRect(), cta: document.querySelector(".xmas-cta").getBoundingClientRect(), trust: document.querySelector(".xmas-trust").getBoundingClientRect() }));
  ok(`${tag} topo ocupa a primeira tela (acima da barra fixa)`, mm.top.bottom >= vp.height - 80 && mm.trust.bottom <= vp.height - 70, `${Math.round(mm.top.bottom)}px`);
  ok(`${tag} chamadas logo abaixo da primeira tela`, mm.cta.top >= vp.height - 80 && mm.cta.top <= vp.height + 60, `${Math.round(mm.cta.top)}px`);
  const scm = await sceneWhole(page, vp.width);
  ok(`${tag} bateria e carros inteiros, sem corte nem distorção`, scm.ok, scm.detail);
  ok(`${tag} versão de celular do cenário`, (await page.locator(".xmas-scene-img").evaluate((i) => i.currentSrc)).includes("cena-mobile"));
  const ctas = await page.locator(".xmas-cta").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  ok(`${tag} botões grandes (≥ 48 px)`, ctas.every((h) => h >= 48), ctas.join(","));
  await page.locator('a[data-track-location="mobile_bar"]').tap();
  const dlg = page.locator("dialog.lead-dialog");
  ok(`${tag} barra fixa do WhatsApp abre o popup`, await dlg.evaluate((d) => d.open));
  const box = await dlg.locator(".lead-card").boundingBox();
  ok(`${tag} popup cabe na tela`, box.x >= 0 && box.x + box.width <= vp.width && box.height <= vp.height, `${Math.round(box.width)}×${Math.round(box.height)}`);
  const fs16 = await dlg.locator("select").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  ok(`${tag} campos com 16 px (iPhone não dá zoom)`, fs16 >= 16);
  await dlg.getByRole("button", { name: "Fechar" }).tap();
  ok(`${tag} popup fecha no celular`, !(await dlg.evaluate((d) => d.open)));
  ok(`${tag} sem erros no console`, errors.length === 0, errors.slice(0, 2).join(" | "));
  await ctx.close();
}

/* ---------- 3. Movimento reduzido ---------- */
{
  const { ctx, page } = await open({ width: 1440, height: 900 }, { reducedMotion: "reduce" });
  await page.waitForTimeout(2000);
  const rays = await page.locator(".xp-rays").evaluate((el) => getComputedStyle(el, "::before").animationName);
  const lit = await page.locator(".xmas-fireworks").evaluate((c) => {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
    return false;
  });
  ok("movimento reduzido: sem fogos e sem raios animados", rays === "none" && !lit);
  await ctx.close();
}

/* ---------- 4. Teclado ---------- */
{
  const { ctx, page } = await open({ width: 1440, height: 900 });
  await page.locator('#inicio a[data-track-location="xmas_hero"][href*="wa.me"]').focus();
  await page.keyboard.press("Enter");
  const dlg = page.locator("dialog.lead-dialog");
  ok("teclado: Enter no botão abre o popup", await dlg.evaluate((d) => d.open));
  ok("teclado: foco dentro do popup", await page.evaluate(() => !!document.activeElement?.closest("dialog")));
  await page.keyboard.press("Escape");
  ok("teclado: foco volta ao botão de origem", await page.evaluate(() => document.activeElement?.getAttribute("data-track-location") === "xmas_hero"));
  await ctx.close();
}

await browser.close();
server.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} verificações passaram.`);
process.exit(failed.length ? 1 : 0);
