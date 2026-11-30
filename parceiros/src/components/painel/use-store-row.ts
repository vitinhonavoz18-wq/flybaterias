"use client";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";

/** Linha completa da loja ativa (para formulários de configuração). */
export function useStoreRow() {
  const { store } = useStore();
  return useData(async () => must(await supabase().from("stores").select("*").eq("id", store!.store_id).single()) as any, [store?.store_id]);
}
