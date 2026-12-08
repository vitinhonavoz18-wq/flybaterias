/**
 * Verificação técnica de SEO (renderiza as páginas no Chrome headless).
 * Uso: node scripts/seo-check.mjs [baseUrl]   (padrão: http://localhost:4191)
 *  - title/description únicos e com tamanho adequado; 1 H1; hierarquia de headings
 *  - canonical absoluto HTTPS igual à URL do sitemap; Open Graph e Twitter Cards
 *  - JSON-LD válido (sintaxe + campos esperados, sem avaliações)
 *  - sitemap.xml válido; todas as URLs respondem 200 e são indexáveis
 *  - robots.txt: Googlebot pode rastrear páginas, CSS, JS e imagens; diretiva Sitemap
 *  - imagens com atributo alt; links internos e imagens sem erro (404)
 */
import { chromium } from "./pw.mjs";

const BASE = (process.argv[2] || "http://localhost:4191").replace(/\/$/, "");
const CANON = "https://flybaterias.conectfly.com.br";
let fails = 0;
const ok = (n, c, d = "") => {
  if (!c) fails++;
  console.log(`${c ? "✔" : "✘"} ${n}${d ? " — " + d : ""}`);
};
const get = async (p) => {
  const r = await fetch(BASE + p, { redirect: "manual" });
  return { status: r.status, text: await r.text(), headers: r.headers };
};

/* ---------- robots.txt ---------- */
const robots = await get("/robots.txt");
ok("robots.txt responde 200", robots.status === 200);
function robotsAllows(txt, agent, path) {
  // RFC 9309: grupos do agente mais específico; sem grupo próprio usa "*". Regra mais longa vence; Allow vence empate.
  const lines = txt.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  const groups = [];
  let cur = null;
  let lastWasUA = false;
  for (const l of lines) {
    const [k, ...rest] = l.split(":");
    const key = k.trim().toLowerCase();
    const val = rest.join(":").trim();
    if (key === "user-agent") {
      if (!lastWasUA) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(val.toLowerCase());
      lastWasUA = true;
    } else {
      lastWasUA = false;
      if (cur && (key === "allow" || key === "disallow")) cur.rules.push({ allow: key === "allow", path: val });
    }
  }
  const a = agent.toLowerCase();
  let matched = groups.filter((g) => g.agents.some((x) => x !== "*" && a.startsWith(x)));
  if (!matched.length) matched = groups.filter((g) => g.agents.includes("*"));
  const rules = matched.flatMap((g) => g.rules).filter((r) => r.path && path.startsWith(r.path.replace(/\*$/, "")));
  if (!rules.length) return true;
  rules.sort((x, y) => y.path.length - x.path.length || (y.allow ? 1 : 0) - (x.allow ? 1 : 0));
  return rules[0].allow;
}
const sitemapLines = robots.text.match(/^sitemap:\s*(\S+)/gim) || [];
ok("robots.txt tem a diretiva Sitemap correta", sitemapLines.some((l) => l.includes(`${CANON}/sitemap.xml`)), sitemapLines.join(" | "));

