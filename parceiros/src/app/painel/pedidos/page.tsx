"use client";
import * as React from "react";
import { Battery, Bike, Clock, MapPin, RefreshCcw, AlertTriangle, BellRing } from "lucide-react";
import { Badge, Button, PageHeader, Sheet, Skeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { elapsed, money, time } from "@/lib/format";
import { KANBAN_COLUMNS, PAYMENT_METHOD, nextSteps, type OrderStatus } from "@/lib/labels";
import { cn, errorMessage } from "@/lib/utils";
import { OrderDetail, ORDER_SELECT, StepButton } from "@/components/painel/order-detail";
import { TIMEZONE } from "@/lib/env";

export default function KanbanPage() {
  const { store } = useStore();
  const id = store!.store_id;
  const toast = useToast();
  const [open, setOpen] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState<any | null>(null);
  const [, force] = React.useState(0);
  React.useEffect(() => { const t = setInterval(() => force((x) => x + 1), 30000); return () => clearInterval(t); }, []);

  const orders = useData(async () => {
    const startOfDay = new Date(new Date().toLocaleString("en-US", { timeZone: TIMEZONE }));
    startOfDay.setHours(0, 0, 0, 0);
    const sb = supabase();
    const [active, done, offers] = await Promise.all([
      sb.from("orders").select(ORDER_SELECT).eq("store_id", id).in("status", ["aceito", "em_preparacao", "em_deslocamento", "no_local", "em_instalacao"]).order("assigned_at"),
      sb.from("orders").select(ORDER_SELECT).eq("store_id", id).eq("status", "finalizado").gte("completed_at", new Date(Date.now() - 24 * 3600e3).toISOString()).order("completed_at", { ascending: false }).limit(30),
      store!.role === "ENTREGADOR" ? Promise.resolve({ data: [], error: null }) : sb.rpc("my_offers", { p_store: id }),
    ]);
    return { list: [...(must(active) as any[]), ...(must(done) as any[])], offers: (offers.data ?? []) as any[] };
  }, [id]);
  useRealtime("kanban", [{ table: "orders", filter: `store_id=eq.${id}` }, { table: "order_offers", filter: `store_id=eq.${id}` }], orders.reload);
  React.useEffect(() => { const h = () => orders.reload(); window.addEventListener("flyb:orders-changed", h); return () => window.removeEventListener("flyb:orders-changed", h); }, [orders]);

  async function drop(target: OrderStatus) {
    const o = dragging; setDragging(null);
    if (!o || o.status === target) return;
    if (!nextSteps(o.status, o.service_mode).includes(target)) return toast.error("Etapa não permitida", "Os pedidos avançam uma etapa por vez.");
    if (target === "finalizado") { setOpen(o.id); return toast.info("Confirme a finalização no pedido", "Informe o código de entrega e o recolhimento."); }
    const { error } = await supabase().rpc("advance_order", { p_order: o.id, p_to: target });
    if (error) return toast.error("Não foi possível mover", errorMessage(error));
    orders.reload();
  }

  const byStatus = (s: OrderStatus) => (orders.data?.list ?? []).filter((o) => o.status === s);
  return (
    <>
      <PageHeader title="Pedidos" description="Atualização em tempo real entre todos os dispositivos da loja." actions={<Button variant="secondary" onClick={orders.reload}><RefreshCcw className="size-4" /> Atualizar</Button>} />
      <div className="scrollbar-thin -mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-4 sm:-mx-6 sm:px-6">
        {KANBAN_COLUMNS.map((col) => {
          const items = col.status === "aguardando_aceite" ? [] : byStatus(col.status);
          const offers = col.status === "aguardando_aceite" ? orders.data?.offers ?? [] : [];
          const count = items.length + offers.length;
          return (
            <section key={col.status} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(col.status)} aria-label={col.title}
              className={cn("flex w-[290px] shrink-0 snap-start flex-col rounded-2xl border border-line bg-surface-2/60", dragging && nextSteps(dragging.status, dragging.service_mode).includes(col.status) && "border-primary bg-info-soft/40")}>
              <header className="flex items-center justify-between px-3.5 py-3">
                <div><h2 className="text-sm font-bold">{col.title}</h2><p className="text-xs text-muted">{col.hint}</p></div>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", count ? "bg-primary text-primary-fg" : "bg-line text-muted")}>{count}</span>
              </header>
              <div className="flex min-h-40 flex-1 flex-col gap-2.5 px-2.5 pb-3">
                {orders.loading && !orders.data && <><Skeleton className="h-28" /><Skeleton className="h-28" /></>}
                {offers.map((f) => (
                  <div key={f.offer_id} className="animate-in rounded-xl border-2 border-volt bg-surface p-3 shadow-card [animation:var(--animate-pulse-ring)]">
                    <div className="flex items-center justify-between"><span className="font-bold">#{f.order_number}</span><Badge tone="brand"><BellRing className="size-3" /> Aguardando aceite</Badge></div>
                    <p className="mt-1.5 text-sm">{f.product.brand} {f.product.model}</p>
                    <p className="text-xs text-muted">{f.neighborhood} · {money(f.payout_cents + f.travel_fee_cents)}</p>
                  </div>
                ))}
                {items.map((o) => <OrderCard key={o.id} o={o} onOpen={() => setOpen(o.id)} onDrag={() => setDragging(o)} onDone={orders.reload} />)}
                {!orders.loading && !count && <p className="py-6 text-center text-xs text-muted">Nenhum pedido</p>}
              </div>
            </section>
          );
        })}
      </div>
      <Sheet open={!!open} onOpenChange={(v) => !v && setOpen(null)} title="Detalhes do pedido">{open && <OrderDetail orderId={open} onChanged={orders.reload} />}</Sheet>
    </>
  );
}

