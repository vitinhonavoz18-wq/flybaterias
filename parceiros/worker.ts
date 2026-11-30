/**
 * Worker do Cloudflare: entrega o app Next.js (gerado pelo OpenNext) e,
 * a cada minuto, aciona o processador do motor de distribuição como reforço
 * ao agendador do próprio banco (pg_cron). Ver docs/DEPLOY.md.
 */
// @ts-expect-error — arquivo gerado no build (npm run cf:build)
import handler from "./.open-next/worker.js";

interface Env { CRON_SECRET?: string; NEXT_PUBLIC_APP_URL?: string }

const worker = {
  fetch: handler.fetch,
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    if (!env.CRON_SECRET || !env.NEXT_PUBLIC_APP_URL) return;
    ctx.waitUntil(
      fetch(new URL("/api/cron/tick", env.NEXT_PUBLIC_APP_URL), {
        method: "POST",
        headers: { authorization: `Bearer ${env.CRON_SECRET}` },
      }),
    );
  },
};
export default worker;
