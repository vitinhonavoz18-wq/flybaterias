import type { MetadataRoute } from "next";
import { site } from "@/config/site";

export const dynamic = "force-static";

/**
 * Regras do site. O Cloudflare (zona conectfly.com.br) acrescenta ANTES destas
 * linhas um bloco gerenciado ("Cloudflare Managed content") que bloqueia robôs de
 * treinamento de IA — ele não é controlado por este arquivo e deve ser preservado.
 * Nada aqui bloqueia CSS, JavaScript ou imagens.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/" }],
    sitemap: `${site.url}/sitemap.xml`,
  };
}
