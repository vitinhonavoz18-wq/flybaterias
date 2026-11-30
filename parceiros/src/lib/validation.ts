import { z } from "zod";
import { onlyDigits } from "@/lib/format";

export function isValidCpf(v: string) {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

export function isValidCnpj(v: string) {
  const d = onlyDigits(v);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = w.reduce((acc, wi, i) => acc + Number(d[i]) * wi, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

export const phoneSchema = z.string().transform(onlyDigits).refine((d) => d.length >= 10 && d.length <= 11, "Telefone inválido (DDD + número)");
export const cepSchema = z.string().transform(onlyDigits).refine((d) => d.length === 8, "CEP inválido");

export const accountSchema = z.object({
  full_name: z.string().trim().min(3, "Informe o nome completo").max(160),
  email: z.string().trim().email("E-mail inválido"),
  whatsapp: phoneSchema,
  password: z.string().min(8, "Mínimo de 8 caracteres").regex(/[A-Za-z]/, "Use ao menos uma letra").regex(/\d/, "Use ao menos um número"),
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não conferem" });

export const companySchema = z.object({
  trade_name: z.string().trim().min(2, "Informe o nome fantasia").max(120),
  legal_name: z.string().trim().min(2, "Informe a razão social").max(200),
  cnpj: z.string().refine(isValidCnpj, "CNPJ inválido"),
  state_registration: z.string().max(30).optional().or(z.literal("")),
  phone: phoneSchema,
  cep: cepSchema,
  street: z.string().trim().min(2, "Informe a rua"),
  number: z.string().trim().min(1, "Nº"),
  complement: z.string().optional().or(z.literal("")),
  neighborhood: z.string().trim().min(2, "Informe o bairro"),
  city: z.string().trim().min(2, "Informe a cidade"),
  state: z.string().trim().length(2, "UF"),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const bankSchema = z.object({
  holder_name: z.string().trim().min(3, "Informe o titular"),
  holder_document: z.string().refine((v) => isValidCpf(v) || isValidCnpj(v), "CPF ou CNPJ inválido"),
  bank_name: z.string().trim().min(2, "Informe o banco"),
  agency: z.string().trim().min(1, "Agência"),
  account: z.string().trim().min(2, "Conta"),
  account_type: z.enum(["corrente", "poupanca", "pagamento"]),
  pix_key: z.string().trim().optional().or(z.literal("")),
  pix_key_type: z.enum(["cpf", "cnpj", "email", "telefone", "aleatoria"]).optional(),
});

/** Payloads da API pública */
export const api = {
  availability: z.object({
    battery_id: z.string().uuid(), quantity: z.number().int().min(1).max(10).optional(),
    city: z.string().max(80).optional(), neighborhood: z.string().max(80).optional(), cep: z.string().max(9).optional(),
    lat: z.number().optional(), lng: z.number().optional(),
  }),
  lead: z.object({
    name: z.string().trim().min(2).max(120), phone: z.string().max(32).optional(), vehicle: z.string().max(200).optional(),
    neighborhood: z.string().max(120).optional(), notes: z.string().max(1000).optional(),
    source: z.enum(["google_ads", "organico", "direto", "indicacao", "whatsapp", "site", "instagram", "outro"]).optional(),
    utm_source: z.string().max(120).optional(), utm_medium: z.string().max(120).optional(), utm_campaign: z.string().max(200).optional(),
    utm_term: z.string().max(200).optional(), utm_content: z.string().max(200).optional(), gclid: z.string().max(300).optional(),
    external_ref: z.string().max(120).optional(), idempotency_key: z.string().max(120).optional(),
  }),
  quote: z.object({
    battery_id: z.string().uuid(), lead_id: z.string().uuid().optional(), city: z.string().max(80).optional(),
    neighborhood: z.string().max(80).optional(), cep: z.string().max(9).optional(), lat: z.number().optional(), lng: z.number().optional(),
    vehicle: z.record(z.string(), z.unknown()).optional(), idempotency_key: z.string().max(120).optional(),
  }),
  order: z.object({
    idempotency_key: z.string().min(8).max(120), battery_id: z.string().uuid(), quantity: z.number().int().min(1).max(10).optional(),
    sale_price_cents: z.number().int().positive(), quote_id: z.string().uuid().optional(), lead_id: z.string().uuid().optional(),
    customer_name: z.string().trim().min(2).max(120), customer_phone: z.string().min(10).max(20), customer_email: z.string().email().optional(),
    cep: z.string().max(9).optional(), street: z.string().max(200).optional(), address_number: z.string().max(20).optional(),
    complement: z.string().max(120).optional(), neighborhood: z.string().max(120), city: z.string().max(80), state: z.string().length(2).optional(),
    reference: z.string().max(200).optional(), lat: z.number().optional(), lng: z.number().optional(),
    vehicle_make: z.string().max(60).optional(), vehicle_model: z.string().max(80).optional(), vehicle_year: z.number().int().optional(),
    vehicle_version: z.string().max(80).optional(), vehicle_engine: z.string().max(40).optional(), vehicle_start_stop: z.boolean().optional(),
    payment_method: z.enum(["pix", "cartao", "dinheiro", "link_pagamento", "na_entrega"]).optional(),
    service_mode: z.enum(["entrega_instalacao", "entrega", "retirada"]).optional(), notes: z.string().max(1000).optional(),
    utm_source: z.string().max(120).optional(), utm_medium: z.string().max(120).optional(), utm_campaign: z.string().max(200).optional(), gclid: z.string().max(300).optional(),
  }),
  payment: z.object({
    order_id: z.string().uuid(), amount_cents: z.number().int().positive(), external_id: z.string().min(1).max(200),
    method: z.enum(["pix", "cartao", "dinheiro", "link_pagamento", "na_entrega", "outro"]).optional(), provider: z.string().max(60).optional(),
  }),
};
