"use client";
import * as React from "react";
import { CalendarClock, CheckCircle2, Clock, Hourglass, Wallet, Scale, Sun } from "lucide-react";
import { Alert, Badge, Card, CardHeader, PageHeader, Stat, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { dateTime, money } from "@/lib/format";
import { PAYOUT_STATUS } from "@/lib/labels";
import { TIMEZONE } from "@/lib/env";

export default function FinanceOverview() {
  const { store } = useStore();
  const id = store!.store_id;
  const q = useData(async () => {
    const sb = supabase();
    const monthStart = new Date(new Date().toLocaleString("en-US", { timeZone: TIMEZONE })); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const dayStart = new Date(new Date().toLocaleString("en-US", { timeZone: TIMEZONE })); dayStart.setHours(0, 0, 0, 0);
    const [orders, adj] = await Promise.all([
      sb.from("orders").select("id, number, payout_cents, travel_fee_cents, payout_status, completed_at, status").eq("store_id", id).in("status", ["finalizado", "cancelado"]).order("completed_at", { ascending: false }).limit(1000),
      sb.from("financial_transactions").select("amount_cents").eq("store_id", id).eq("kind", "ajuste"),
    ]);
    const list = must(orders) as any[];
    const total = (f: (o: any) => boolean) => list.filter(f).reduce((s, o) => s + (o.payout_cents ?? 0) + (o.travel_fee_cents ?? 0), 0);
    return {
      today: total((o) => o.status === "finalizado" && new Date(o.completed_at) >= dayStart),
      month: total((o) => o.status === "finalizado" && new Date(o.completed_at) >= monthStart),
      analysis: total((o) => o.payout_status === "aguardando_validacao"),
      pending: total((o) => o.payout_status === "repasse_pendente"),
      scheduled: total((o) => o.payout_status === "repasse_programado"),
      paid: total((o) => o.payout_status === "repasse_realizado"),
      adjustments: (adj.data ?? []).reduce((s: number, x: any) => s + Number(x.amount_cents), 0),
      recent: list.filter((o) => o.status === "finalizado").slice(0, 10),
    };
  }, [id]);
  const d = q.data;
  return (
    <>
      <PageHeader title="Visão financeira" description="Repasses da sua loja. Valores pendentes NÃO são valores recebidos." />
      {q.error && <Alert tone="danger" className="mb-4">{q.error}</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat loading={!d} label="Repasses hoje" value={money(d?.today)} icon={Sun} />
        <Stat loading={!d} label="Repasses no mês" value={money(d?.month)} icon={Wallet} />
        <Stat loading={!d} label="Pedidos em análise" value={money(d?.analysis)} icon={Hourglass} tone="warning" />
        <Stat loading={!d} label="Valores pendentes" value={money(d?.pending)} icon={Clock} tone="warning" />
        <Stat loading={!d} label="Valores programados" value={money(d?.scheduled)} icon={CalendarClock} />
        <Stat loading={!d} label="Valores pagos" value={money(d?.paid)} icon={CheckCircle2} tone="success" />
        <Stat loading={!d} label="Ajustes financeiros" value={money(d?.adjustments)} icon={Scale} tone="neutral" />
      </div>
      <Card className="mt-6">
        <CardHeader title="Últimos pedidos concluídos" />
        <Table>
          <thead><tr><th>Pedido</th><th>Concluído em</th><th>Valor</th><th>Situação</th></tr></thead>
          <tbody>{d?.recent.map((o) => <tr key={o.id}><td className="font-semibold">#{o.number}</td><td>{dateTime(o.completed_at)}</td><td className="tabular font-semibold">{money(o.payout_cents + o.travel_fee_cents)}</td><td><Badge tone={PAYOUT_STATUS[o.payout_status]?.tone}>{PAYOUT_STATUS[o.payout_status]?.label}</Badge></td></tr>)}</tbody>
        </Table>
      </Card>
    </>
  );
}
