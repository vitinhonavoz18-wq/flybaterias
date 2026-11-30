"use client";
import * as React from "react";
import { Download } from "lucide-react";
import { Button, Card, CardHeader, Input, PageHeader, Table, Tabs } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { money } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";
import { TIMEZONE } from "@/lib/env";

type Group = "produto" | "dia" | "mes";
export default function Reports() {
  const { store } = useStore();
  const id = store!.store_id;
  const [group, setGroup] = React.useState<Group>("produto");
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = React.useState(today.slice(0, 8) + "01"); const [to, setTo] = React.useState(today);
  const q = useData(async () => must(await supabase().from("orders").select("number, completed_at, payout_cents, travel_fee_cents, quantity, batteries(model, sku, brands(name))")
    .eq("store_id", id).eq("status", "finalizado").gte("completed_at", new Date(from + "T00:00:00-03:00").toISOString()).lte("completed_at", new Date(to + "T23:59:59-03:00").toISOString()).limit(5000)) as any[], [id, from, to]);
  const rows = React.useMemo(() => {
    const map = new Map<string, { key: string; orders: number; units: number; total: number }>();
    for (const o of q.data ?? []) {
      const d = new Date(o.completed_at).toLocaleDateString("pt-BR", { timeZone: TIMEZONE });
      const key = group === "produto" ? `${o.batteries.brands.name} ${o.batteries.model} (${o.batteries.sku})` : group === "dia" ? d : d.slice(3);
      const r = map.get(key) ?? { key, orders: 0, units: 0, total: 0 };
      r.orders++; r.units += o.quantity; r.total += o.payout_cents + o.travel_fee_cents;
      map.set(key, r);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [q.data, group]);
  const total = rows.reduce((s, r) => s + r.total, 0);
  return (
    <>
      <PageHeader title="Relatórios" description="Quanto sua loja recebeu por produto, pedido e período." actions={<Button variant="secondary" onClick={() => downloadCsv(`relatorio-${group}.csv`, [["Agrupamento", "Pedidos", "Unidades", "Total"], ...rows.map((r) => [r.key, r.orders, r.units, (r.total / 100).toFixed(2).replace(".", ",")])])}><Download className="size-4" /> Exportar</Button>} />
      <Card>
        <CardHeader title={`Total no período: ${money(total)}`} action={<Tabs value={group} onChange={setGroup} items={[{ id: "produto", label: "Por produto" }, { id: "dia", label: "Por dia" }, { id: "mes", label: "Por mês" }]} />} />
        <div className="flex flex-wrap gap-3 border-b border-line p-4"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-44" aria-label="De" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-44" aria-label="Até" /></div>
        <Table><thead><tr><th>{group === "produto" ? "Produto" : "Período"}</th><th>Pedidos</th><th>Unidades</th><th className="text-right">Total recebido/a receber</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.key}><td className="font-medium">{r.key}</td><td>{r.orders}</td><td>{r.units}</td><td className="tabular text-right font-semibold">{money(r.total)}</td></tr>)}</tbody></Table>
      </Card>
    </>
  );
}
