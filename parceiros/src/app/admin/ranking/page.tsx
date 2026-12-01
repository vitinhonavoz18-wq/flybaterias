"use client";
import * as React from "react";
import { Search, Trophy } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, Input, PageHeader, Skeleton, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData } from "@/hooks/use-data";
import { dateTime, money } from "@/lib/format";
import { TECHNOLOGY } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Ranking IDENTIFICADO: somente equipe FlyBaterias (a função do banco recusa qualquer outro perfil) */
export default function AdminRankingPage() {
  const [q, setQ] = React.useState("");
  const data = useData(async () => {
    const { data, error } = await supabase().rpc("admin_competitiveness", { p_battery: null });
    if (error) throw error;
    return data as any[];
  }, []);
  const list = (data.data ?? []).filter((b) => !q || `${b.label} ${b.sku} ${b.offers.map((o: any) => o.store).join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Ranking de competitividade" description="Visão completa e identificada por produto: lojas, preços, posição, estoque e última alteração. Os parceiros só veem posições anônimas." />
      <div className="relative mb-4 max-w-sm"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Produto, SKU ou loja" className="pl-9" /></div>
      {data.loading && !data.data && <Skeleton className="h-64" />}
      {data.data && !list.length && <Card><EmptyState icon={Trophy} title="Nenhum produto com ofertas ativas" /></Card>}
      <div className="space-y-4">
        {list.map((b) => (
          <Card key={b.battery_id}>
            <CardHeader title={b.label} description={`${b.sku} · ${b.ampere_hours}Ah · ${TECHNOLOGY[b.technology] ?? b.technology} · ${b.offers.length} oferta(s)`} />
            <Table>
              <thead><tr><th>Pos.</th><th>Loja</th><th>Cidade</th><th>Repasse</th><th>Valor final</th><th>Estoque</th><th>Situação</th><th>Última alteração</th></tr></thead>
              <tbody>
                {b.offers.map((o: any) => (
                  <tr key={o.store_id}>
                    <td className="font-bold">{o.rank ? `${o.rank}º/${o.total}` : "—"}</td>
                    <td className="font-medium">{o.store}</td>
                    <td>{o.city}</td>
                    <td className="tabular">{money(o.payout_cents)}</td>
                    <td className="tabular font-semibold">{money(o.effective_cents)}</td>
                    <td className={cn("tabular", o.available <= 0 && "text-danger")}>{o.available}</td>
                    <td>{o.online ? <Badge tone="success">Online</Badge> : <Badge>Offline</Badge>}</td>
                    <td className="text-xs text-muted">{o.last_change ? `${money(o.last_change.old)} → ${money(o.last_change.new)} · ${dateTime(o.last_change.at)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        ))}
      </div>
    </>
  );
}
