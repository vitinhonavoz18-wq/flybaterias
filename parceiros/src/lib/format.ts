import { TIMEZONE } from "@/lib/env";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** Centavos (inteiro) → "R$ 280,00" */
export const money = (cents: number | string | null | undefined) => (cents == null || cents === "" ? "—" : brl.format(Number(cents) / 100));
/** "280,50" / "280.50" / "R$ 280,50" → 28050 (centavos inteiros, sem erro de ponto flutuante) */
export function parseMoney(input: string): number | null {
  const clean = input.replace(/[^\d,.-]/g, "").trim();
  if (!clean) return null;
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [int, dec = ""] = normalized.replace("-", "").split(".");
  const cents = Number(int) * 100 + Number((dec + "00").slice(0, 2));
  return normalized.startsWith("-") ? -cents : cents;
}
export const centsToInput = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2).replace(".", ","));

const dtf = new Intl.DateTimeFormat("pt-BR", { timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const tf = new Intl.DateTimeFormat("pt-BR", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" });
const df = new Intl.DateTimeFormat("pt-BR", { timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric" });
export const dateTime = (v: string | Date | null | undefined) => (v ? dtf.format(new Date(v)) : "—");
export const time = (v: string | Date | null | undefined) => (v ? tf.format(new Date(v)) : "—");
export const date = (v: string | Date | null | undefined) => (v ? df.format(new Date(v)) : "—");

export function elapsed(from: string | Date, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h${String(m % 60).padStart(2, "0")}` : `${Math.floor(h / 24)}d`;
}
export function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}min ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}
export const percent = (v: number | null | undefined, digits = 0) => (v == null ? "—" : `${(Number(v) * 100).toFixed(digits).replace(".", ",")}%`);
export const onlyDigits = (v: string) => v.replace(/\D/g, "");
export function maskPhone(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 10) return d.replace(/(\d{2})(\d{0,4})(\d{0,4})/, (_, a, b, c) => [a && `(${a}`, a.length === 2 ? ") " : "", b, c && `-${c}`].join(""));
  return d.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3");
}
export const maskCep = (v: string) => onlyDigits(v).slice(0, 8).replace(/(\d{5})(\d{1,3})/, "$1-$2");
export const maskCnpj = (v: string) => onlyDigits(v).slice(0, 14).replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
export const maskCpf = (v: string) => onlyDigits(v).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
export const firstName = (n?: string | null) => (n ?? "").trim().split(/\s+/)[0] || "";
