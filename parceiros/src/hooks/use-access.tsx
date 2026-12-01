"use client";
import * as React from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";

export interface StoreAccess { store_id: string; role: "LOJISTA_OWNER" | "LOJISTA_GERENTE" | "LOJISTA_ATENDENTE" | "ENTREGADOR"; name: string; status: string }
export interface Access {
  user_id: string | null;
  staff_role: "SUPER_ADMIN" | "ADMIN_OPERACIONAL" | "ATENDENTE_FLY" | "FINANCEIRO_FLY" | null;
  stores: StoreAccess[];
  driver: { driver_id: string; store_id: string } | null;
}
interface Ctx { user: User | null; profile: { full_name: string; email: string } | null; access: Access | null; loading: boolean; refresh: (opts?: { silent?: boolean }) => Promise<void>; signOut: () => Promise<void> }
const AccessCtx = React.createContext<Ctx>({ user: null, profile: null, access: null, loading: true, refresh: async () => {}, signOut: async () => {} });

/** Quem está logado e quais permissões tem (lidas do BANCO, nunca de metadados editáveis). */
export function AccessProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<Omit<Ctx, "refresh" | "signOut">>({ user: null, profile: null, access: null, loading: true });
  const userIdRef = React.useRef<string | null>(null);
  React.useEffect(() => { userIdRef.current = state.user?.id ?? null; }, [state.user]);
  const refresh = React.useCallback(async (opts?: { silent?: boolean }) => {
    // Marca "carregando" durante a troca de sessão: evita que um layout veja
    // "ninguém logado" por um instante e redirecione para o login (condição de corrida).
    if (!opts?.silent) setState((s) => ({ ...s, loading: true }));
    const sb = supabase();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) { setState({ user: null, profile: null, access: null, loading: false }); return; }
    const [acc, prof] = await Promise.all([sb.rpc("my_access"), sb.from("profiles").select("full_name,email").eq("id", user.id).maybeSingle()]);
    setState({ user, access: (acc.data as Access) ?? null, profile: prof.data ?? { full_name: "", email: user.email ?? "" }, loading: false });
  }, []);
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    const { data: sub } = supabase().auth.onAuthStateChange((ev, session) => {
      if (ev === "SIGNED_OUT") refresh();
      // Só recarrega no login se o usuário mudou (o evento também dispara ao voltar para a aba)
      if (ev === "SIGNED_IN" && session?.user?.id !== userIdRef.current) refresh();
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);
  const signOut = React.useCallback(async () => { await supabase().auth.signOut(); window.location.assign("/entrar"); }, []);
  return <AccessCtx.Provider value={{ ...state, refresh, signOut }}>{children}</AccessCtx.Provider>;
}
export const useAccess = () => React.useContext(AccessCtx);

/** Loja ativa do lojista (permite trocar quando a pessoa tem mais de uma). */
const StoreCtx = React.createContext<{ store: StoreAccess | null; setStoreId: (id: string) => void }>({ store: null, setStoreId: () => {} });
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { access } = useAccess();
  const stores = React.useMemo(() => (access?.stores ?? []).filter((s) => s.role !== "ENTREGADOR"), [access]);
  const [id, setId] = React.useState<string | null>(null);
  React.useEffect(() => {
    try { const saved = localStorage.getItem("flyb.store"); if (saved) setId(saved); } catch { /* sem armazenamento */ }
  }, []);
  const store = stores.find((s) => s.store_id === id) ?? stores[0] ?? null;
  const setStoreId = (v: string) => { setId(v); try { localStorage.setItem("flyb.store", v); } catch { /* ignore */ } };
  return <StoreCtx.Provider value={{ store, setStoreId }}>{children}</StoreCtx.Provider>;
}
export const useStore = () => React.useContext(StoreCtx);

export const can = {
  manageStore: (r?: string) => r === "LOJISTA_OWNER" || r === "LOJISTA_GERENTE",
  owner: (r?: string) => r === "LOJISTA_OWNER",
  ops: (r?: string | null) => r === "SUPER_ADMIN" || r === "ADMIN_OPERACIONAL",
  sales: (r?: string | null) => r === "SUPER_ADMIN" || r === "ADMIN_OPERACIONAL" || r === "ATENDENTE_FLY",
  finance: (r?: string | null) => r === "SUPER_ADMIN" || r === "FINANCEIRO_FLY",
  superAdmin: (r?: string | null) => r === "SUPER_ADMIN",
};
