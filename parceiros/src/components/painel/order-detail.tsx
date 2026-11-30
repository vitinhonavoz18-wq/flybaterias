"use client";
import * as React from "react";
import Link from "next/link";
import { Battery, Car, Clock, MapPin, Phone, Printer, User, Wallet, Navigation, Camera, ExternalLink, KeyRound } from "lucide-react";
import { Alert, Badge, Button, Card, Field, Input, Select, Skeleton, Switch } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { dateTime, money, maskPhone, maskCep } from "@/lib/format";
import { ORDER_STATUS, PAYOUT_STATUS, PAYMENT_METHOD, SERVICE_MODE, STEP_ACTION, TECHNOLOGY, nextSteps, type OrderStatus } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";

export const ORDER_SELECT = "*, batteries(model, sku, ampere_hours, technology, polarity, warranty_months, brands(name)), delivery_drivers(name, phone)";

export function mapsLink(o: any) {
  if (o.lat != null && o.lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}`;
  const q = [o.street, o.address_number, o.neighborhood, o.city, o.state].filter(Boolean).join(", ");
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}
export function wazeLink(o: any) {
  if (o.lat != null && o.lng != null) return `https://waze.com/ul?ll=${o.lat},${o.lng}&navigate=yes`;
  return `https://waze.com/ul?q=${encodeURIComponent([o.street, o.address_number, o.neighborhood, o.city].filter(Boolean).join(", "))}&navigate=yes`;
}

/** Avança a etapa do pedido (validação real é feita no servidor). */
export function StepButton({ order, onDone, full, driverMode }: { order: any; onDone: () => void; full?: boolean; driverMode?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);
  const [finishing, setFinishing] = React.useState(false);
  const [code, setCode] = React.useState(""); const [serial, setSerial] = React.useState(""); const [collected, setCollected] = React.useState(true);
  const next = nextSteps(order.status, order.service_mode)[0];
  if (!next) return null;
  async function go() {
    if (next === "finalizado" && !finishing) { setFinishing(true); return; }
    setBusy(true);
    const { error } = await supabase().rpc("advance_order", { p_order: order.id, p_to: next, p_code: next === "finalizado" && code ? code : null,
      p_serial: next === "finalizado" && serial ? serial : null, p_used_collected: next === "finalizado" ? collected : null });
    setBusy(false);
    if (error) return toast.error("Não foi possível avançar", errorMessage(error));
    toast.success(ORDER_STATUS[next as OrderStatus].label, `Pedido #${order.number}`);
    setFinishing(false);
    onDone();
  }
  return (
    <div className={full ? "space-y-3" : ""}>
      {finishing && (
        <div className="space-y-3 rounded-xl border border-line bg-surface-2/60 p-3">
          <Field label="Código de entrega informado pelo cliente" hint="Opcional, mas recomendado: comprova a entrega.">
            <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="0000" className="tabular tracking-[0.4em]" />
          </Field>
          <Field label="Número de série da bateria (opcional)"><Input value={serial} onChange={(e) => setSerial(e.target.value)} /></Field>
          {order.service_mode !== "retirada" && <label className="flex items-center justify-between text-sm"><span>Bateria usada recolhida</span><Switch checked={collected} onCheckedChange={setCollected} label="Bateria usada recolhida" /></label>}
        </div>
      )}
      <Button onClick={go} loading={busy} size={full || driverMode ? "lg" : "sm"} variant={next === "finalizado" ? "success" : "primary"} className={full ? "w-full" : ""}>
        {finishing ? "Confirmar finalização" : STEP_ACTION[next as OrderStatus]}
      </Button>
    </div>
  );
}

