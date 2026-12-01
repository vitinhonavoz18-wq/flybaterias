import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Páginas pré-geradas no build (HTML + RSC) são lidas do cache em vez de renderizadas a cada acesso.
// O cache é somente leitura (o app não usa revalidação/ISR) e fica no KV junto com os arquivos estáticos
// (o Worker expõe o KV como `env.ASSETS`). Reduz bastante o tempo de CPU por requisição.
export default defineCloudflareConfig({ incrementalCache: staticAssetsIncrementalCache });
