// Copia o cache de páginas pré-geradas (.open-next/cache) para os arquivos estáticos,
// no caminho interno lido pelo staticAssetsIncrementalCache — mesmo efeito do
// `opennextjs-cloudflare populateCache` para esse tipo de cache, sem depender de rede.
import fs from "node:fs";
const src = ".open-next/cache", dst = ".open-next/assets/cdn-cgi/_next_cache";
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
const n = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? n(`${d}/${e.name}`) : 1), 0);
console.log(`Cache de páginas: ${n(dst)} arquivos copiados para ${dst}`);
