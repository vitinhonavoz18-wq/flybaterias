"use client";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Badge, Card, CardHeader, Input, PageHeader, Stat, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { dateTime, money, percent } from "@/lib/format";
import { LEAD_SOURCES, LEAD_STAGES } from "@/lib/labels";
import { Users, Target, Megaphone, Coins } from "lucide-react";

export default function Marketing() {
  const { aba } = useParams<{ aba: string }>();
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = React.useState(today.slice(0, 8) + "01"); const [to, setTo] = React.useState(today);
  const f = new Date(from + "T00:00:00-03:00").toISOString(), t = new Date(to + "T23:59:59-03:00").toISOString();
  const q = useData(async () => {
    const sb = supabase();
    const [leads, orders, exp] = await Promise.all([
      sb.from("leads").select("id, name, stage, source, utm_source, utm_medium, utm_campaign, gclid, lost_reason, created_at").gte("created_at", f).lte("created_at", t).order("created_at", { ascending: false }).limit(2000),
      sb.from("orders").select("id, status, source, utm_source, utm_campaign, gclid, origin, lead_id, customer_id, created_at").gte("created_at", f).lte("created_at", t).neq("status", "cancelado").limit(5000),
      sb.from("expenses").select("amount_cents, campaign").eq("category", "trafego_pago").gte("incurred_on", from).lte("incurred_on", to),
    ]);
    return { leads: must(leads) as any[], orders: must(orders) as any[], exp: (exp.data ?? []) as any[] };
  }, [f, t]);
  const picker = <div className="flex gap-2"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" aria-label="De" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" aria-label="Até" /></div>;
  const d = q.data;
  const leads = d?.leads ?? [], orders = d?.orders ?? [];
  const spend = (d?.exp ?? []).reduce((s, e) => s + Number(e.amount_cents), 0);
  const won = leads.filter((l) => l.stage === "venda_confirmada").length;

  if (aba === "leads") return (
    <>
      <PageHeader title="Leads" description="Contatos captados. Um clique no WhatsApp é intenção, não venda." actions={<>{picker}<Link href="/admin/crm" className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-fg">Abrir CRM</Link></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-6">{LEAD_STAGES.map((s) => <Stat key={s.id} label={s.label} value={leads.filter((l) => l.stage === s.id).length} />)}</div>
      <Card><Table><thead><tr><th>Data</th><th>Nome</th><th>Origem</th><th>Campanha</th><th>Etapa</th></tr></thead>
        <tbody>{leads.slice(0, 200).map((l) => <tr key={l.id}><td>{dateTime(l.created_at)}</td><td>{l.name}</td><td>{LEAD_SOURCES[l.source]}</td><td className="text-xs">{l.utm_campaign ?? "—"}{l.gclid && <Badge className="ml-1">gclid</Badge>}</td><td>{LEAD_STAGES.find((s) => s.id === l.stage)?.label}{l.lost_reason && <div className="text-xs text-danger">{l.lost_reason}</div>}</td></tr>)}</tbody></Table></Card>
    </>
  );
  if (aba === "conversoes") {
    const lost = new Map<string, number>(); leads.filter((l) => l.lost_reason).forEach((l) => lost.set(l.lost_reason, (lost.get(l.lost_reason) ?? 0) + 1));
    return (
      <>
        <PageHeader title="Conversões" description="Funil: lead → orçamento → venda confirmada (pedido)." actions={picker} />
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Leads" value={leads.length} icon={Users} /><Stat label="Orçamentos enviados" value={leads.filter((l) => ["orcamento_enviado", "aguardando_resposta", "venda_confirmada"].includes(l.stage)).length} icon={Target} />
          <Stat label="Vendas (pedidos)" value={orders.length} icon={Coins} tone="success" /><Stat label="Conversão de leads" value={percent(leads.length ? won / leads.length : null, 1)} icon={Target} tone="success" />
        </div>
        <Card><CardHeader title="Motivos de perda" /><ul className="space-y-1.5 p-5 text-sm">{[...lost.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><strong>{v}</strong></li>)}{!lost.size && <li className="text-muted">Sem perdas registradas.</li>}</ul></Card>
      </>
    );
  }
  if (aba === "campanhas") {
    const byCamp = new Map<string, { orders: number; leads: number; spend: number }>();
    const k = (v?: string | null) => v || "(sem campanha)";
    leads.forEach((l) => { const r = byCamp.get(k(l.utm_campaign)) ?? { orders: 0, leads: 0, spend: 0 }; r.leads++; byCamp.set(k(l.utm_campaign), r); });
    orders.forEach((o) => { const r = byCamp.get(k(o.utm_campaign)) ?? { orders: 0, leads: 0, spend: 0 }; r.orders++; byCamp.set(k(o.utm_campaign), r); });
    (d?.exp ?? []).forEach((e) => { const r = byCamp.get(k(e.campaign)) ?? { orders: 0, leads: 0, spend: 0 }; r.spend += Number(e.amount_cents); byCamp.set(k(e.campaign), r); });
    return (
      <>
        <PageHeader title="Campanhas e custo de aquisição" description="Investimento lançado em Despesas → Tráfego pago, cruzado com leads e pedidos pela UTM." actions={picker} />
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4"><Stat label="Investimento" value={money(spend)} icon={Megaphone} /><Stat label="Pedidos" value={orders.length} /><Stat label="CAC médio" value={orders.length ? money(Math.round(spend / orders.length)) : "—"} /><Stat label="Custo por lead" value={leads.length ? money(Math.round(spend / leads.length)) : "—"} /></div>
        <Card><Table><thead><tr><th>Campanha</th><th>Investimento</th><th>Leads</th><th>Pedidos</th><th>CAC</th></tr></thead>
          <tbody>{[...byCamp.entries()].map(([c, r]) => <tr key={c}><td className="font-medium">{c}</td><td className="tabular">{money(r.spend)}</td><td>{r.leads}</td><td>{r.orders}</td><td className="tabular">{r.orders && r.spend ? money(Math.round(r.spend / r.orders)) : "—"}</td></tr>)}</tbody></Table></Card>
      </>
    );
  }
  const src = new Map<string, number>();
  orders.forEach((o) => { const key = o.gclid ? "Google Ads (gclid)" : o.utm_source ? `UTM: ${o.utm_source}` : o.origin ? o.origin : o.source === "api" ? "Site (API)" : "Atendimento direto"; src.set(key, (src.get(key) ?? 0) + 1); });
  return (
    <>
      <PageHeader title="Origem das vendas" actions={picker} />
      <Card><Table><thead><tr><th>Origem</th><th>Pedidos</th><th>%</th></tr></thead><tbody>{[...src.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td><td>{percent(v / orders.length)}</td></tr>)}</tbody></Table></Card>
    </>
  );
}
