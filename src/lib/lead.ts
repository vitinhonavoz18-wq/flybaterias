/**
 * ============================================================
 *  FLUXO UNIVERSAL DE ATENDIMENTO PELO WHATSAPP
 * ============================================================
 *  Todos os botões de WhatsApp do site abrem o MESMO popup
 *  (components/lead/LeadDialog), que pede os dados do veículo e
 *  monta uma mensagem estruturada para o atendimento.
 *
 *  Este arquivo concentra a parte "sem tela" do fluxo:
 *   - opções de combustível;
 *   - validação dos campos obrigatórios;
 *   - montagem da mensagem (com a promoção ativa, se houver);
 *   - um estado compartilhado entre o popup e o Assistente
 *     Automotivo lateral (o que o cliente preenche em um aparece
 *     no outro);
 *   - a função que abre o popup a partir de qualquer lugar.
 * ============================================================
 */
import { activeCampaign } from "@/config/campaigns";
import { whatsappUrl } from "@/lib/whatsapp";

export const FUEL_OPTIONS = ["Gasolina", "Etanol", "Flex", "Diesel", "Híbrido", "Elétrico"] as const;
export const NOT_SURE = "Não sei";

export type LeadDraft = {
  make: string;
  model: string;
  year: string;
  fuel: string;
};

export type LeadMode = "whatsapp" | "find";

export type LeadRequest = {
  mode: LeadMode;
  /** De onde veio o clique (para o rastreamento), ex.: "header", "hero". */
  location?: string;
  /** Interesse específico do botão clicado, ex.: "bateria Moura M60GD". */
  context?: string;
};

export const EMPTY_DRAFT: LeadDraft = { make: "", model: "", year: "", fuel: "" };

export type LeadErrors = Partial<Record<keyof LeadDraft, string>>;

/** Campos obrigatórios com mensagens amigáveis. */
export function validateLead(d: LeadDraft): LeadErrors {
  const e: LeadErrors = {};
  if (!d.make.trim()) e.make = "Selecione ou digite a marca do veículo.";
  if (!d.model.trim()) e.model = "Informe o modelo do veículo.";
  if (!d.year) e.year = "Selecione o ano (ou “Não sei”).";
  if (!d.fuel) e.fuel = "Escolha o tipo de combustível.";
  return e;
}

/** Trecho da promoção ativa para a mensagem (vazio fora de campanha). */
function offerSentence() {
  const c = activeCampaign;
  if (!c) return "Gostaria de consultar a bateria compatível, os valores e a entrega e instalação no meu endereço.";
  const offer = c.texts.leadOffer ?? `aproveitar a promoção ${c.name} com ${c.discountPercent}% de desconto`;
  return `Gostaria de consultar a bateria compatível, a entrega e instalação no meu endereço e ${offer}.`;
}

/** Mensagem estruturada enviada ao WhatsApp oficial. */
export function leadMessage(d: LeadDraft, context?: string) {
  const vehicle = [d.make.trim(), d.model.trim()].filter(Boolean).join(" ");
  const lines = [
    "Olá! Vim pelo site da FlyBaterias e gostaria de encontrar uma bateria para meu veículo.",
    "",
    `Veículo: ${vehicle || "-"}`,
    `Ano: ${d.year || "-"}`,
    `Combustível: ${d.fuel || "-"}`,
  ];
  if (context?.trim()) lines.push(`Interesse: ${context.trim()}`);
  lines.push("", offerSentence());
  return lines.join("\n");
}

export const leadWhatsappUrl = (d: LeadDraft, context?: string) => whatsappUrl(leadMessage(d, context));

/* ---------------- estado compartilhado (popup ⇄ assistente) ---------------- */

const STORAGE_KEY = "fly_lead_draft";
let draft: LeadDraft = EMPTY_DRAFT;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    if (saved && typeof saved === "object") draft = { ...EMPTY_DRAFT, ...saved };
  } catch {
    /* sessionStorage indisponível (modo privado antigo): segue sem memória */
  }
}

export const leadStore = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  get(): LeadDraft {
    load();
    return draft;
  },
  getServer(): LeadDraft {
    return EMPTY_DRAFT;
  },
  set(patch: Partial<LeadDraft>) {
    load();
    draft = { ...draft, ...patch };
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      /* ignora */
    }
    listeners.forEach((fn) => fn());
  },
  reset() {
    leadStore.set(EMPTY_DRAFT);
  },
};

/* ---------------- abrir o popup de qualquer lugar ---------------- */

export const LEAD_OPEN_EVENT = "fly:lead-open";

export function openLead(req: LeadRequest) {
  window.dispatchEvent(new CustomEvent<LeadRequest>(LEAD_OPEN_EVENT, { detail: req }));
}
