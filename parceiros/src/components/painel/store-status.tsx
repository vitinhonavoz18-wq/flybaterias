"use client";
import * as React from "react";
import { Power, Timer } from "lucide-react";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useRealtime } from "@/hooks/use-realtime";
import { useServerNow } from "@/hooks/use-server-clock";
import { useToast } from "@/components/ui/toast";
import { countdown } from "@/lib/format";
import { cn, errorMessage } from "@/lib/utils";

export interface Panel {
  server_now: string; status: string; status_reason: string | null; is_online: boolean; is_open_now: boolean;
  cooldown_until: string | null; active_orders: number; max_concurrent_orders: number; available_for_orders: boolean; cooldown_minutes: number;
}
const Ctx = React.createContext<{ panel: Panel | null; reload: () => void }>({ panel: null, reload: () => {} });

/** Situação operacional da loja (calculada pelo SERVIDOR, inclusive o intervalo). */
export function StoreStatusProvider({ children }: { children: React.ReactNode }) {
  const { store } = useStore();
  const [panel, setPanel] = React.useState<Panel | null>(null);
  const reload = React.useCallback(async () => {
    if (!store) return;
    const { data } = await supabase().rpc("store_status_panel", { p_store: store.store_id });
    if (data) setPanel(data as Panel);
  }, [store]);
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const t = setInterval(reload, 30000);
    return () => clearInterval(t);
  }, [reload]);
  useRealtime("store-status", [{ table: "stores", filter: store ? `id=eq.${store.store_id}` : undefined }, { table: "orders", filter: store ? `store_id=eq.${store.store_id}` : undefined }], reload, !!store);
  return <Ctx.Provider value={{ panel, reload }}>{children}</Ctx.Provider>;
}
export const useStorePanel = () => React.useContext(Ctx);

export function CooldownCountdown({ compact }: { compact?: boolean }) {
  const { panel, reload } = useStorePanel();
  const now = useServerNow(panel?.server_now);
  const until = panel?.cooldown_until ? new Date(panel.cooldown_until).getTime() : 0;
  const left = until - now;
  React.useEffect(() => { if (until && left <= 0) reload(); }, [until, left, reload]);
  if (!panel) return null;
  if (left > 0) return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning tabular", compact && "px-2")}>
      <Timer className="size-3.5" />{compact ? countdown(left) : `Próxima oportunidade disponível em ${countdown(left)}`}
    </span>
  );
  if (compact) return null;
  return panel.available_for_orders
    ? <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success"><span className="size-1.5 animate-pulse rounded-full bg-current" />Sua loja está disponível para receber novos pedidos.</span>
    : null;
}

export function OnlineToggle() {
  const { store } = useStore();
  const { panel, reload } = useStorePanel();
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  if (!panel || !store) return null;
  const disabled = panel.status !== "approved" || store.role === "ENTREGADOR";
  async function toggle() {
    setBusy(true);
    const { error } = await supabase().rpc("set_store_online", { p_store: store!.store_id, p_online: !panel!.is_online });
    setBusy(false);
    if (error) return toast.error("Não foi possível alterar", errorMessage(error));
    toast.success(panel!.is_online ? "Loja offline" : "Loja online!", panel!.is_online ? "Você não receberá novos pedidos." : "Você já pode receber pedidos.");
    reload();
  }
  // Pausado = ligada, mas sem receber ofertas agora (intervalo, fora do horário ou capacidade cheia)
  const paused = panel.is_online && !panel.available_for_orders;
  const pauseReason = !paused ? undefined
    : panel.cooldown_until && new Date(panel.cooldown_until) > new Date() ? "Intervalo de rodízio após o último aceite"
    : !panel.is_open_now ? "Fora do horário de funcionamento" : panel.active_orders >= panel.max_concurrent_orders ? "Capacidade de pedidos simultâneos atingida" : "Temporariamente sem receber ofertas";
  return (
    <button onClick={toggle} disabled={disabled || busy} title={disabled ? "Disponível após a aprovação da loja" : pauseReason ? `Pausado: ${pauseReason}. Clique para ficar offline.` : undefined}
      aria-label={panel.is_online ? (paused ? "Pausado" : "Online") : "Offline"}
      className={cn("flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition disabled:opacity-50",
        paused ? "border-warning/40 bg-warning-soft text-warning" : panel.is_online ? "border-success/30 bg-success-soft text-success" : "border-line bg-surface-2 text-muted")}>
      <Power className="size-4" />
      <span className="hidden sm:inline">{panel.is_online ? (paused ? "Pausado" : "Online") : "Offline"}</span>
      <span className={cn("relative h-5 w-9 rounded-full transition", panel.is_online ? "bg-success" : "bg-line")}>
        <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition-all", panel.is_online ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}
