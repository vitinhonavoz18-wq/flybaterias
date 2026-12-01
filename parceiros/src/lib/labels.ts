/** Rótulos em português para os códigos do sistema. */
export type OrderStatus = "aguardando_distribuicao" | "aguardando_aceite" | "aceito" | "em_preparacao" | "em_deslocamento" | "no_local" | "em_instalacao" | "finalizado" | "cancelado" | "intervencao_manual";

export const ORDER_STATUS: Record<OrderStatus, { label: string; tone: Tone }> = {
  aguardando_distribuicao: { label: "Distribuindo", tone: "info" },
  aguardando_aceite: { label: "Aguardando aceite", tone: "warning" },
  aceito: { label: "Aceito", tone: "info" },
  em_preparacao: { label: "Em preparação", tone: "info" },
  em_deslocamento: { label: "Em deslocamento", tone: "info" },
  no_local: { label: "No local", tone: "info" },
  em_instalacao: { label: "Em instalação", tone: "info" },
  finalizado: { label: "Finalizado", tone: "success" },
  cancelado: { label: "Cancelado", tone: "danger" },
  intervencao_manual: { label: "Intervenção manual", tone: "danger" },
};
export const KANBAN_COLUMNS: { status: OrderStatus; title: string; hint: string }[] = [
  { status: "aguardando_aceite", title: "Novos pedidos", hint: "Aguardando aceitação" },
  { status: "aceito", title: "Aceitos", hint: "Confirmados pela loja" },
  { status: "em_preparacao", title: "Em preparação", hint: "Separação e conferência" },
  { status: "em_deslocamento", title: "Em deslocamento", hint: "A caminho do cliente" },
  { status: "no_local", title: "No local", hint: "Chegou ao endereço" },
  { status: "em_instalacao", title: "Em instalação", hint: "Instalação e testes" },
  { status: "finalizado", title: "Finalizados", hint: "Concluídos hoje" },
];
/** Próxima etapa permitida (espelha app.allowed_transition no banco) */
export function nextSteps(status: OrderStatus, mode: string): OrderStatus[] {
  switch (status) {
    case "aceito": return ["em_preparacao"];
    case "em_preparacao": return mode === "retirada" ? ["finalizado"] : ["em_deslocamento"];
    case "em_deslocamento": return ["no_local"];
    case "no_local": return mode === "entrega" ? ["finalizado"] : ["em_instalacao"];
    case "em_instalacao": return ["finalizado"];
    default: return [];
  }
}
export const STEP_ACTION: Partial<Record<OrderStatus, string>> = {
  em_preparacao: "Iniciar preparação", em_deslocamento: "Saiu para instalação", no_local: "Cheguei no local",
  em_instalacao: "Iniciar instalação", finalizado: "Finalizar pedido",
};

export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "brand";

export const STORE_STATUS: Record<string, { label: string; tone: Tone }> = {
  onboarding: { label: "Cadastro em andamento", tone: "neutral" },
  pending_approval: { label: "Aguardando aprovação", tone: "warning" },
  changes_requested: { label: "Correções solicitadas", tone: "warning" },
  approved: { label: "Aprovada", tone: "success" },
  rejected: { label: "Rejeitada", tone: "danger" },
  suspended: { label: "Suspensa", tone: "danger" },
  blocked: { label: "Bloqueada", tone: "danger" },
};

export const PAYOUT_STATUS: Record<string, { label: string; tone: Tone }> = {
  aguardando_conclusao: { label: "Aguardando conclusão", tone: "neutral" },
  aguardando_validacao: { label: "Aguardando validação", tone: "warning" },
  repasse_pendente: { label: "Repasse pendente", tone: "warning" },
  repasse_programado: { label: "Repasse programado", tone: "info" },
  repasse_realizado: { label: "Repasse realizado", tone: "success" },
  em_contestacao: { label: "Em contestação", tone: "danger" },
  estornado: { label: "Estornado", tone: "danger" },
};

export const REASONS: Record<string, string> = {
  loja_onboarding: "Cadastro incompleto", loja_pending_approval: "Não aprovada", loja_changes_requested: "Correções pendentes",
  loja_rejected: "Rejeitada", loja_suspended: "Suspensa", loja_blocked: "Bloqueada",
  bloqueio_administrativo: "Bloqueio administrativo", offline: "Offline", fora_do_horario: "Fora do horário",
  produto_inativo: "Produto inativo", sem_estoque: "Sem estoque", preco_invalido: "Preço inválido", fora_da_area: "Fora da área",
  sem_capacidade: "Sem capacidade", oferta_em_andamento: "Já com oferta aberta", ja_ofertado: "Já recebeu este pedido",
  margem_insuficiente: "Margem insuficiente", em_intervalo: "Em intervalo",
};

export const SERVICE_MODE: Record<string, string> = { entrega_instalacao: "Entrega + instalação", entrega: "Somente entrega", retirada: "Retirada na loja" };
export const PAYMENT_METHOD: Record<string, string> = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro", link_pagamento: "Link de pagamento", na_entrega: "Cobrança na entrega", outro: "Outro" };
export const TECHNOLOGY: Record<string, string> = { convencional: "Convencional", efb: "EFB", agm: "AGM", gel: "Gel", litio: "Lítio" };
export const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: "Super Admin", ADMIN_OPERACIONAL: "Admin operacional", ATENDENTE_FLY: "Atendente FlyBaterias", FINANCEIRO_FLY: "Financeiro FlyBaterias",
  LOJISTA_OWNER: "Proprietário", LOJISTA_GERENTE: "Gerente", LOJISTA_ATENDENTE: "Atendente", ENTREGADOR: "Entregador",
};
export const LEAD_STAGES = [
  { id: "novo_contato", label: "Novo contato" }, { id: "em_atendimento", label: "Em atendimento" },
  { id: "orcamento_enviado", label: "Orçamento enviado" }, { id: "aguardando_resposta", label: "Aguardando resposta" },
  { id: "venda_confirmada", label: "Venda confirmada" }, { id: "venda_perdida", label: "Venda perdida" },
] as const;
export const LEAD_SOURCES: Record<string, string> = { google_ads: "Google Ads", organico: "Orgânico", direto: "Atendimento direto", indicacao: "Indicação", whatsapp: "WhatsApp", site: "Site", instagram: "Instagram", outro: "Outro" };
export const INCIDENT_KINDS: Record<string, string> = {
  garantia: "Garantia", produto_incompativel: "Produto incompatível", defeito: "Defeito na bateria", problema_instalacao: "Problema de instalação",
  atraso: "Atraso na entrega", reclamacao: "Reclamação", cancelamento: "Cancelamento", devolucao: "Devolução", estorno: "Estorno",
};
export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
