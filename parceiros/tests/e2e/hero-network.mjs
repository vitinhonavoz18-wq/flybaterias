/**
 * Testes do hero animado (AnimatedPartnerNetwork).
 * Uso: E2E_BASE=http://localhost:3000 node tests/e2e/hero-network.mjs
 */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.E2E_BASE ?? "http://localhost:3000";
const results = [];
const test = async (name, fn) => {
  try { const extra = await fn(); results.push(["✔", name, extra ?? ""]); }
  catch (e) { results.push(["✘", name, e.message.split("\n")[0]]); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(BASE + "/", { waitUntil: "networkidle" });

await test("Imagem AVIF/WebP carregada com prioridade e espaço reservado (sem layout shift)", async () => {
  const r = await page.evaluate(() => {
    const img = document.querySelector(".apn-img");
    return { done: img.complete && img.naturalWidth > 0, src: img.currentSrc, prio: img.getAttribute("fetchpriority"), w: img.naturalWidth };
  });
  assert(r.done, "imagem não carregou");
  assert(/partner-network-\d+\.(avif|webp)$/.test(r.src), `formato inesperado: ${r.src}`);
  assert(r.prio === "high", "sem fetchpriority=high");
  const cls = await page.evaluate(() => new Promise((res) => {
    let v = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) v += e.value; }).observe({ type: "layout-shift", buffered: true });
    setTimeout(() => res(v), 800);
  }));
  assert(cls < 0.02, `CLS ${cls}`);
  return `${r.src.split("/").pop()} · CLS ${cls.toFixed(4)}`;
});

await test("Textos, headline e botões do hero preservados", async () => {
  await page.getByRole("heading", { level: 1, name: /Sua loja vende baterias/ }).waitFor();
  assert(await page.getByRole("link", { name: /Quero ser parceiro/ }).first().isVisible(), "CTA principal");
  assert(await page.getByRole("link", { name: "Cadastrar minha loja" }).first().isVisible(), "CTA secundário");
  assert(!(await page.getByText("Painel do parceiro").count()), "card antigo ainda presente");
});

await test("Cada pulso nasce na central e chega ao fim da linha do seu estabelecimento", async () => {
  const r = await page.evaluate(() => {
    const svg = document.querySelector(".apn-fx");
    svg.pauseAnimations();
    const out = [];
    for (const g of svg.querySelectorAll("[data-pulse]")) {
      const id = g.getAttribute("data-pulse");
      const route = svg.querySelector(`[data-route="${id}"]`);
      const anim = g.querySelector("animateMotion");
      const dur = parseFloat(anim.getAttribute("dur")), begin = parseFloat(anim.getAttribute("begin"));
      const arrive = parseFloat(anim.getAttribute("keyTimes").split(";")[1]);
      const glow = anim.parentElement;
      const pos = (t) => {
        svg.setCurrentTime(t);
        const b = glow.getBoundingClientRect(), m = svg.getScreenCTM().inverse();
        const p = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(m);
        return [p.x, p.y];
      };
      const start = route.getPointAtLength(0), end = route.getPointAtLength(route.getTotalLength());
      const s = pos(begin + 0.0001), e = pos(begin + dur * arrive - 0.0001), mid = pos(begin + dur * arrive / 2);
      const midOnPath = (() => { let best = 1e9; const L = route.getTotalLength(); for (let i = 0; i <= 200; i++) { const q = route.getPointAtLength((L * i) / 200); best = Math.min(best, Math.hypot(q.x - mid[0], q.y - mid[1])); } return best; })();
      out.push({ id, startErr: Math.hypot(s[0] - start.x, s[1] - start.y), endErr: Math.hypot(e[0] - end.x, e[1] - end.y), midOnPath, begin, dur });
    }
    svg.unpauseAnimations();
    return out;
  });
  assert(r.length === 5, `esperava 5 rotas, veio ${r.length}`);
  for (const x of r) assert(x.startErr < 3 && x.endErr < 3 && x.midOnPath < 2, `${x.id}: início ${x.startErr.toFixed(1)} fim ${x.endErr.toFixed(1)} meio ${x.midOnPath.toFixed(1)}`);
  const begins = new Set(r.map((x) => x.begin)), durs = new Set(r.map((x) => x.dur));
  assert(begins.size === 5 && durs.size >= 4, "estabelecimentos deveriam receber em momentos diferentes");
  return r.map((x) => `${x.id} ${x.dur}s`).join(", ");
});

