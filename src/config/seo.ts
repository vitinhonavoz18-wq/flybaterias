/**
 * SEO — textos e páginas indexáveis do site.
 * Title: até ~60 caracteres. Description: até ~155 caracteres.
 */
import { activeCampaign } from "@/config/campaigns";

const c = activeCampaign;

/** Página inicial (as demais páginas definem title/description no próprio arquivo). */
export const homeSeo = {
  title: c?.texts.seoTitle ?? "Baterias Automotivas em Salvador com Entrega e Instalação | FlyBaterias",
  description:
    c?.texts.seoDescription ??
    "Baterias automotivas em Salvador e Região Metropolitana com entrega e instalação. Troca de bateria no local e orçamento rápido pelo WhatsApp.",
};

/**
 * Páginas públicas e indexáveis (usadas no sitemap.xml).
 * `sources`: arquivos cuja última alteração (data do commit no Git) vira o <lastmod>.
 * Não inclua páginas que não existem, 404, laboratórios de desenvolvimento ou áreas privadas.
 */
export const indexablePages: { path: string; sources: string[] }[] = [
  { path: "/", sources: ["src/app/page.tsx", "src/components/sections", "src/components/campaign", "src/config"] },
  { path: "/politica-de-privacidade/", sources: ["src/app/politica-de-privacidade"] },
  { path: "/termos-de-uso/", sources: ["src/app/termos-de-uso"] },
];
