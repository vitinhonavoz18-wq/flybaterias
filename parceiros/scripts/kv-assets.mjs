/**
 * Publica os arquivos estáticos (.open-next/assets) no Cloudflare KV com chaves
 * endereçadas pelo conteúdo (a/<sha256>) e gera .open-next/kv-manifest.mjs
 * (caminho → chave, tipo, cache), que é empacotado no Worker.
 *
 * Por que KV e não o "Static Assets" padrão: o envio do Static Assets usa um token
 * temporário (JWT) próprio; em ambientes com proxy que injeta credenciais o upload
 * retorna 401. O KV usa a API normal do Cloudflare e cabe no plano gratuito.
 * Só envia o que ainda não existe → deploys incrementais; versões antigas ficam
 * disponíveis (rollback do Worker continua servindo os arquivos corretos).
 *
 * Requer: CLOUDFLARE_API_TOKEN (Workers KV Storage: Edit). Opcional: CF_ACCOUNT_ID, KV_ASSETS_ID.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ACCOUNT = process.env.CF_ACCOUNT_ID ?? "ba1021373e6d860efc75b69190286dd0";
const NS = process.env.KV_ASSETS_ID ?? "b51034f5da4d4daa9d48514130076fe0";
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const ROOT = ".open-next/assets";
const API = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/storage/kv/namespaces/${NS}`;
const TYPES = {
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".html": "text/html; charset=utf-8",
};

if (!TOKEN) { console.error("CLOUDFLARE_API_TOKEN ausente"); process.exit(1); }
const auth = { Authorization: `Bearer ${TOKEN}` };

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const files = walk(ROOT).filter((f) => !f.endsWith("BUILD_ID"));
const manifest = {};
const entries = [];
for (const f of files) {
  const buf = fs.readFileSync(f);
  const hash = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 32);
  const rel = "/" + path.relative(ROOT, f).split(path.sep).join("/");
  const key = `a/${hash}`;
  const immutable = rel.startsWith("/_next/static/") || rel.startsWith("/fonts/");
  manifest[rel] = [key, TYPES[path.extname(f).toLowerCase()] ?? "application/octet-stream", immutable ? 1 : 0, hash];
  entries.push({ key, buf });
}

const existing = new Set();
let cursor = "";
do {
  const r = await fetch(`${API}/keys?prefix=a/&limit=1000${cursor ? `&cursor=${cursor}` : ""}`, { headers: auth });
  const j = await r.json();
  if (!j.success) { console.error("Falha ao listar chaves:", JSON.stringify(j.errors)); process.exit(1); }
  j.result.forEach((k) => existing.add(k.name));
  cursor = j.result_info?.cursor ?? "";
} while (cursor);

const todo = [...new Map(entries.filter((e) => !existing.has(e.key)).map((e) => [e.key, e])).values()];
for (let i = 0; i < todo.length; i += 50) {
  const batch = todo.slice(i, i + 50).map((e) => ({ key: e.key, value: e.buf.toString("base64"), base64: true }));
  const r = await fetch(`${API}/bulk`, { method: "PUT", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(batch) });
  const j = await r.json();
  if (!j.success) { console.error("Falha no envio:", JSON.stringify(j.errors)); process.exit(1); }
}
fs.writeFileSync(".open-next/kv-manifest.mjs", `// Gerado por scripts/kv-assets.mjs — não editar\nexport const assets = ${JSON.stringify(manifest)};\n`);
const bytes = entries.reduce((s, e) => s + e.buf.length, 0);
console.log(`Arquivos estáticos: ${files.length} (${(bytes / 1024).toFixed(0)} KiB). Enviados agora: ${todo.length}. Já existentes: ${files.length - todo.length}.`);
