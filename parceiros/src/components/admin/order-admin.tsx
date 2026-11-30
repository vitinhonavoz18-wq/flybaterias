"use client";
import * as React from "react";
import Link from "next/link";
import { Ban, Cpu, Send, UserCheck, Copy } from "lucide-react";
import { Alert, Badge, Button, Field, Modal, Select, Skeleton, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { useAccess, can } from "@/hooks/use-access";
import { dateTime, maskPhone, money } from "@/lib/format";
import { ORDER_STATUS, PAYOUT_STATUS, PAYMENT_METHOD, SERVICE_MODE, type OrderStatus } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";

const OFFER: Record<string, { l: string; t: any }> = { pending: { l: "Aguardando", t: "warning" }, accepted: { l: "Aceita", t: "success" }, rejected: { l: "Recusada", t: "danger" }, expired: { l: "Expirada", t: "danger" }, cancelled: { l: "Cancelada", t: "neutral" } };

export function AdminOrderDetail({ orderId, onChanged }: { orderId: string; onChanged?: () => void }) {
  const toast = useToast();
  const { access } = useAccess();
  const role = access?.staff_role ?? null;
  const q = useData(async () => {
    const sb = supabase();
    const [o, f, offers, hist] = await Promise.all([
      sb.from("orders").select("*, batteries(model, sku, ampere_hours, brands(name)), stores(trade_name), delivery_drivers(name)").eq("id", orderId).single(),
      sb.from("order_financials").select("*").eq("order_id", orderId).maybeSingle(),
      sb.from("order_offers").select("*, stores(trade_name)").eq("order_id", orderId).order("offered_at"),
      sb.from("order_status_history").select("*").eq("order_id", orderId).order("created_at"),
    ]);
    return { o: must(o) as any, f: f.data as any, offers: (offers.data ?? []) as any[], hist: (hist.data ?? []) as any[] };
  }, [orderId]);
  useRealtime(`adm-order-${orderId}`, [{ table: "orders", filter: `id=eq.${orderId}` }, { table: "order_offers", filter: `order_id=eq.${orderId}` }], q.reload);
  const [cancel, setCancel] = React.useState(false); const [reason, setReason] = React.useState("");
  const [assign, setAssign] = React.useState(false); const [storeId, setStoreId] = React.useState("");
  const candidates = useData(async () => assign && q.data ? must(await supabase().rpc("check_availability", { p_battery: q.data.o.battery_id, p_qty: q.data.o.quantity, p_lat: q.data.o.lat, p_lng: q.data.o.lng, p_cep: q.data.o.cep, p_neighborhood: q.data.o.neighborhood, p_city: q.data.o.city, p_sale_cents: q.data.f?.sale_price_cents ?? null })) as any : null, [assign]);
  const [busy, setBusy] = React.useState(false);

  if (!q.data) return <div className="space-y-3 p-5"><Skeleton className="h-8" /><Skeleton className="h-40" /></div>;
  const { o, f, offers, hist } = q.data;
  const act = async (fn: () => PromiseLike<{ error: any; data?: any }>, ok: string) => {
    setBusy(true); const { error } = await fn(); setBusy(false);
    if (error) return toast.error("Não foi possível concluir", errorMessage(error));
    toast.success(ok); setCancel(false); setAssign(false); setReason(""); q.reload(); onChanged?.();
  };
  const waMsg = `Olá ${o.customer_name.split(" ")[0]}! Seu pedido FlyBaterias #${o.number} foi confirmado. Código de entrega: ${o.delivery_code} (informe ao instalador ao finalizar).`;

  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={ORDER_STATUS[o.status as OrderStatus]?.tone}>{ORDER_STATUS[o.status as OrderStatus]?.label}</Badge>
        <Badge tone={PAYOUT_STATUS[o.payout_status]?.tone}>{PAYOUT_STATUS[o.payout_status]?.label}</Badge>
        {o.is_demo && <Badge tone="warning">Simulação</Badge>}
        {o.cooldown_bypassed && <Badge tone="warning">Exceção de intervalo</Badge>}
        <span className="ml-auto text-xs text-muted">Criado {dateTime(o.created_at)} · {o.source}</span>
      </div>
      {can.ops(role) && !["finalizado", "cancelado"].includes(o.status) && (
        <div className="flex flex-wrap gap-2">
          {["intervencao_manual", "aguardando_distribuicao"].includes(o.status) && <Button size="sm" onClick={() => setAssign(true)}><UserCheck className="size-4" /> Atribuir manualmente</Button>}
          {o.status === "intervencao_manual" && <Button size="sm" variant="secondary" loading={busy} onClick={() => act(() => supabase().rpc("redistribute_order", { p_order: o.id }), "Nova rodada de distribuição iniciada")}><Send className="size-4" /> Redistribuir</Button>}
          <Link href={`/admin/distribuicao?pedido=${o.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-semibold"><Cpu className="size-4" /> Ver no monitor</Link>
          <Button size="sm" variant="danger" onClick={() => setCancel(true)}><Ban className="size-4" /> Cancelar</Button>
        </div>
      )}
      {can.sales(role) && !can.ops(role) && !["finalizado", "cancelado"].includes(o.status) && <Button size="sm" variant="danger" onClick={() => setCancel(true)}><Ban className="size-4" /> Cancelar pedido</Button>}

      <dl className="grid gap-x-4 gap-y-2 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
        <D l="Cliente" v={`${o.customer_name} · ${maskPhone(o.customer_phone)}`} />
        <D l="Endereço" v={[o.street, o.address_number, o.neighborhood, o.city].filter(Boolean).join(", ")} />
        <D l="Veículo" v={[o.vehicle_make, o.vehicle_model, o.vehicle_year, o.vehicle_engine].filter(Boolean).join(" ")} />
        <D l="Bateria" v={`${o.batteries?.brands?.name} ${o.batteries?.model} (${o.batteries?.sku}) x${o.quantity}`} />
        <D l="Atendimento" v={SERVICE_MODE[o.service_mode]} />
        <D l="Pagamento" v={PAYMENT_METHOD[o.payment_method]} />
        <D l="Loja" v={o.stores?.trade_name ?? "—"} />
        <D l="Entregador" v={o.delivery_drivers?.name ?? "—"} />
        <D l="Código de entrega" v={<span className="tabular font-bold tracking-widest">{o.delivery_code}</span>} />
        <D l="Origem" v={[o.utm_source, o.utm_campaign, o.origin].filter(Boolean).join(" / ") || "—"} />
      </dl>
      <button onClick={() => { navigator.clipboard.writeText(waMsg); toast.success("Mensagem copiada", "Cole no WhatsApp do cliente."); }} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary"><Copy className="size-4" /> Copiar mensagem de confirmação para o cliente</button>

      {f && (can.ops(role) || can.finance(role)) && (
        <div className="rounded-xl border border-line p-4">
          <p className="mb-2 text-sm font-bold">Valores (snapshot {f.locked_at ? "travado" : "provisório"})</p>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <D l="Preço ao consumidor" v={money(f.sale_price_cents)} /><D l="Repasse" v={money(f.payout_cents)} /><D l="Deslocamento" v={money(f.travel_fee_cents)} /><D l="Margem estimada" v={<strong className="text-success">{money(f.estimated_margin_cents)}</strong>} />
          </dl>
        </div>
      )}
      <div>
        <p className="mb-2 text-sm font-bold">Tentativas de distribuição</p>
        <ul className="space-y-1.5 text-sm">{offers.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2">
            <span className="font-medium">#{x.attempt_no} {x.stores?.trade_name}</span><Badge tone={OFFER[x.status].t}>{OFFER[x.status].l}</Badge>
            {x.manual && <Badge>Manual</Badge>}{x.cooldown_bypass && <Badge tone="warning">Exceção</Badge>}
            <span className="ml-auto text-xs text-muted">{dateTime(x.offered_at)} · {money(x.payout_cents + x.travel_fee_cents)}{x.response_reason ? ` · ${x.response_reason}` : ""}</span>
          </li>
        ))}{!offers.length && <li className="text-muted">Nenhuma oferta enviada.</li>}</ul>
      </div>
      <div>
        <p className="mb-2 text-sm font-bold">Linha do tempo</p>
        <ol className="space-y-1 text-sm">{hist.map((h) => <li key={h.id} className="flex gap-2"><span className="w-36 shrink-0 text-xs text-muted">{dateTime(h.created_at)}</span><span>{ORDER_STATUS[h.to_status as OrderStatus]?.label}{h.note ? ` — ${h.note}` : ""}</span></li>)}</ol>
      </div>

      <Modal open={cancel} onOpenChange={setCancel} title={`Cancelar pedido #${o.number}`} description="O estoque reservado ou baixado será devolvido à loja." footer={<Button variant="danger" disabled={!reason.trim()} loading={busy} onClick={() => act(() => supabase().rpc("cancel_order", { p_order: o.id, p_reason: reason }), "Pedido cancelado")}>Confirmar cancelamento</Button>}>
        <Field label="Motivo (obrigatório)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
      <Modal open={assign} onOpenChange={setAssign} size="lg" title="Atribuição manual" description="A loja recebe a oferta e precisa aceitar. Estoque e bloqueios continuam sendo respeitados."
        footer={<Button disabled={!storeId || !reason.trim()} loading={busy} onClick={() => act(() => supabase().rpc("manual_assign", { p_order: o.id, p_store: storeId, p_reason: reason }), "Oferta enviada para a loja")}>Enviar oferta</Button>}>
        <div className="space-y-4">
          {!candidates.data ? <Skeleton className="h-24" /> : (
            <Field label="Loja">
              <Select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                <option value="">Selecione…</option>
                {candidates.data.stores.map((s: any) => <option key={s.store_id} value={s.store_id}>{s.store_name} — {money(s.total_cost_cents)} — margem {money(s.estimated_margin_cents)}{s.reasons.length ? ` — ${s.reasons.join(", ")}` : " — elegível"}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Motivo (obrigatório, fica registrado na auditoria)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Alert tone="info">Lojas sem o produto ativo, sem estoque, não aprovadas ou bloqueadas são recusadas pelo servidor.</Alert>
        </div>
      </Modal>
    </div>
  );
}
function D({ l, v }: { l: string; v: React.ReactNode }) { return <div><dt className="text-xs text-muted">{l}</dt><dd className="font-medium">{v}</dd></div>; }
