"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let client: SupabaseClient | null = null;

/** Cliente do navegador (usa somente a chave pública; a segurança vem do RLS no banco). */
export function supabase(): SupabaseClient {
  if (!client) client = createBrowserClient(env.supabaseUrl || "http://localhost:54321", env.supabaseAnonKey || "anon-key-ausente");
  return client;
}
