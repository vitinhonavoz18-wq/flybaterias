"use client";
import * as React from "react";
import { BellRing, Car, MapPin, Battery, Clock3, Wallet, Truck, Volume2 } from "lucide-react";
import { Button, Modal, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useRealtime } from "@/hooks/use-realtime";
import { useServerNow } from "@/hooks/use-server-clock";
import { useStorePanel } from "@/components/painel/store-status";
import { money, countdown } from "@/lib/format";
import { PAYMENT_METHOD, SERVICE_MODE, TECHNOLOGY } from "@/lib/labels";
import { playAlert, browserNotify, unlockAudio } from "@/lib/sound";
import { errorMessage, cn } from "@/lib/utils";

interface Offer {
  offer_id: string; order_number: number; offered_at: string; expires_at: string; server_now: string;
  vehicle: { make?: string; model?: string; year?: number; version?: string; engine?: string; start_stop?: boolean };
  product: { brand: string; model: string; sku: string; ampere_hours: number; technology: string; polarity?: string | null };
  quantity: number; neighborhood: string | null; city: string; distance_km: number | null; payout_cents: number; travel_fee_cents: number;
  service_mode: string; requested_deadline: string | null; priority: string; payment_method: string; amount_to_collect_cents: number | null; manual: boolean;
  sale_price_cents: number | null; commission_cents: number | null; net_cents: number; notes: string | null;
}

/**
 * Fica ativo em TODAS as telas do painel: busca ofertas (realtime + verificação periódica,
 * para não depender só da conexão ao vivo) e mostra o modal de aceite com alerta sonoro.
 */
