/** Variáveis públicas (seguras para o navegador). Nunca coloque chaves secretas aqui. */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3200",
  appEnv: (process.env.NEXT_PUBLIC_APP_ENV ?? "development") as "development" | "staging" | "production",
};
export const isConfigured = () => Boolean(env.supabaseUrl && env.supabaseAnonKey);
export const TIMEZONE = "America/Bahia";
