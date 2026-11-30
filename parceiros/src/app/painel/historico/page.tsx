"use client";
import * as React from "react";
import { Download, Search } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, Sheet, Skeleton, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { dateTime, money } from "@/lib/format";
import { ORDER_STATUS, PAYOUT_STATUS, type OrderStatus } from "@/lib/labels";
import { downloadCsv } from "@/lib/utils";
import { OrderDetail, ORDER_SELECT } from "@/components/painel/order-detail";

const PAGE = 25;
export default function HistoryPage() {
  const { store } = useStore();
  const id = store!.store_id;
  const [status, setStatus] = React.useState("");
  const [q, setQ] = React.useState("");
  const [from, setFrom] = React.useState(""); const [to, setTo] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [open, setOpen] = React.useState<string | null>(null);

  const build = React.useCallback(() => {
    let query = supabase().from("orders").select(ORDER_SELECT, { count: "exact" }).eq("store_id", id).order("assigned_at", { ascending: false });
    if (status) query = query.eq("status", status);
    if (from) query = query.gte("assigned_at", new Date(from + "T00:00:00-03:00").toISOString());
    if (to) query = query.lte("assigned_at", new Date(to + "T23:59:59-03:00").toISOString());
    if (q.trim()) {
      const n = Number(q.replace(/\D/g, ""));
      query = n ? query.eq("number", n) : query.ilike("customer_name", `%${q.trim()}%`);
    }
    return query;
  }, [id, status, from, to, q]);
  const data = useData(async () => { const r = await build().range(page * PAGE, page * PAGE + PAGE - 1); return { rows: must(r) as any[], count: r.count ?? 0 }; }, [build, page]);

  async function exportCsv() {
    const rows = must(await build().limit(5000)) as any[];
    downloadCsv(`pedidos-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Pedido", "Data", "Status", "Cliente", "Bairro", "Bateria", "SKU", "Repasse", "Deslocamento", "Situação do repasse"],
      ...rows.map((o) => [o.number, dateTime(o.assigned_at), ORDER_STATUS[o.status as OrderStatus]?.label, o.customer_name, o.neighborhood, `${o.batteries?.brands?.name} ${o.batteries?.model}`, o.batteries?.sku, (o.payout_cents / 100).toFixed(2).replace(".", ","), (o.travel_fee_cents / 100).toFixed(2).replace(".", ","), PAYOUT_STATUS[o.payout_status]?.label]),
    ]);
  }

  return (
    <>
      <PageHeader title="Histórico de pedidos" description="Todos os pedidos atendidos pela sua loja." actions={<Button variant="secondary" onClick={exportCsv}><Download className="size-4" /> Exportar CSV</Button>} />
      <Card>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-[1fr_180px_150px_150px]">
          <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Nº do pedido ou nome do cliente" className="pl-9" /></div>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="">Todos os status</option>{Object.entries(ORDER_STATUS).filter(([k]) => !["aguardando_distribuicao", "aguardando_aceite", "intervencao_manual"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} aria-label="De" />
          <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} aria-label="Até" />
        </div>
        {data.loading && !data.data ? <div className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div> : !data.data?.rows.length ? <EmptyState title="Nenhum pedido encontrado" description="Ajuste os filtros ou aguarde novos pedidos." /> : (
          <Table>
            <thead><tr><th>Pedido</th><th>Data</th><th>Cliente</th><th>Bateria</th><th>Repasse</th><th>Status</th><th>Repasse</th></tr></thead>
            <tbody>
              {data.data.rows.map((o) => (
                <tr key={o.id} className="cursor-pointer" onClick={() => setOpen(o.id)}>
                  <td className="font-semibold">#{o.number}</td><td className="whitespace-nowrap">{dateTime(o.assigned_at)}</td><td>{o.customer_name}<div className="text-xs text-muted">{o.neighborhood}</div></td>
                  <td>{o.batteries?.brands?.name} {o.batteries?.model}</td><td className="tabular font-semibold">{money(o.payout_cents + o.travel_fee_cents)}</td>
                  <td><Badge tone={ORDER_STATUS[o.status as OrderStatus]?.tone}>{ORDER_STATUS[o.status as OrderStatus]?.label}</Badge></td>
                  <td><Badge tone={PAYOUT_STATUS[o.payout_status]?.tone}>{PAYOUT_STATUS[o.payout_status]?.label}</Badge></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
          <span className="text-muted">{data.data?.count ?? 0} pedido(s)</span>
          <div className="flex gap-2"><Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button><Button size="sm" variant="secondary" disabled={(page + 1) * PAGE >= (data.data?.count ?? 0)} onClick={() => setPage(page + 1)}>Próxima</Button></div>
        </div>
      </Card>
      <Sheet open={!!open} onOpenChange={(v) => !v && setOpen(null)} title="Detalhes do pedido">{open && <OrderDetail orderId={open} />}</Sheet>
    </>
  );
}