/* ---------- sitemap.xml ---------- */
const sm = await get("/sitemap.xml");
ok("sitemap.xml responde 200", sm.status === 200);
ok("sitemap.xml com namespace correto", sm.text.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'));
const locs = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const lastmods = [...sm.text.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
ok("sitemap: URLs absolutas no domínio HTTPS oficial", locs.length > 0 && locs.every((u) => u.startsWith(CANON + "/")), `${locs.length} URLs`);
ok("sitemap: sem URLs repetidas", new Set(locs).size === locs.length);
ok("sitemap: lastmod em formato W3C e não futuro", lastmods.every((d) => !isNaN(Date.parse(d)) && Date.parse(d) <= Date.now() + 60_000), lastmods.join(", "));

/* ---------- páginas ---------- */
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", ...(process.env.SEO_IGNORE_TLS ? ["--ignore-certificate-errors"] : [])] });
const titles = new Map();
const descs = new Map();
const internal = new Set();
for (const loc of locs) {
  const path = loc.slice(CANON.length);
  for (const [ua, p] of [["Googlebot", path], ["Googlebot-Image", "/renders/battery-hero.webp"], ["Googlebot", "/_next/static/chunks/x.js"], ["Googlebot", "/_next/static/chunks/x.css"]])
    if (!robotsAllows(robots.text, ua, p)) ok(`robots bloqueia ${ua} em ${p}`, false);
  const page = await browser.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const resp = await page.goto(BASE + path, { waitUntil: "networkidle" });
  const info = await page.evaluate(() => {
    const meta = (sel) => document.querySelector(sel)?.getAttribute("content") || "";
    const heads = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => +h.tagName[1]);
    let skip = false;
    for (let i = 1; i < heads.length; i++) if (heads[i] - heads[i - 1] > 1) skip = true;
    return {
      title: document.title,
      desc: meta('meta[name="description"]'),
      robots: [...document.querySelectorAll('meta[name="robots"]')].map((m) => m.content).join(" | "),
      canonical: document.querySelector('link[rel="canonical"]')?.href || "",
      h1: [...document.querySelectorAll("h1")].map((h) => h.textContent.replace(/\s+/g, " ").trim()),
      skip,
      og: ["og:title", "og:description", "og:type", "og:url", "og:site_name", "og:image", "og:locale"].map((k) => [k, meta(`meta[property="${k}"]`)]),
      tw: ["twitter:card", "twitter:title", "twitter:description", "twitter:image"].map((k) => [k, meta(`meta[name="${k}"]`)]),
      keywords: !!document.querySelector('meta[name="keywords"]'),
      noAlt: [...document.querySelectorAll("img")].filter((i) => !i.hasAttribute("alt")).map((i) => i.src),
      jsonld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent),
      links: [...document.querySelectorAll("a[href]")].map((a) => a.href),
      imgs: [...document.querySelectorAll("img")].map((i) => i.currentSrc || i.src),
      brokenImgs: [...document.querySelectorAll("img")].filter((i) => i.complete && i.naturalWidth === 0 && i.loading !== "lazy").map((i) => i.src),
    };
  });
  const tag = `[${path}]`;
  ok(`${tag} responde 200 e indexável`, resp.status() === 200 && !/noindex/i.test(info.robots), info.robots);
  ok(`${tag} title (15–65)`, info.title.length >= 15 && info.title.length <= 65, `${info.title.length}: ${info.title}`);
  ok(`${tag} meta description (70–160)`, info.desc.length >= 70 && info.desc.length <= 160, `${info.desc.length} caracteres`);
  ok(`${tag} canonical = URL do sitemap`, info.canonical === loc, info.canonical);
  ok(`${tag} exatamente 1 H1`, info.h1.length === 1, info.h1.join(" / "));
  ok(`${tag} headings sem saltos de nível`, !info.skip);
  ok(`${tag} Open Graph completo`, info.og.every(([, v]) => v), info.og.filter(([, v]) => !v).map(([k]) => k).join(","));
  ok(`${tag} og:url = canonical`, info.og.find(([k]) => k === "og:url")[1] === loc);
  ok(`${tag} Twitter Card completo`, info.tw.every(([, v]) => v));
  ok(`${tag} sem meta keywords`, !info.keywords);
  ok(`${tag} todas as imagens têm atributo alt`, info.noAlt.length === 0, info.noAlt.join(", "));
  ok(`${tag} sem erros no console`, errors.length === 0, errors.slice(0, 2).join(" | "));
  titles.set(info.title, (titles.get(info.title) || 0) + 1);
  descs.set(info.desc, (descs.get(info.desc) || 0) + 1);
  // JSON-LD: nós com o mesmo @id são o mesmo item (o Google os combina)
  const nodes = [];
  for (const raw of info.jsonld) {
    let data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      ok(`${tag} JSON-LD com sintaxe válida`, false, e.message);
      continue;
    }
    const items = Array.isArray(data) ? data : [data];
    ok(`${tag} JSON-LD válido (${items.map((i) => i["@type"]).join(", ")})`, items.every((i) => i["@context"] === "https://schema.org" && i["@type"]));
    nodes.push(...items);
  }
  const byId = new Map();
  for (const n of nodes.filter((i) => i["@type"] === "AutoPartsStore")) byId.set(n["@id"] || Math.random(), { ...(byId.get(n["@id"]) || {}), ...n });
  for (const biz of byId.values()) {
    ok(`${tag} AutoPartsStore: nome, URL, logo, telefone, área atendida`, biz.name && [CANON, CANON + "/"].includes(biz.url) && biz.logo && biz.telephone && biz.areaServed, JSON.stringify({ url: biz.url, tel: biz.telephone }));
  }
  if (info.jsonld.length) ok(`${tag} sem avaliações/nota (aggregateRating/review)`, !info.jsonld.some((r) => r.includes("aggregateRating") || r.includes('"review"')));
  for (const l of info.links) if (l.startsWith(BASE) || l.startsWith(CANON)) internal.add(l.replace(CANON, BASE).split("#")[0]);
  for (const i of info.imgs) if (i.startsWith(BASE)) internal.add(i);
  ok(`${tag} imagens carregadas sem erro`, info.brokenImgs.length === 0, info.brokenImgs.join(", "));
  await page.close();
}
ok("titles únicos entre as páginas", [...titles.values()].every((n) => n === 1));
ok("descriptions únicas entre as páginas", [...descs.values()].every((n) => n === 1));

/* ---------- links internos e imagens ---------- */
const broken = [];
for (const u of internal) {
  const r = await fetch(u, { redirect: "follow" });
  if (r.status >= 400) broken.push(`${r.status} ${u}`);
}
ok("links internos e imagens sem erro", broken.length === 0, `${internal.size} verificados ${broken.join(" ")}`);

/* ---------- og:image ---------- */
for (const img of ["/og-image.jpg"]) {
  const r = await fetch(BASE + img);
  ok(`og:image ${img} acessível (image/jpeg)`, r.status === 200 && (r.headers.get("content-type") || "").includes("image/jpeg"));
}

await browser.close();
console.log(fails ? `\n${fails} problema(s) encontrado(s).` : "\nSEO técnico: todas as verificações passaram.");
process.exit(fails ? 1 : 0);
