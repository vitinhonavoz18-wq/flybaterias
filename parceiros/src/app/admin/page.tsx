"use client";
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Clock, Hourglass, Radio, Store, Users, AlertOctagon, Wallet, ClipboardList } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat, Tabs } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { elapsed, money } from "@/lib/format";
import { ORDER_STATUS, type OrderStatus } from "@/lib/labels";

const RANGES = { hoje: 1, "7d": 7, "30d": 30 } as const;
export default function AdminDashboard() {
  const [range, setRange] = React.useState<keyof typeof RANGES>("hoje");
  const ov = useData(async () => {
    const to = new Date(); const from = new Date(); from.setDate(from.getDate() - RANGES[range] + 1); from.setHours(0, 0, 0, 0);
    return must(await supabase().rpc("admin_overview", { p_from: from.toISOString(), p_to: to.toISOString() })) as any;
  }, [range]);
  const live = useData(async () => must(await supabase().from("orders").select("id, number, status, created_at, customer_name, neighborhood, stores(trade_name), batteries(model, brands(name))")
    .not("status", "in", "(finalizado,cancelado)").order("created_at", { ascending: false }).limit(15)) as any[], []);
  useRealtime("adm-dash", [{ table: "orders" }], () => { live.reload(); ov.reload(); });
  const d = ov.data;
  return (
    <>
      <PageHeader title="Dashboard global" description="Operação FlyBaterias em tempo real." actions={<Tabs value={range} onChange={setRange} items={[{ id: "hoje", label: "Hoje" }, { id: "7d", label: "7 dias" }, { id: "30d", label: "30 dias" }]} />} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Stat loading={!d} label="Pedidos no período" value={d?.orders_total} icon={ClipboardList} />
        <Stat loading={!d} label="Aguardando aceite" value={d?.awaiting_acceptance} icon={Clock} tone="warning" />
        <Stat loading={!d} label="Intervenção manual" value={d?.manual_queue} icon={AlertTriangle} tone={d?.manual_queue ? "danger" : "neutral"} />
        <Stat loading={!d} label="Volume de vendas" value={d?.gmv_cents != null ? money(d.gmv_cents) : "—"} icon={Wallet} tone="success" />
        <Stat loading={!d} label="Lojas online" value={d ? `${d.stores_online}/${d.stores_approved}` : null} icon={Radio} tone="success" />
        <Stat loading={!d} label="Lojas aguardando aprovação" value={d?.stores_pending} icon={Hourglass} tone="warning" />
        <Stat loading={!d} label="Leads em aberto" value={d?.leads_open} icon={Users} />
        <Stat loading={!d} label="Ocorrências abertas" value={d?.incidents_open} icon={AlertOctagon} tone="danger" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="Pedidos em andamento" description="Atualizado em tempo real" action={<Link href="/admin/pedidos" className="text-sm font-semibold text-primary">Ver todos</Link>} />
          {!live.data?.length ? <EmptyState title="Nenhum pedido em andamento" /> : (
            <ul className="divide-y divide-line">{live.data.map((o) => (
              <li key={o.id}><Link href={`/admin/pedidos?id=${o.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
                <span className="w-16 font-bold">#{o.number}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{o.batteries?.brands?.name} {o.batteries?.model} · {o.neighborhood}</p><p className="truncate text-xs text-muted">{o.stores?.trade_name ?? "Sem loja"} · há {elapsed(o.created_at)}</p></div>
                <Badge tone={ORDER_STATUS[o.status as OrderStatus]?.tone}>{ORDER_STATUS[o.status as OrderStatus]?.label}</Badge>
              </Link></li>
            ))}</ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Status no período" />
          <ul className="space-y-2 p-5 text-sm">{Object.entries(d?.orders_by_status ?? {}).map(([k, v]) => <li key={k} className="flex justify-between"><span>{ORDER_STATUS[k as OrderStatus]?.label ?? k}</span><strong>{String(v)}</strong></li>)}
            {d && !Object.keys(d.orders_by_status).length && <li className="text-muted">Sem pedidos no período.</li>}</ul>
          <div className="border-t border-line p-5"><Link href="/admin/lojas/aguardando" className="flex items-center gap-2 text-sm font-semibold text-primary"><Store className="size-4" /> Revisar lojas pendentes</Link></div>
        </Card>
      </div>
    </>
  );
}
