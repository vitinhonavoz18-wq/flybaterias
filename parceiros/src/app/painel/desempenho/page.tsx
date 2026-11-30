"use client";
import { Percent, Timer, Truck, XCircle } from "lucide-react";
import { PageHeader, Stat } from "@/components/ui";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { supabase } from "@/lib/supabase/client";
import { percent } from "@/lib/format";
import { PerformanceCharts, Suggestions } from "@/components/painel/performance";

export default function Performance() {
  const { store } = useStore();
  const id = store!.store_id;
  const d = useData(async () => must(await supabase().rpc("store_dashboard", { p_store: id })) as any, [id]).data;
  return (
    <>
      <PageHeader title="Desempenho" description="Indicadores que influenciam o desempate na distribuição de pedidos." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat loading={!d} label="Taxa de aceitação (30 dias)" value={percent(d?.acceptance_rate)} hint={d?.acceptance_rate_prev != null ? `Mês anterior: ${percent(d.acceptance_rate_prev)}` : undefined} icon={Percent} tone="success" />
        <Stat loading={!d} label="Tempo médio de resposta" value={d?.avg_response_seconds != null ? `${d.avg_response_seconds}s` : "—"} icon={Timer} />
        <Stat loading={!d} label="Tempo médio de atendimento" value={d?.avg_delivery_minutes != null ? `${d.avg_delivery_minutes} min` : "—"} icon={Truck} />
        <Stat loading={!d} label="Recusas/expirações no mês" value={d?.rejected_month} icon={XCircle} tone="danger" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]"><PerformanceCharts storeId={id} />{d && <Suggestions d={d} />}</div>
    </>
  );
}
