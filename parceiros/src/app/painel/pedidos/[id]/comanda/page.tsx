"use client";
import * as React from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { ORDER_SELECT } from "@/components/painel/order-detail";
import { dateTime, maskPhone, money } from "@/lib/format";
import { SERVICE_MODE, PAYMENT_METHOD } from "@/lib/labels";

/** Comanda para impressão (impressora comum ou térmica 80mm). */
export default function Comanda() {
  const { id } = useParams<{ id: string }>();
  const q = useData(async () => must(await supabase().from("orders").select(ORDER_SELECT).eq("id", id).single()) as any, [id]);
  React.useEffect(() => { if (q.data) setTimeout(() => window.print(), 300); }, [q.data]);
  const o = q.data;
  if (!o) return <p className="p-6">Carregando…</p>;
  return (
    <div className="mx-auto max-w-[80mm] bg-white p-3 font-mono text-[12px] leading-snug text-black">
      <p className="text-center text-base font-bold">FLYBATERIAS · PEDIDO #{o.number}</p>
      <p className="text-center">{dateTime(o.assigned_at)}</p>
      <hr className="my-2 border-dashed border-black" />
      <p><b>Cliente:</b> {o.customer_name}</p>
      <p><b>Tel:</b> {maskPhone(o.customer_phone)}</p>
      <p><b>End.:</b> {[o.street, o.address_number, o.complement].filter(Boolean).join(", ")}</p>
      <p>{[o.neighborhood, o.city].filter(Boolean).join(" - ")}</p>
      {o.reference && <p><b>Ref.:</b> {o.reference}</p>}
      <hr className="my-2 border-dashed border-black" />
      <p><b>Veículo:</b> {[o.vehicle_make, o.vehicle_model, o.vehicle_year].filter(Boolean).join(" ")}</p>
      {o.vehicle_engine && <p><b>Motor:</b> {o.vehicle_engine}{o.vehicle_start_stop ? " (Start-Stop)" : ""}</p>}
      <p><b>Bateria:</b> {o.batteries?.brands?.name} {o.batteries?.model} x{o.quantity}</p>
      <p><b>SKU:</b> {o.batteries?.sku}</p>
      <p><b>Atendimento:</b> {SERVICE_MODE[o.service_mode]}</p>
      {o.amount_to_collect_cents != null && <p><b>COBRAR:</b> {money(o.amount_to_collect_cents)} ({PAYMENT_METHOD[o.payment_method]})</p>}
      {o.notes && <p><b>Obs.:</b> {o.notes}</p>}
      <hr className="my-2 border-dashed border-black" />
      <p><b>Entregador:</b> {o.delivery_drivers?.name ?? "________________"}</p>
      <p className="mt-6">Assinatura do cliente: ____________________</p>
    </div>
  );
}
