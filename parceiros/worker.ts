/**
 * Worker do FlyBaterias Parceiros.
 * - Arquivos estáticos: servidos do Cloudflare KV (binding STATIC) com cache na borda.
 *   O mapa caminho→chave é gerado no build (scripts/kv-assets.mjs).
 * - Demais requisições: app Next.js gerado pelo OpenNext.
 * - Cron (1/min): reforço ao agendador do banco (pg_cron) para o motor de distribuição.
 */
// @ts-expect-error — gerado no build (npm run cf:build)
import handler from "./.open-next/worker.js";
// @ts-expect-error — gerado no build (scripts/kv-assets.mjs)
import { assets } from "./.open-next/kv-manifest.mjs";

interface KV { get(key: string, type: "arrayBuffer"): Promise<ArrayBuffer | null>; get<T = unknown>(key: string, type: "json"): Promise<T | null> }
interface Env { STATIC: KV; CRON_SECRET?: string; NEXT_PUBLIC_APP_URL?: string; ASSETS?: { fetch(req: Request | URL | string, init?: RequestInit): Promise<Response> } }
interface Ctx { waitUntil(p: Promise<unknown>): void; passThroughOnException?(): void }
type Entry = [key: string, type: string, immutable: number, hash: string];
const manifest = assets as Record<string, Entry>;

async function serveStatic(request: Request, env: Env, ctx: Ctx | null): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  const path = decodeURIComponent(url.pathname);
  // Cache interno de páginas: acessível só pelo próprio Worker (ctx null = chamada interna via env.ASSETS)
  if (ctx && path.startsWith("/cdn-cgi/")) return null;
  let entry = manifest[path];
  // Arquivo de outra versão (deploy em propagação): consulta o índice por caminho no KV
  if (!entry && path.startsWith("/_next/static/")) {
    const idx = await env.STATIC.get(`p${path}`, "json").catch(() => null) as typeof entry | null;
    if (idx) entry = idx;
  }
  if (!entry) return null;
  const [key, type, immutable, hash] = entry;
  const etag = `"${hash}"`;
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ETag: etag } });
  const cache = (globalThis as unknown as { caches: { default: Cache } }).caches.default;
  const cacheKey = new Request(`https://static.local/${key}`);
  let res = await cache.match(cacheKey);
  if (!res) {
    const body = await env.STATIC.get(key, "arrayBuffer");
    if (!body) return null;
    res = new Response(body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=3600, must-revalidate",
        ETag: etag,
        "X-Content-Type-Options": "nosniff",
      },
    });
    if (ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()));
    else await cache.put(cacheKey, res.clone()).catch(() => {});
  }
  return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
}

const worker = {
  async fetch(request: Request, env: Env, ctx: Ctx) {
    const s = await serveStatic(request, env, ctx);
    if (s) return s;
    // Binding ASSETS compatível (usado pelo OpenNext em casos específicos)
    env.ASSETS ??= { fetch: async (input, init) => (await serveStatic(new Request(input as RequestInfo, init), env, null)) ?? new Response("Not found", { status: 404 }) };
    return handler.fetch(request, env, ctx);
  },
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    if (!env.CRON_SECRET || !env.NEXT_PUBLIC_APP_URL) return;
    ctx.waitUntil(fetch(new URL("/api/cron/tick", env.NEXT_PUBLIC_APP_URL), { method: "POST", headers: { authorization: `Bearer ${env.CRON_SECRET}` } }));
  },
};
export default worker;
