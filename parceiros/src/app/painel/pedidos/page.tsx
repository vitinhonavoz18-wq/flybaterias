"use client";
import * as React from "react";
import { AlertTriangle, Battery, BellRing, Bike, CheckCircle2, Clock, Eye, MapPin, MessageCircle, Navigation, Phone, RefreshCcw, Truck, Wrench } from "lucide-react";
import { Badge, Button, PageHeader, Sheet, Skeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { elapsed, money, onlyDigits, time } from "@/lib/format";
import { PAYMENT_METHOD, nextSteps, type OrderStatus } from "@/lib/labels";
import { cn, errorMessage } from "@/lib/utils";
import { OrderDetail, ORDER_SELECT, StepButton, mapsLink } from "@/components/painel/order-detail";

/** Três etapas visíveis (estilo FlyDelivery); as sub-etapas do servidor aparecem como etiqueta no card */
const COLUMNS = [
  { id: "preparando", title: "Preparando", hint: "Aceitos e em preparação", statuses: ["aceito", "em_preparacao"] as OrderStatus[], icon: Wrench,
    tone: "border-t-volt", chip: "bg-volt text-volt-ink", glow: "bg-volt/10" },
  { id: "instalacao", title: "Saiu para instalação", hint: "A caminho, no local ou instalando", statuses: ["em_deslocamento", "no_local", "em_instalacao"] as OrderStatus[], icon: Truck,
    tone: "border-t-royal-2", chip: "bg-royal-2 text-white", glow: "bg-royal-2/10" },
  { id: "finalizada", title: "Entrega finalizada", hint: "Concluídos nas últimas 24 h", statuses: ["finalizado"] as OrderStatus[], icon: CheckCircle2,
    tone: "border-t-success", chip: "bg-success text-white", glow: "bg-success/10" },
] as const;
type ColumnId = (typeof COLUMNS)[number]["id"];
const SUB: Partial<Record<OrderStatus, string>> = { aceito: "Aceito", em_preparacao: "Em preparação", em_deslocamento: "A caminho", no_local: "No local", em_instalacao: "Instalando", finalizado: "Finalizado" };
const columnOf = (s: OrderStatus) => COLUMNS.find((c) => (c.statuses as readonly OrderStatus[]).includes(s))?.id;

/** Caminho de etapas permitidas (uma por vez, como exige o servidor) até chegar à coluna de destino */
function pathTo(o: any, target: ColumnId): OrderStatus[] | null {
  const path: OrderStatus[] = [];
  let s = o.status as OrderStatus;
  for (let i = 0; i < 5; i++) {
    const n = nextSteps(s, o.service_mode)[0];
    if (!n) return null;
    path.push(n);
    if (columnOf(n) === target) return path;
    s = n;
  }
  return null;
}

export default function KanbanPage() {
  const { store } = useStore();
  const id = store!.store_id;
  const toast = useToast();
  const [open, setOpen] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState<any | null>(null);
  const [moving, setMoving] = React.useState<string | null>(null);
  const [, force] = React.useState(0);
  React.useEffect(() => { const t = setInterval(() => force((x) => x + 1), 30000); return () => clearInterval(t); }, []);

  const orders = useData(async () => {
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

  async function moveTo(o: any, target: ColumnId) {
    if (columnOf(o.status) === target) return;
    const path = pathTo(o, target);
    if (!path) return toast.error("Etapa não permitida", "Os pedidos só avançam para a próxima etapa.");
    if (path.at(-1) === "finalizado") { setOpen(o.id); return toast.info("Confirme a finalização", "Informe o código de entrega e o recolhimento da bateria usada."); }
    setMoving(o.id);
    for (const step of path) {
      const { error } = await supabase().rpc("advance_order", { p_order: o.id, p_to: step });
      if (error) { setMoving(null); toast.error("Não foi possível mover", errorMessage(error)); return orders.reload(); }
    }
    setMoving(null);
    orders.reload();
  }
  function drop(target: ColumnId) { const o = dragging; setDragging(null); if (o) moveTo(o, target); }

  const list = orders.data?.list ?? [];
  const sorted = (col: (typeof COLUMNS)[number]) => list.filter((o) => columnOf(o.status) === col.id).sort((a, b) =>
    col.id === "finalizada" ? +new Date(b.completed_at) - +new Date(a.completed_at)
      : (b.priority === "urgente" ? 1 : 0) - (a.priority === "urgente" ? 1 : 0) || +new Date(a.assigned_at) - +new Date(b.assigned_at));
  const offers = orders.data?.offers ?? [];

  return (
    <>
      <PageHeader title="Pedidos em tempo real" description="Arraste os cards entre as etapas ou use os botões. Tudo sincroniza entre os aparelhos da loja."
        actions={<Button variant="secondary" onClick={orders.reload}><RefreshCcw className="size-4" /> Atualizar</Button>} />
      {!!offers.length && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border-2 border-volt bg-volt/10 p-3 [animation:var(--animate-pulse-ring)]" role="status">
          <BellRing className="size-5 text-volt-ink dark:text-volt" />
          <span className="text-sm font-bold">{offers.length} oportunidade(s) aguardando sua resposta</span>
          {offers.map((f) => <Badge key={f.offer_id} tone="brand">#{f.order_number} · {f.product.brand} {f.product.ampere_hours}Ah</Badge>)}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const items = sorted(col);
          const canDrop = dragging && columnOf(dragging.status) !== col.id && !!pathTo(dragging, col.id);
          return (
            <section key={col.id} aria-label={col.title} data-column={col.id} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(col.id)}
              className={cn("flex min-h-[320px] flex-col rounded-2xl border border-t-4 border-line bg-surface-2/60 transition", col.tone, canDrop && "ring-2 ring-primary")}>
              <header className={cn("flex items-center justify-between rounded-t-xl px-4 py-3", col.glow)}>
                <div className="flex items-center gap-2.5">
                  <col.icon className="size-5" />
                  <div><h2 className="text-sm font-extrabold">{col.title}</h2><p className="text-xs text-muted">{col.hint}</p></div>
                </div>
                <span className={cn("min-w-7 rounded-full px-2 py-0.5 text-center text-sm font-extrabold tabular", items.length ? col.chip : "bg-line text-muted")}>{items.length}</span>
              </header>
              <div className="flex flex-1 flex-col gap-3 p-3">
                {orders.loading && !orders.data && <><Skeleton className="h-40" /><Skeleton className="h-40" /></>}
                {items.map((o) => <OrderCard key={o.id} o={o} moving={moving === o.id} onOpen={() => setOpen(o.id)} onDrag={() => setDragging(o)} onDone={orders.reload}
                  onFinish={() => setOpen(o.id)} />)}
                {!orders.loading && !items.length && <p className="grid flex-1 place-items-center py-8 text-center text-xs text-muted">Nenhum pedido nesta etapa</p>}
              </div>
            </section>
          );
        })}
      </div>
      <Sheet open={!!open} onOpenChange={(v) => !v && setOpen(null)} title="Detalhes do pedido">{open && <OrderDetail orderId={open} onChanged={orders.reload} />}</Sheet>
    </>
  );
}

function OrderCard({ o, moving, onOpen, onDrag, onDone, onFinish }: { o: any; moving: boolean; onOpen: () => void; onDrag: () => void; onDone: () => void; onFinish: () => void }) {
  const done = o.status === "finalizado";
  const minutes = (Date.now() - new Date(o.assigned_at).getTime()) / 60000;
  const late = !done && minutes > 120;
  const next = nextSteps(o.status, o.service_mode)[0];
  const phone = onlyDigits(o.customer_phone ?? "");
  return (
    <article draggable={!done} onDragStart={onDrag} data-order={o.number}
      className={cn("animate-in group rounded-2xl border border-line bg-surface p-3.5 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop",
        moving && "scale-[0.98] opacity-60", !done && "cursor-grab active:cursor-grabbing")}>
      <button onClick={onOpen} className="block w-full text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="text-base font-extrabold">#{o.number}</span>
          <Badge tone={done ? "success" : o.status === "em_instalacao" || o.status === "no_local" ? "info" : "neutral"}>{SUB[o.status as OrderStatus]}</Badge>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {o.priority !== "normal" && <Badge tone="danger">{o.priority}</Badge>}
          {late && <Badge tone="warning"><AlertTriangle className="size-3" /> Atrasado</Badge>}
          <Badge tone={o.payment_method === "na_entrega" || o.payment_method === "dinheiro" ? "warning" : "neutral"}>{PAYMENT_METHOD[o.payment_method] ?? o.payment_method}</Badge>
        </div>
        <p className="mt-2 truncate text-sm font-semibold">{o.customer_name}</p>
        <p className="truncate text-xs text-muted">{[o.vehicle_make, o.vehicle_model, o.vehicle_year].filter(Boolean).join(" ") || "Veículo não informado"}</p>
        <p className="mt-1.5 flex items-center gap-1.5 truncate text-xs"><Battery className="size-3.5 shrink-0 text-primary" />{o.batteries?.brands?.name} {o.batteries?.model}</p>
        <p className="flex items-center gap-1.5 truncate text-xs"><MapPin className="size-3.5 shrink-0 text-primary" />{[o.neighborhood, o.city].filter(Boolean).join(" — ")}</p>
        <div className="mt-2 flex items-center justify-between text-xs">
          <span className="tabular text-sm font-extrabold text-success">{money((o.payout_cents ?? 0) + (o.travel_fee_cents ?? 0))}</span>
          <span className="flex items-center gap-1 text-muted"><Clock className="size-3" />{time(o.assigned_at)} · {done ? `concluído ${time(o.completed_at)}` : elapsed(o.assigned_at)}</span>
        </div>
        {o.delivery_drivers?.name && <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Bike className="size-3.5" />{o.delivery_drivers.name}</p>}
      </button>
      {!done && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
          <IconAction label="Detalhes" onClick={onOpen}><Eye className="size-4" /></IconAction>
          {phone && <IconAction label="Ligar" href={`tel:+55${phone}`}><Phone className="size-4" /></IconAction>}
          {phone && <IconAction label="WhatsApp" href={`https://wa.me/55${phone}`}><MessageCircle className="size-4" /></IconAction>}
          <IconAction label="Abrir no mapa" href={mapsLink(o)}><Navigation className="size-4" /></IconAction>
          <IconAction label="Atribuir instalador" onClick={onOpen}><Bike className="size-4" /></IconAction>
          <div className="ml-auto">
            {next === "finalizado"
              ? <Button size="sm" variant="success" onClick={onFinish}><CheckCircle2 className="size-4" /> Finalizar entrega</Button>
              : <StepButton order={o} onDone={onDone} />}
          </div>
        </div>
      )}
    </article>
  );
}

function IconAction({ label, href, onClick, children }: { label: string; href?: string; onClick?: () => void; children: React.ReactNode }) {
  const cls = "grid size-8 place-items-center rounded-lg border border-line text-muted transition hover:border-primary/40 hover:text-primary";
  return href ? <a href={href} target="_blank" rel="noreferrer" aria-label={label} title={label} className={cls}>{children}</a>
    : <button type="button" onClick={onClick} aria-label={label} title={label} className={cls}>{children}</button>;
}
