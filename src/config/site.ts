/**
 * ============================================================
 *  CONFIGURAÇÃO CENTRAL DA FLYBATERIAS
 * ============================================================
 *  Todos os dados comerciais do site ficam AQUI.
 *  Para trocar telefone, WhatsApp, horários, serviços ou redes
 *  sociais, edite somente este arquivo — o site inteiro se atualiza.
 *
 *  ⚠️  Itens marcados com "PENDENTE" precisam ser confirmados pela
 *      empresa antes da publicação oficial. Nada aqui deve ser
 *      inventado: se uma informação não for confirmada, deixe como
 *      `null` / `false` e o site simplesmente não a exibe.
 * ============================================================
 */

export const site = {
  name: "FlyBaterias",
  legalName: "FlyBaterias", // PENDENTE: razão social para Política de Privacidade
  cnpj: null as string | null, // PENDENTE
  slogan: "Energia que acompanha você.",
  description:
    "Baterias automotivas em Salvador e Região Metropolitana, com entrega e instalação. Atendimento especializado pelo WhatsApp para encontrar a bateria certa para o seu veículo.",

  /** Endereço oficial do site. Defina NEXT_PUBLIC_SITE_URL no ambiente de produção. */
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://flybaterias.conectfly.com.br").replace(/\/$/, ""),

  contact: {
    /** WhatsApp oficial (somente dígitos, com DDI + DDD). Todas as CTAs de contato usam este número. */
    whatsapp: "5571996477596",
    /** Telefone oficial (mesmo número do WhatsApp). */
    phone: "+5571996477596",
    phoneDisplay: "(71) 99647-7596",
    /** Enquanto `true`, o site avisa no console que os contatos são provisórios. */
    isPlaceholder: false as boolean,
    email: null as string | null, // PENDENTE
  },

  /** Endereço físico. Deixe `null` se a empresa não atende em loja. */
  address: null as null | {
    street: string;
    district: string;
    city: string;
    state: string;
    postalCode: string;
    lat?: number;
    lng?: number;
  },

  region: {
    city: "Salvador",
    state: "BA",
    label: "Salvador e Região Metropolitana",
    /** Forma curta para espaços pequenos (selos, botões). */
    short: "Salvador e RMS",
    /**
     * PENDENTE: bairros/municípios com atendimento CONFIRMADO.
     * Enquanto vazio, o site não lista locais — apenas convida o
     * cliente a consultar pelo WhatsApp.
     */
    confirmedAreas: [] as string[],
  },

  /**
   * PENDENTE: horários reais. Exemplo de preenchimento:
   * [{ days: "Segunda a sexta", hours: "8h às 18h" }, { days: "Sábado", hours: "8h às 12h" }]
   */
  hours: [] as { days: string; hours: string }[],

  /**
   * Serviços. Ficam DESATIVADOS até a empresa confirmar.
   * Quando `true`, aparecem automaticamente em diferenciais, FAQ e SEO.
   */
  services: {
    delivery: true as boolean, // Confirmado: entrega em Salvador e RMS
    onSiteInstallation: true as boolean, // Confirmado: instalação em Salvador e RMS
    batteryTest: false as boolean, // PENDENTE: "Teste gratuito de bateria"
  },

  /** PENDENTE: formas de pagamento confirmadas (ex.: ["Pix", "Cartão de crédito", "Dinheiro"]). */
  paymentMethods: [] as string[],

  /** PENDENTE: política de garantia (texto curto). Enquanto null, usa "conforme o fabricante". */
  warrantyNote: null as string | null,

  social: {
    instagram: "https://www.instagram.com/flybaterias/", // PENDENTE: confirmar perfil
    /** Só entra nos dados estruturados (sameAs) quando o perfil for confirmado como oficial. */
    instagramVerified: false as boolean,
    facebook: null as string | null,
    googleBusiness: null as string | null, // link do Perfil da Empresa no Google
  },

  developer: {
    name: "Conectfly",
    url: "https://conectfly.com.br",
  },
} as const;

export type Site = typeof site;