function OrderCard({ o, onOpen, onDrag, onDone }: { o: any; onOpen: () => void; onDrag: () => void; onDone: () => void }) {
  const late = o.status !== "finalizado" && Date.now() - new Date(o.assigned_at).getTime() > 2 * 3600e3;
  return (
    <article draggable={o.status !== "finalizado"} onDragStart={onDrag} className="group cursor-pointer rounded-xl border border-line bg-surface p-3 shadow-card transition hover:border-primary/40 hover:shadow-pop">
      <button onClick={onOpen} className="block w-full text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold">#{o.number}</span>
          <span className="flex items-center gap-1 text-xs text-muted"><Clock className="size-3" />{time(o.assigned_at)} · {elapsed(o.assigned_at)}</span>
        </div>
        {(o.priority !== "normal" || late) && <div className="mt-1.5 flex gap-1.5">{o.priority !== "normal" && <Badge tone="danger">{o.priority}</Badge>}{late && <Badge tone="warning"><AlertTriangle className="size-3" /> Atenção ao prazo</Badge>}</div>}
        <p className="mt-2 truncate text-sm font-semibold">{o.customer_name}</p>
        <p className="truncate text-xs text-muted">{[o.vehicle_make, o.vehicle_model, o.vehicle_year].filter(Boolean).join(" ")}</p>
        <p className="mt-1.5 flex items-center gap-1.5 truncate text-xs"><Battery className="size-3.5 text-primary" />{o.batteries?.brands?.name} {o.batteries?.model}</p>
        <p className="flex items-center gap-1.5 truncate text-xs"><MapPin className="size-3.5 text-primary" />{o.neighborhood}</p>
        <div className="mt-2 flex items-center justify-between text-xs">
          <span className="font-bold text-success">{money((o.payout_cents ?? 0) + (o.travel_fee_cents ?? 0))}</span>
          <span className="text-muted">{PAYMENT_METHOD[o.payment_method]}</span>
        </div>
        {o.delivery_drivers?.name && <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Bike className="size-3.5" />{o.delivery_drivers.name}</p>}
        {o.eta_at && <p className="text-xs text-muted">Previsão: {time(o.eta_at)}</p>}
        {o.notes && <p className="mt-1 line-clamp-2 text-xs italic text-muted">“{o.notes}”</p>}
      </button>
      {o.status !== "finalizado" && nextSteps(o.status, o.service_mode)[0] !== "finalizado" && <div className="mt-2.5 border-t border-line pt-2.5"><StepButton order={o} onDone={onDone} /></div>}
    </article>
  );
}
