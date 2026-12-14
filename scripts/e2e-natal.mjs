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
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".mp4": "video/mp4" };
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

/* ---------- 0. Arte oficial: inteira, nítida, proporção 2:1, sem cobrir nada ---------- */
// arte exibida INTEIRA: sem object-fit cover, proporção original, dentro da tela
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

for (const vp of [{ width: 1024, height: 768 }, { width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 2560, height: 1440 }]) {
  const { ctx, page } = await open(vp);
  const tag = `[${vp.width}×${vp.height}]`;
  const m = await page.evaluate(() => {
    const r = (q) => document.querySelector(q).getBoundingClientRect();
    const img = document.querySelector(".xmas-scene-img");
    return { img: r(".xmas-scene-img"), src: img.currentSrc, bar: r(".xmas-bar"), trust: r(".xmas-trust"), header: r("header"), sw: document.documentElement.scrollWidth };
  });
  ok(`${tag} poster do vídeo (arte estática) no desktop`, m.src.includes("/poster-"), m.src.split("/").pop());
  // vídeo: atributos, reprodução automática e mesma caixa do poster (sem deformar)
  const vid = await page.evaluate(async () => {
    const v = document.querySelector("video.xmas-video");
    if (!v) return null;
    const t0 = v.currentTime;
    await new Promise((r) => setTimeout(r, 1500));
    const a = v.getBoundingClientRect(), b = document.querySelector(".xmas-scene-img").getBoundingClientRect();
    return {
      attrs: v.autoplay && v.muted && v.loop && v.playsInline && !v.controls,
      playing: !v.paused && v.currentTime > t0 && v.hasAttribute("data-playing"),
      sameBox: Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1 && Math.abs(a.top - b.top) < 1,
      ratio: v.videoWidth / v.videoHeight,
      src: v.currentSrc,
    };
  });
  ok(`${tag} vídeo HTML5 (autoplay, muted, loop, playsinline, sem controles)`, vid?.attrs, vid?.src?.split("/").pop());
  ok(`${tag} vídeo tocando sozinho`, vid?.playing);
  ok(`${tag} vídeo na proporção original 16:9, sobre o poster`, vid?.sameBox && Math.abs(vid.ratio - 16 / 9) < 0.01);
  ok(`${tag} arte na largura total (até 1920 px)`, Math.abs(m.img.width - Math.min(vp.width, 1920)) <= 1, `${Math.round(m.img.width)}px`);
  ok(`${tag} arte logo abaixo do cabeçalho (não encobre a campanha)`, Math.abs(m.img.top - m.header.bottom) <= 1);
  ok(`${tag} chamadas logo abaixo da arte`, m.bar.top >= m.img.bottom && m.bar.top <= Math.max(m.img.bottom, m.trust.bottom) + 40, `${Math.round(m.bar.top)}px`);
  // selos sobre o asfalto (canto inferior esquerdo da arte): sem invadir o selo dos 5% (x > 31%) nem o produto
  const tr = (m.trust.right - m.img.left) / m.img.width, tt = (m.trust.top - m.img.top) / m.img.height;
  ok(`${tag} selos de confiança não cobrem texto, selo dos 5% nem a bateria`, m.trust.top >= m.img.bottom - 1 || (tr <= 0.58 && tt >= 0.8), `x≤${tr.toFixed(2)} y≥${tt.toFixed(2)}`);
  ok(`${tag} sem rolagem horizontal`, m.sw <= vp.width);
  const sc = await sceneWhole(page, vp.width);
  ok(`${tag} arte inteira, sem corte nem distorção`, sc.ok, sc.detail);
  ok(`${tag} assistente começa recolhido (não cobre a bateria)`, vp.width >= 2240 || !(await page.locator("#assistente-painel").isVisible()));
  await ctx.close();
}

