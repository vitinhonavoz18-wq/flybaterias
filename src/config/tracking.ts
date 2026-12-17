/**
 * Configuração de rastreamento (Google Tag Manager / GA4 / Google Ads / Meta Pixel).
 *
 * Recomendação: carregue GA4, Google Ads e Meta Pixel DENTRO do Google Tag
 * Manager. Assim o site só precisa do ID do GTM e todas as tags respeitam o
 * Consent Mode v2 configurado aqui.
 */
export const tracking = {
  gtmId: process.env.NEXT_PUBLIC_GTM_ID || "",
  /**
   * Tag do Google instalada direto no site (gtag.js), sem depender do GTM.
   * IDs públicos (aparecem no código de qualquer site), não são segredo.
   * Para desligar: defina NEXT_PUBLIC_GOOGLE_TAG_ID="off" no build.
   */
  googleTagId: process.env.NEXT_PUBLIC_GOOGLE_TAG_ID === "off" ? "" : process.env.NEXT_PUBLIC_GOOGLE_TAG_ID || "AW-18445788791",
  /**
   * Conversões do Google Ads enviadas pela tag direta.
   * "Contato" = clique em WhatsApp ou em "Ligar" (intenção de contato).
   */
  adsConversions: {
    contact: process.env.NEXT_PUBLIC_ADS_CONTACT_SEND_TO || "AW-18445788791/YYQ0CJ_B9csdEPfM0dtE",
  },
  /** Tempo (ms) para ignorar o mesmo evento repetido — evita disparos duplicados. */
  dedupeWindowMs: 1200,
  consentStorageKey: "fly_consent_v1",
  utmStorageKey: "fly_utm_v1",
} as const;