export function OrderDetail({ orderId, onChanged }: { orderId: string; onChanged?: () => void }) {
  const toast = useToast();
  const q = useData(async () => {
    const sb = supabase();
    const [o, hist, photos] = await Promise.all([
      sb.from("orders").select(ORDER_SELECT).eq("id", orderId).single(),
      sb.from("order_status_history").select("*").eq("order_id", orderId).order("created_at"),
      sb.from("order_photos").select("*").eq("order_id", orderId).order("created_at"),
    ]);
    return { order: must(o) as any, history: (hist.data ?? []) as any[], photos: (photos.data ?? []) as any[] };
  }, [orderId]);
  useRealtime(`order-${orderId}`, [{ table: "orders", filter: `id=eq.${orderId}` }], q.reload);
  const drivers = useData(async () => q.data ? must(await supabase().from("delivery_drivers").select("id,name").eq("store_id", q.data.order.store_id).eq("active", true)) as any[] : [], [q.data?.order.store_id]);
  const [uploading, setUploading] = React.useState(false);

  if (q.loading && !q.data) return <div className="space-y-3 p-5"><Skeleton className="h-6 w-40" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div>;
  if (q.error || !q.data) return <div className="p-5"><Alert tone="danger">{q.error ?? "Pedido não encontrado"}</Alert></div>;
  const { order: o, history, photos } = q.data;
  const st = ORDER_STATUS[o.status as OrderStatus];
  const b = o.batteries;

  async function assignDriver(id: string) {
    const { error } = await supabase().rpc("assign_driver", { p_order: o.id, p_driver: id || null });
    if (error) return toast.error("Erro ao atribuir", errorMessage(error));
    toast.success("Entregador atribuído"); q.reload(); onChanged?.();
  }
  async function uploadPhoto(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Envie uma imagem");
    if (file.size > 8 * 1024 * 1024) return toast.error("Imagem muito grande (máx. 8 MB)");
    setUploading(true);
    const sb = supabase();
    const path = `${o.store_id}/${o.id}/${Date.now()}.${file.type.split("/")[1] ?? "jpg"}`;
    const up = await sb.storage.from("order-photos").upload(path, file, { contentType: file.type });
    if (!up.error) await sb.from("order_photos").insert({ order_id: o.id, store_id: o.store_id, storage_path: path, kind: "instalacao" });
    setUploading(false);
    if (up.error) return toast.error("Falha no envio", errorMessage(up.error));
    toast.success("Foto registrada"); q.reload();
  }
  async function openPhoto(path: string) {
    const { data } = await supabase().storage.from("order-photos").createSignedUrl(path, 120);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  }

  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={st?.tone}>{st?.label}</Badge>
        {o.priority !== "normal" && <Badge tone="danger">Prioridade {o.priority}</Badge>}
        <Badge tone={PAYOUT_STATUS[o.payout_status]?.tone}>{PAYOUT_STATUS[o.payout_status]?.label}</Badge>
        <span className="ml-auto text-xs text-muted">Aceito em {dateTime(o.assigned_at)}</span>
      </div>

      {!["finalizado", "cancelado"].includes(o.status) && (
        <Card className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Entregador responsável">
              <Select value={o.driver_id ?? ""} onChange={(e) => assignDriver(e.target.value)}>
                <option value="">— Selecionar —</option>
                {drivers.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
            <div className="flex items-end"><StepButton order={o} onDone={() => { q.reload(); onChanged?.(); }} full /></div>
          </div>
        </Card>
      )}

      <Section icon={User} title="Consumidor">
        <Row label="Nome" value={o.customer_name} />
        <Row label="Telefone" value={<a href={`tel:${o.customer_phone}`} className="inline-flex items-center gap-1 text-primary"><Phone className="size-3.5" />{maskPhone(o.customer_phone)}</a>} />
        <Row label="Endereço" value={[o.street, o.address_number].filter(Boolean).join(", ") || "—"} />
        <Row label="Complemento" value={o.complement} />
        <Row label="Bairro" value={[o.neighborhood, o.city, o.state].filter(Boolean).join(" — ")} />
        <Row label="CEP" value={o.cep ? maskCep(o.cep) : null} />
        <Row label="Referência" value={o.reference} />
        <div className="flex flex-wrap gap-2 pt-2">
          <a href={mapsLink(o)} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-surface-2"><MapPin className="size-4" /> Google Maps</a>
          <a href={wazeLink(o)} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-surface-2"><Navigation className="size-4" /> Waze</a>
        </div>
      </Section>

      <Section icon={Car} title="Veículo">
        <Row label="Marca / modelo" value={[o.vehicle_make, o.vehicle_model].filter(Boolean).join(" ")} />
        <Row label="Ano" value={o.vehicle_year} />
        <Row label="Versão" value={o.vehicle_version} />
        <Row label="Motorização" value={o.vehicle_engine} />
        <Row label="Start-Stop" value={o.vehicle_start_stop ? "Sim" : "Não"} />
        <Row label="Observações técnicas" value={o.technical_notes} />
      </Section>

      <Section icon={Battery} title="Produto">
        <Row label="Bateria" value={`${b?.brands?.name ?? ""} ${b?.model ?? ""}${o.quantity > 1 ? ` (x${o.quantity})` : ""}`} />
        <Row label="SKU" value={b?.sku} />
        <Row label="Amperagem / tecnologia" value={b ? `${b.ampere_hours}Ah · ${TECHNOLOGY[b.technology] ?? b.technology}` : null} />
        <Row label="Polaridade" value={b?.polarity} />
        <Row label="Garantia" value={b?.warranty_months ? `${b.warranty_months} meses` : null} />
        <Row label="Número de série" value={o.battery_serial} />
      </Section>

      <Section icon={Wallet} title="Financeiro (sua loja)">
        <Row label="Valor acordado de repasse" value={<strong>{money(o.payout_cents)}</strong>} />
        {o.travel_fee_cents > 0 && <Row label="Taxa de deslocamento" value={money(o.travel_fee_cents)} />}
        <Row label="Total a receber" value={<strong className="text-success">{money((o.payout_cents ?? 0) + (o.travel_fee_cents ?? 0))}</strong>} />
        <Row label="Situação do repasse" value={PAYOUT_STATUS[o.payout_status]?.label} />
        {o.amount_to_collect_cents != null && <Row label="Cobrar do cliente na entrega" value={<strong className="text-warning">{money(o.amount_to_collect_cents)} ({PAYMENT_METHOD[o.payment_method]})</strong>} />}
      </Section>

      <Section icon={Clock} title="Operação">
        <Row label="Atendimento" value={SERVICE_MODE[o.service_mode]} />
        <Row label="Prazo solicitado" value={o.requested_deadline} />
        <Row label="Entregador" value={o.delivery_drivers?.name} />
        <Row label="Previsão de chegada" value={o.eta_at ? dateTime(o.eta_at) : null} />
        <Row label="Bateria usada recolhida" value={o.used_battery_collected == null ? null : o.used_battery_collected ? "Sim" : "Não"} />
        <Row label="Confirmação de entrega" value={o.delivery_confirmed_at ? `${dateTime(o.delivery_confirmed_at)}${o.delivery_confirmed_by_code ? " · por código" : ""}` : null} />
        <Row label="Observações" value={o.notes} />
        <div className="mt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Linha do tempo</p>
          <ol className="relative space-y-3 border-l border-line pl-4">
            {history.map((h) => (
              <li key={h.id} className="relative text-sm">
                <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full border-2 border-surface bg-primary" />
                <p className="font-medium">{ORDER_STATUS[h.to_status as OrderStatus]?.label ?? h.to_status}</p>
                <p className="text-xs text-muted">{dateTime(h.created_at)}{h.note ? ` · ${h.note}` : ""}</p>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      <Section icon={Camera} title="Fotos da instalação">
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => <button key={p.id} onClick={() => openPhoto(p.storage_path)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-surface-2"><ExternalLink className="size-3.5" /> Foto {dateTime(p.created_at)}</button>)}
          {!photos.length && <p className="text-sm text-muted">Nenhuma foto registrada.</p>}
        </div>
        {!["cancelado"].includes(o.status) && (
          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm font-medium">
            <Camera className="size-4" /> {uploading ? "Enviando…" : "Adicionar foto"}
            <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f); e.target.value = ""; }} />
          </label>
        )}
      </Section>

      <div className="flex flex-wrap gap-2">
        <Link href={`/painel/pedidos/${o.id}/comanda`} target="_blank" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium hover:bg-surface-2"><Printer className="size-4" /> Imprimir comanda</Link>
        <span className="inline-flex items-center gap-1.5 px-1 text-xs text-muted"><KeyRound className="size-3.5" /> O código de entrega é enviado ao cliente pela FlyBaterias.</span>
      </div>
    </div>
  );
}

function Section({ icon: Icon, title, children }: { icon: React.ElementType; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line">
      <h3 className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-sm font-bold"><Icon className="size-4 text-primary" />{title}</h3>
      <dl className="space-y-1.5 px-4 py-3">{children}</dl>
    </section>
  );
}
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === "") return null;
  return <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 text-sm"><dt className="text-muted">{label}</dt><dd className="min-w-0 break-words">{value}</dd></div>;
}
