"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Badge, Card, EmptyState, Input, PageHeader, Select, Sheet, Skeleton, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { dateTime, elapsed } from "@/lib/format";
import { ORDER_STATUS, type OrderStatus } from "@/lib/labels";
import { AdminOrderDetail } from "@/components/admin/order-admin";

function Orders() {
  const params = useSearchParams(); const router = useRouter();
  const [status, setStatus] = React.useState("ativos");
  const [q, setQ] = React.useState("");
  const open = params.get("id");
  const list = useData(async () => {
    let query = supabase().from("orders").select("id, number, status, created_at, customer_name, neighborhood, is_demo, source, stores(trade_name), batteries(model, brands(name))").order("created_at", { ascending: false }).limit(200);
    if (status === "ativos") query = query.not("status", "in", "(finalizado,cancelado)");
    else if (status) query = query.eq("status", status);
    const t = q.trim();
    if (t) { const n = Number(t.replace(/\D/g, "")); query = n ? query.eq("number", n) : query.ilike("customer_name", `%${t}%`); }
    return must(await query) as any[];
  }, [status, q]);
  useRealtime("adm-orders", [{ table: "orders" }], list.reload);
  return (
    <>
      <PageHeader title="Pedidos em tempo real" description="Todos os pedidos da plataforma. Clique para ver detalhes, distribuição e ações." />
      <Card>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-[1fr_240px]">
          <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nº do pedido ou cliente" className="pl-9" /></div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="ativos">Em andamento</option><option value="">Todos</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        </div>
        {list.loading && !list.data ? <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : !list.data?.length ? <EmptyState title="Nenhum pedido" /> : (
          <Table>
            <thead><tr><th>Pedido</th><th>Criado</th><th>Cliente</th><th>Produto</th><th>Loja</th><th>Status</th></tr></thead>
            <tbody>{list.data.map((o) => (
              <tr key={o.id} className="cursor-pointer" onClick={() => router.replace(`/admin/pedidos?id=${o.id}`)}>
                <td className="font-semibold">#{o.number} {o.is_demo && <Badge tone="warning">sim</Badge>}</td><td className="whitespace-nowrap">{dateTime(o.created_at)}<div className="text-xs text-muted">há {elapsed(o.created_at)}</div></td>
                <td>{o.customer_name}<div className="text-xs text-muted">{o.neighborhood}</div></td><td>{o.batteries?.brands?.name} {o.batteries?.model}</td><td>{o.stores?.trade_name ?? "—"}</td>
                <td><Badge tone={ORDER_STATUS[o.status as OrderStatus]?.tone}>{ORDER_STATUS[o.status as OrderStatus]?.label}</Badge></td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <Sheet open={!!open} onOpenChange={(v) => !v && router.replace("/admin/pedidos")} title="Pedido" width="max-w-2xl">{open && <AdminOrderDetail orderId={open} onChanged={list.reload} />}</Sheet>
    </>
  );
}
export default function Page() { return <React.Suspense><Orders /></React.Suspense>; }