export function OfferWatcher() {
  const { store } = useStore();
  const { reload: reloadPanel } = useStorePanel();
  const toast = useToast();
  const [offers, setOffers] = React.useState<Offer[]>([]);
  const seen = React.useRef<Set<string>>(new Set());
  const [rejecting, setRejecting] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState<"accept" | "reject" | null>(null);
  const canAct = store && store.role !== "ENTREGADOR";

  const load = React.useCallback(async () => {
    if (!canAct) return;
    const { data, error } = await supabase().rpc("my_offers", { p_store: store!.store_id });
    if (error) return;
    const list = (data as Offer[]) ?? [];
    const fresh = list.filter((o) => !seen.current.has(o.offer_id));
    fresh.forEach((o) => seen.current.add(o.offer_id));
    if (fresh.length) { playAlert(); browserNotify("Novo pedido FlyBaterias!", `${fresh[0].product.brand} ${fresh[0].product.model} · ${money(fresh[0].payout_cents + fresh[0].travel_fee_cents)}`); }
    setOffers(list);
  }, [canAct, store]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, 8000);
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    return () => { clearInterval(t); window.removeEventListener("pointerdown", unlock); };
  }, [load]);
  useRealtime("offers", [{ table: "order_offers", filter: store ? `store_id=eq.${store.store_id}` : undefined }], load, !!canAct);

  const offer = offers[0];
  const now = useServerNow(offer?.server_now, 250);
  const left = offer ? new Date(offer.expires_at).getTime() - now : 0;
  const total = offer ? new Date(offer.expires_at).getTime() - new Date(offer.offered_at).getTime() : 1;
  React.useEffect(() => { if (offer && left <= -1500) load(); }, [offer, left, load]);

  async function accept() {
    if (!offer) return;
    setBusy("accept");
    const { error } = await supabase().rpc("accept_offer", { p_offer: offer.offer_id });
    setBusy(null);
    if (error) { toast.error("Não foi possível aceitar", errorMessage(error)); return load(); }
    toast.success(`Pedido #${offer.order_number} aceito!`, "Os dados do cliente já estão liberados no pedido.");
    setOffers((s) => s.slice(1));
    reloadPanel();
    window.dispatchEvent(new Event("flyb:orders-changed"));
  }
  async function reject() {
    if (!offer) return;
    setBusy("reject");
    const { error } = await supabase().rpc("reject_offer", { p_offer: offer.offer_id, p_reason: reason || null });
    setBusy(null);
    if (error) { toast.error("Não foi possível recusar", errorMessage(error)); return load(); }
    toast.info(`Pedido #${offer.order_number} recusado`, "Ele foi encaminhado para outro parceiro.");
    setRejecting(false); setReason("");
    setOffers((s) => s.slice(1));
  }

  if (!offer) return null;
  const v = offer.vehicle;
  const pct = Math.max(0, Math.min(100, (left / total) * 100));
  const urgent = left < 15000;
  return (
    <Modal open onOpenChange={() => {}} size="md" title={<span className="flex items-center gap-2"><BellRing className="size-5 text-warning" /> Novo pedido #{offer.order_number}</span>}
      description={offer.manual ? "Direcionado pela equipe FlyBaterias" : "Responda antes que o tempo acabe"}
      footer={rejecting ? (
        <>
          <Button variant="ghost" onClick={() => setRejecting(false)}>Voltar</Button>
          <Button variant="danger" onClick={reject} loading={busy === "reject"}>Confirmar recusa</Button>
        </>
      ) : (
        <div className="grid w-full grid-cols-2 gap-2">
          <Button variant="secondary" size="lg" onClick={() => setRejecting(true)} disabled={!!busy}>RECUSAR PEDIDO</Button>
          <Button variant="success" size="lg" onClick={accept} loading={busy === "accept"} className="text-base">ACEITAR PEDIDO</Button>
        </div>
      )}>
      <div className="-m-1 space-y-4 rounded-2xl p-1 ring-2 ring-volt [animation:var(--animate-pulse-ring)]" data-testid="offer-popup">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm">
            <span className="flex items-center gap-1.5 font-medium"><Clock3 className="size-4" /> Tempo para aceitar</span>
            <span className={cn("tabular text-lg font-bold", urgent ? "text-danger" : "text-fg")}>{countdown(left)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className={cn("h-full rounded-full transition-[width] duration-200", urgent ? "bg-danger" : "bg-volt")} style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center" data-testid="offer-values">
          <div className="rounded-2xl bg-surface-2 p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Valor da venda</p><p className="tabular text-lg font-bold">{money(offer.sale_price_cents)}</p></div>
          <div className="rounded-2xl bg-surface-2 p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Comissão FlyBaterias</p><p className="tabular text-lg font-bold">{money(offer.commission_cents)}</p></div>
          <div className="rounded-2xl bg-success-soft p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-success">Você recebe</p><p className="tabular text-2xl font-extrabold text-success">{money(offer.net_cents ?? offer.payout_cents + offer.travel_fee_cents)}</p></div>
        </div>
        {offer.travel_fee_cents > 0 && <p className="-mt-2 text-center text-xs text-success">{money(offer.payout_cents)} de repasse + {money(offer.travel_fee_cents)} de deslocamento</p>}
        {rejecting ? (
          <div><p className="mb-1.5 text-sm font-medium">Motivo da recusa (opcional)</p><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: sem entregador disponível" /></div>
        ) : (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Info icon={Battery} label="Produto" value={`${offer.product.brand} ${offer.product.model}${offer.quantity > 1 ? ` (x${offer.quantity})` : ""}`} sub={`${offer.product.ampere_hours}Ah · ${TECHNOLOGY[offer.product.technology] ?? offer.product.technology}${offer.product.polarity ? ` · polo ${offer.product.polarity}` : ""} · ${offer.product.sku}`} />
            <Info icon={Car} label="Veículo" value={[v.make, v.model].filter(Boolean).join(" ") || "—"} sub={[v.year, v.version, v.engine, v.start_stop ? "Start-Stop" : null].filter(Boolean).join(" · ")} />
            <Info icon={MapPin} label="Região" value={[offer.neighborhood, offer.city].filter(Boolean).join(" — ")} sub={offer.distance_km != null ? `≈ ${String(offer.distance_km).replace(".", ",")} km da loja` : undefined} />
            <Info icon={Truck} label="Atendimento" value={SERVICE_MODE[offer.service_mode] ?? offer.service_mode} sub={offer.requested_deadline ?? (offer.priority !== "normal" ? `Prioridade ${offer.priority}` : undefined)} />
            <Info icon={Wallet} label="Pagamento" value={PAYMENT_METHOD[offer.payment_method] ?? offer.payment_method} sub={offer.amount_to_collect_cents != null ? `Cobrar na entrega: ${money(offer.amount_to_collect_cents)}` : "Já tratado pela FlyBaterias"} />
            {offer.notes && <div className="rounded-xl border border-volt/50 bg-volt/10 p-3 text-sm sm:col-span-2"><span className="font-semibold">Observações: </span>{offer.notes}</div>}
          </dl>
        )}
        <p className="flex items-center gap-1.5 text-xs text-muted"><Volume2 className="size-3.5" /> Os dados do cliente são liberados após o aceite. {offers.length > 1 && `Mais ${offers.length - 1} oferta(s) na fila.`}</p>
      </div>
    </Modal>
  );
}

function Info({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-line p-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
      <div className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="font-semibold">{value}</dd>{sub && <dd className="text-xs text-muted">{sub}</dd>}</div>
    </div>
  );
}