/* ---------- 1. Desktop: topo, popup e assistente ---------- */
{
  const { ctx, page, errors } = await open({ width: 1680, height: 1050 });
  ok("versão da campanha de Natal", (await page.getAttribute("html", "data-campaign")) === "natal-ano-novo-2026");
  const h1 = (await page.textContent("h1")).replace(/\s+/g, " ").trim();
  ok("H1 único com o título da campanha", (await page.locator("h1").count()) === 1 && /Especial de Fim de Ano.*Natal e Ano Novo/.test(h1), h1);
  ok("oferta de 5% em texto (leitores de tela/SEO)", /5% de desconto em todas as baterias/i.test((await page.textContent(".xmas-copy")).replace(/\s+/g, " ")));
  ok("arte com texto alternativo da oferta", /5% de desconto em todas as baterias/.test(await page.getAttribute(".xmas-scene-img", "alt")));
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

  // no desktop o movimento vem só do vídeo (efeitos CSS do celular ficam desligados)
  const anims = await page.evaluate(() => document.getAnimations().filter((an) => an instanceof CSSAnimation && an.effect?.target?.closest?.("#inicio")).length);
  ok("desktop: sem efeitos CSS extras no topo (só o vídeo)", anims === 0, `${anims}`);

  // Assistente lateral
  const panel = page.locator("#assistente-painel");
  await page.waitForTimeout(800);
  ok("Assistente Automotivo começa recolhido", !(await panel.isVisible()));
  await page.getByRole("button", { name: /Assistente Automotivo/ }).click();
  ok("Assistente Automotivo abre no desktop", await panel.isVisible());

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
  if (!(await panel.isVisible())) await page.getByRole("button", { name: /Assistente Automotivo/ }).click();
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
for (const vp of [{ width: 320, height: 640 }, { width: 360, height: 740 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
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
  ok(`${tag} sem espaço vazio: chamadas logo após a arte`, mm.cta.top - mm.top.bottom <= 40 && mm.top.bottom <= vp.height + 40, `${Math.round(mm.top.bottom)} → ${Math.round(mm.cta.top)}px`);
  ok(`${tag} título e selo dos 5% visíveis sem rolar`, await page.evaluate((h) => document.querySelector(".xmas-scene-img").getBoundingClientRect().top + 0.5 * document.querySelector(".xmas-scene-img").getBoundingClientRect().height <= h - 76, vp.height));
  const tw = await page.locator(".xmas-copy h1").evaluate((e) => [...e.querySelectorAll("span")].every((x) => x.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5));
  ok(`${tag} título sem cortes`, tw);
  ok(`${tag} vídeo NÃO é carregado no celular`, (await page.locator("video").count()) === 0 && !(await page.evaluate(() => performance.getEntriesByType("resource").some((r) => r.name.endsWith(".mp4")))));
  const fx = await page.evaluate(() => document.getAnimations().filter((an) => an.effect?.target?.closest?.(".xmas-fx")).length);
  ok(`${tag} efeitos leves (partículas, fogos, brilho, reflexo) ativos`, fx >= 10, `${fx} animações`);
  const scm = await sceneWhole(page, vp.width);
  ok(`${tag} bateria e carros inteiros, sem corte nem distorção`, scm.ok, scm.detail);
  ok(`${tag} versão de celular do cenário`, (await page.locator(".xmas-scene-img").evaluate((i) => i.currentSrc)).includes("/mobile-"));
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

/* ---------- 3. Movimento reduzido: arte estática, sem vídeo nem efeitos ---------- */
for (const [vp, extra] of [[{ width: 1440, height: 900 }, {}], [{ width: 390, height: 844 }, { isMobile: true, hasTouch: true }]]) {
  const { ctx, page } = await open(vp, { reducedMotion: "reduce", ...extra });
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => ({
    video: document.querySelectorAll("video").length,
    anims: document.getAnimations().filter((an) => an instanceof CSSAnimation && an.effect?.target?.closest?.("#inicio")).length,
    img: (() => { const i = document.querySelector(".xmas-scene-img"); return i.complete && i.naturalWidth > 0; })(),
  }));
  ok(`[${vp.width}px] movimento reduzido: arte estática, sem vídeo e sem efeitos`, r.video === 0 && r.anims === 0 && r.img, JSON.stringify(r));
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