await test("Reação luminosa no marcador coincide com a chegada do pulso", async () => {
  const ok = await page.evaluate(() => {
    const svg = document.querySelector(".apn-fx");
    const g = svg.querySelector('[data-pulse="auto-center"]');
    const motion = g.querySelector("animateMotion");
    const ring = g.querySelector("ellipse.apn-ring-strong");
    const begin = parseFloat(motion.getAttribute("begin")), dur = parseFloat(motion.getAttribute("dur"));
    const arrive = parseFloat(motion.getAttribute("keyTimes").split(";")[1]);
    svg.pauseAnimations();
    const op = (t) => { svg.setCurrentTime(t); return parseFloat(getComputedStyle(ring).opacity) || +ring.getAttribute("opacity") || ring.opacity?.animVal?.value; };
    const val = (t) => { svg.setCurrentTime(t); return ring.rx.animVal.value; };
    const before = val(begin + dur * arrive - 0.05), after = val(begin + dur * arrive + 0.35);
    svg.unpauseAnimations();
    return { before, after };
  });
  assert(ok.after > ok.before + 15, `anel não expandiu (${ok.before} → ${ok.after})`);
});

await test("Animação pausa fora da área visível e retoma ao voltar", async () => {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(400);
  const paused = await page.evaluate(() => document.querySelector(".apn-fx").animationsPaused());
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  const resumed = !(await page.evaluate(() => document.querySelector(".apn-fx").animationsPaused()));
  assert(paused && resumed, `pausado=${paused} retomado=${resumed}`);
});

await test("Fluidez com CPU 4× mais lenta (aparelho modesto)", async () => {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const r = await page.evaluate(() => new Promise((res) => {
    const frames = []; let last = performance.now(); const t0 = last;
    const loop = (t) => { frames.push(t - last); last = t; if (t - t0 < 3000) requestAnimationFrame(loop); else res(frames); };
    requestAnimationFrame(loop);
  }));
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  const fps = r.length / 3, jank = r.filter((d) => d > 50).length;
  assert(fps >= 40, `FPS ${fps.toFixed(0)}`);
  return `${fps.toFixed(0)} fps, ${jank} quadros > 50 ms`;
});

await test("Celular: sem rolagem lateral, cidade abaixo dos botões e pulsos ativos", async () => {
  const m = await browser.newContext({ ...devices["iPhone 13"] }); const p = await m.newPage();
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  const r = await p.evaluate(() => {
    const cta = [...document.querySelectorAll("a")].find((a) => a.textContent.includes("Cadastrar minha loja")).getBoundingClientRect();
    const fig = document.querySelector(".apn").getBoundingClientRect();
    return { over: document.documentElement.scrollWidth - innerWidth, below: fig.top > cta.bottom, w: fig.width, fx: getComputedStyle(document.querySelector(".apn-fx")).display };
  });
  await m.close();
  assert(r.over <= 1, `transborda ${r.over}px`);
  assert(r.below, "cidade deveria vir depois dos botões");
  assert(r.fx !== "none", "camada animada oculta");
  return `largura da cidade ${Math.round(r.w)}px`;
});

await test("Reduzir movimento: somente a ilustração estática", async () => {
  const m = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } }); const p = await m.newPage();
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  const r = await p.evaluate(() => ({ fx: getComputedStyle(document.querySelector(".apn-fx")).display, img: document.querySelector(".apn-img").naturalWidth, paused: document.querySelector(".apn-fx").animationsPaused() }));
  await m.close();
  assert(r.fx === "none" && r.img > 0 && r.paused, JSON.stringify(r));
});

await test("Sem erros de JavaScript", async () => { assert(!errors.length, errors.slice(0, 2).join(" | ")); });

await browser.close();
for (const r of results) console.log(r.join(" | "));
const failed = results.filter((r) => r[0] !== "✔").length;
console.log(`\n${results.length - failed}/${results.length} verificações do hero aprovadas`);
process.exit(failed ? 1 : 0);
