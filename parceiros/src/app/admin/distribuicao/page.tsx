"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Cpu, Search } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, Input, PageHeader, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { dateTime, money } from "@/lib/format";
import { ORDER_STATUS, REASONS, type OrderStatus } from "@/lib/labels";
import { cn } from "@/lib/utils";

const RESP: Record<string, [string, any]> = { pending: ["Aguardando", "warning"], accepted: ["Aceitou", "success"], rejected: ["Recusou", "danger"], expired: ["Não respondeu", "danger"], cancelled: ["Cancelada", "neutral"] };

function Monitor() {
  const params = useSearchParams(); const router = useRouter();
  const selected = params.get("pedido");
  const [q, setQ] = React.useState("");
  const orders = useData(async () => {
    let query = supabase().from("orders").select("id, number, status, created_at, distribution_attempts, batteries(model, ampere_hours, brands(name))").order("created_at", { ascending: false }).limit(50);
    const n = Number(q.replace(/\D/g, "")); if (n) query = query.eq("number", n);
    return must(await query) as any[];
  }, [q]);
  const detail = useData(async () => {
    if (!selected) return null;
    const sb = supabase();
    const [ev, off, fin] = await Promise.all([
      sb.from("order_distribution_evaluations").select("*, stores(trade_name)").eq("order_id", selected).order("attempt_no").order("rank"),
      sb.from("order_offers").select("*, stores(trade_name)").eq("order_id", selected).order("attempt_no"),
      sb.from("order_financials").select("sale_price_cents, min_margin_cents").eq("order_id", selected).maybeSingle(),
    ]);
    return { ev: must(ev) as any[], off: must(off) as any[], fin: fin.data as any };
  }, [selected]);
  useRealtime("monitor", [{ table: "order_offers" }, { table: "orders" }], () => { orders.reload(); detail.reload(); });
  const attempts = [...new Set((detail.data?.ev ?? []).map((e) => e.attempt_no))];
  const order = orders.data?.find((o) => o.id === selected);
  return (
    <>
      <PageHeader title="Monitor do motor de distribuição" description="Por que cada loja foi selecionada ou desclassificada. Restrito à administração — parceiros nunca veem estes dados." />
      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <Card>
          <div className="border-b border-line p-3"><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nº do pedido" className="pl-9" /></div></div>
          <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto">{orders.data?.map((o) => (
            <li key={o.id}><button onClick={() => router.replace(`/admin/distribuicao?pedido=${o.id}`)} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-surface-2", selected === o.id && "bg-info-soft")}>
              <span className="font-bold">#{o.number}</span><span className="min-w-0 flex-1 truncate text-muted">{o.batteries?.brands?.name} {o.batteries?.ampere_hours}Ah</span>
              <Badge tone={ORDER_STATUS[o.status as OrderStatus]?.tone}>{o.distribution_attempts}x</Badge>
            </button></li>
          ))}</ul>
        </Card>
        <div className="space-y-6">
          {!selected ? <Card><EmptyState icon={Cpu} title="Selecione um pedido" description="Veja fornecedores analisados, elegíveis, motivos de desclassificação, margem e respostas." /></Card> : <>
            {order && <Card className="p-5"><div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-bold">Pedido #{order.number} — {order.batteries?.brands?.name} {order.batteries?.model}</h2><Badge tone={ORDER_STATUS[order.status as OrderStatus]?.tone}>{ORDER_STATUS[order.status as OrderStatus]?.label}</Badge>
              {detail.data?.fin && <span className="text-sm text-muted">Preço confirmado {money(detail.data.fin.sale_price_cents)} · margem mínima {money(detail.data.fin.min_margin_cents)}</span>}</div></Card>}
            {attempts.map((a) => {
              const rows = detail.data!.ev.filter((e) => e.attempt_no === a);
              const offer = detail.data!.off.find((o) => o.attempt_no === a);
              return (
                <Card key={a}>
                  <CardHeader title={`Tentativa ${a}`} description={`${rows.length} analisado(s) · ${rows.filter((r) => r.eligible).length} elegível(is) · ${dateTime(rows[0]?.created_at)}`}
                    action={offer && <Badge tone={RESP[offer.status][1]}>{offer.stores?.trade_name}: {RESP[offer.status][0]}{offer.responded_at ? ` às ${dateTime(offer.responded_at).slice(-5)}` : ""}</Badge>} />
                  <Table>
                    <thead><tr><th>#</th><th>Loja</th><th>Repasse</th><th>Adicionais</th><th>Custo total</th><th>Margem est.</th><th>Resultado</th></tr></thead>
                    <tbody>{rows.map((r) => (
                      <tr key={r.id} className={cn(r.selected && "bg-success-soft/60")}>
                        <td>{r.rank}</td><td className="font-medium">{r.stores?.trade_name}</td><td className="tabular">{money(r.payout_cents)}</td><td className="tabular">{money(r.travel_fee_cents)}</td>
                        <td className="tabular font-semibold">{money(r.total_cost_cents)}</td><td className="tabular">{money(r.estimated_margin_cents)}</td>
                        <td>{r.selected ? <Badge tone="success">Selecionada</Badge> : r.eligible ? <Badge tone="info">Aguardando oportunidade</Badge> : <div className="flex flex-wrap gap-1">{r.reasons.map((x: string) => <Badge key={x} tone={x === "em_intervalo" ? "warning" : "danger"}>{REASONS[x] ?? x}</Badge>)}</div>}</td>
                      </tr>
                    ))}</tbody>
                  </Table>
                </Card>
              );
            })}
            {detail.data && !attempts.length && <Card><EmptyState title="Sem registros de distribuição" description="Pedidos atribuídos manualmente não passam pela avaliação automática." /></Card>}
          </>}
        </div>
      </div>
    </>
  );
}
export default function Page() { return <React.Suspense><Monitor /></React.Suspense>; }
