"use client";
import * as React from "react";
import Link from "next/link";
import { ClipboardCheck, Loader, CheckCircle2, XCircle, Wallet, PiggyBank, TrendingUp, Percent, Timer, Truck, Package, PackageX, ArrowRight } from "lucide-react";
import { PageHeader, Stat, Badge, buttonClass, Alert } from "@/components/ui";
import { useAccess, useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { supabase } from "@/lib/supabase/client";
import { money, percent, firstName } from "@/lib/format";
import { CooldownCountdown, useStorePanel } from "@/components/painel/store-status";
import { PerformanceCharts, Suggestions } from "@/components/painel/performance";

export default function Dashboard() {
  const { store } = useStore();
  const { profile } = useAccess();
  const { panel } = useStorePanel();
  const id = store!.store_id;
  const dash = useData(async () => must(await supabase().rpc("store_dashboard", { p_store: id })) as any, [id]);
  useRealtime("dash", [{ table: "orders", filter: `store_id=eq.${id}` }], dash.reload);
  const d = dash.data;
  const hour = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Bahia" }).format(new Date()));
  const greet = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";

  return (
    <>
      <PageHeader
        title={`${greet}, ${firstName(profile?.full_name) || "parceiro"}!`}
        description={<span className="flex flex-wrap items-center gap-2">{store!.name}
          {panel && <Badge tone={panel.is_online ? "success" : "neutral"} dot>{panel.is_online ? "Online" : "Offline"}</Badge>}
          {panel && !panel.is_open_now && panel.is_online && <Badge tone="warning">Fora do horário de atendimento</Badge>}
          {panel && <Badge tone="info">{panel.active_orders}/{panel.max_concurrent_orders} pedidos em andamento</Badge>}</span>}
        actions={<Link href="/painel/pedidos" className={buttonClass("primary")}>Ver pedidos <ArrowRight className="size-4" /></Link>}
      />
      <div className="mb-6"><CooldownCountdown /></div>
      {dash.error && <Alert tone="danger" className="mb-6">{dash.error}</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat loading={!d} label="Pedidos recebidos hoje" value={d?.orders_today} icon={ClipboardCheck} />
        <Stat loading={!d} label="Em andamento" value={d?.in_progress} icon={Loader} tone="warning" />
        <Stat loading={!d} label="Finalizados no mês" value={d?.completed_month} icon={CheckCircle2} tone="success" />
        <Stat loading={!d} label="Recusados/expirados no mês" value={d?.rejected_month} icon={XCircle} tone="danger" />
        <Stat loading={!d} label="Valor a receber" value={money(d?.to_receive_cents)} icon={Wallet} tone="warning" hint="Concluídos, ainda não pagos" />
        <Stat loading={!d} label="Valor recebido" value={money(d?.received_cents)} icon={PiggyBank} tone="success" hint="Repasses realizados" />
        <Stat loading={!d} label="Faturamento em repasses (mês)" value={money(d?.payout_revenue_month_cents)} icon={TrendingUp} />
        <Stat loading={!d} label="Taxa de aceitação (30 dias)" value={percent(d?.acceptance_rate)} icon={Percent} tone="success" />
        <Stat loading={!d} label="Tempo médio de resposta" value={d?.avg_response_seconds != null ? `${d.avg_response_seconds}s` : "—"} icon={Timer} />
        <Stat loading={!d} label="Tempo médio de entrega" value={d?.avg_delivery_minutes != null ? `${d.avg_delivery_minutes} min` : "—"} icon={Truck} />
        <Stat loading={!d} label="Produtos ativos" value={d?.products_active} icon={Package} />
        <Stat loading={!d} label="Produtos sem estoque" value={d?.products_out_of_stock} icon={PackageX} tone={d?.products_out_of_stock ? "danger" : "neutral"} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_360px]">
        <PerformanceCharts storeId={id} />
        {d && <Suggestions d={d} />}
      </div>
    </>
  );
}
