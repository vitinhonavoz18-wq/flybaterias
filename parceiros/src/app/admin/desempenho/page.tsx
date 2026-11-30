"use client";
import * as React from "react";
import { Card, PageHeader, Table, Badge } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { money, percent } from "@/lib/format";

export default function PartnersPerformance() {
  const q = useData(async () => {
    const sb = supabase();
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const [stores, offers, orders] = await Promise.all([
      sb.from("stores").select("id, trade_name, is_online").eq("status", "approved"),
      sb.from("order_offers").select("store_id, status, offered_at, responded_at").gte("offered_at", since),
      sb.from("orders").select("store_id, status, payout_cents, travel_fee_cents, assigned_at, completed_at").gte("assigned_at", since),
    ]);
    const off = must(offers) as any[]; const ord = must(orders) as any[];
    return (must(stores) as any[]).map((s) => {
      const o = off.filter((x) => x.store_id === s.id); const responded = o.filter((x) => ["accepted", "rejected", "expired"].includes(x.status));
      const acc = o.filter((x) => x.status === "accepted").length;
      const rt = o.filter((x) => x.responded_at && x.status !== "expired").map((x) => (new Date(x.responded_at).getTime() - new Date(x.offered_at).getTime()) / 1000);
      const done = ord.filter((x) => x.store_id === s.id && x.status === "finalizado");
      const dt = done.map((x) => (new Date(x.completed_at).getTime() - new Date(x.assigned_at).getTime()) / 60000);
      return { ...s, offers: o.length, rate: responded.length ? acc / responded.length : null, expired: o.filter((x) => x.status === "expired").length,
        resp: rt.length ? Math.round(rt.reduce((a, b) => a + b, 0) / rt.length) : null, done: done.length, deliv: dt.length ? Math.round(dt.reduce((a, b) => a + b, 0) / dt.length) : null,
        volume: done.reduce((a, x) => a + x.payout_cents + x.travel_fee_cents, 0) };
    }).sort((a, b) => b.done - a.done);
  }, []);
  return (
    <>
      <PageHeader title="Desempenho dos parceiros" description="Últimos 30 dias. A taxa de aceitação é um dos critérios de desempate do motor." />
      <Card><Table>
        <thead><tr><th>Loja</th><th>Ofertas</th><th>Aceitação</th><th>Sem resposta</th><th>Resposta média</th><th>Finalizados</th><th>Atendimento médio</th><th>Volume repassado</th></tr></thead>
        <tbody>{q.data?.map((s) => <tr key={s.id}><td className="font-semibold">{s.trade_name} <Badge tone={s.is_online ? "success" : "neutral"} dot>{s.is_online ? "on" : "off"}</Badge></td><td>{s.offers}</td>
          <td><Badge tone={s.rate == null ? "neutral" : s.rate >= 0.8 ? "success" : s.rate >= 0.5 ? "warning" : "danger"}>{percent(s.rate)}</Badge></td><td>{s.expired}</td><td>{s.resp != null ? `${s.resp}s` : "—"}</td><td>{s.done}</td><td>{s.deliv != null ? `${s.deliv} min` : "—"}</td><td className="tabular">{money(s.volume)}</td></tr>)}</tbody>
      </Table></Card>
    </>
  );
}
