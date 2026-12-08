import type { MetadataRoute } from "next";
import { execFileSync } from "node:child_process";
import { site } from "@/config/site";
import { indexablePages } from "@/config/seo";

export const dynamic = "force-static";

/**
 * <lastmod> = data REAL da última alteração (commit no Git) dos arquivos da página.
 * Sem histórico do Git disponível, a data é omitida (nunca inventada).
 */
function lastModified(sources: string[]): Date | undefined {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cI", "--", ...sources], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return out ? new Date(out) : undefined;
  } catch {
    return undefined;
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  return indexablePages.map(({ path, sources }) => {
    const lm = lastModified(sources);
    return { url: `${site.url}${path}`, ...(lm ? { lastModified: lm } : {}) };
  });
}
