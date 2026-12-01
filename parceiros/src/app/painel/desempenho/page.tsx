"use client";
import * as React from "react";
import { BadgeDollarSign, CheckCircle2, Coins, Hourglass, Inbox, Percent, Receipt, Timer, Truck, Wallet, XCircle } from "lucide-react";
import { Card, PageHeader, Stat, Tabs } from "@/components/ui";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { supabase } from "@/lib/supabase/client";
import { money, percent } from "@/lib/format";
import { PerformanceCharts, Suggestions } from "@/components/painel/performance";

export default function Performance() {
  const { store } = useStore();
  const id = store!.store_id;
  const d = useData(async () => must(await supabase().rpc("store_dashboard", { p_store: id })) as any, [id]).data;
  const [days, setDays] = React.useState<"7" | "30" | "90">("30");
  const sales = useData(async () => must(await supabase().rpc("store_sales_summary", { p_store: id, p_days: Number(days) })) as any, [id, days]);
  const v = sales.data;
  return (
    <>
      <PageHeader title="Desempenho da loja" description="Resultados reais da sua loja e os indicadores que influenciam o desempate na distribuição." />
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold">Vendas e oportunidades</h2>
        <Tabs value={days} onChange={setDays} items={[{ id: "7", label: "7 dias" }, { id: "30", label: "30 dias" }, { id: "90", label: "90 dias" }]} />
      </div>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="sales-summary">
        <Stat loading={sales.loading} label="Oportunidades recebidas" value={v?.received} icon={Inbox} />
        <Stat loading={sales.loading} label="Aceitas" value={v?.accepted} icon={CheckCircle2} tone="success" />
        <Stat loading={sales.loading} label="Recusadas" value={v?.rejected} icon={XCircle} tone="danger" />
        <Stat loading={sales.loading} label="Expiradas" value={v?.expired} icon={Hourglass} tone="warning" />
        <Stat loading={sales.loading} label="Finalizadas" value={v?.finished} icon={Truck} tone="success" />
        <Stat loading={sales.loading} label="Conversão" value={percent(v?.conversion)} hint="Finalizadas ÷ recebidas" icon={Percent} />
        <Stat loading={sales.loading} label="Faturamento bruto" value={money(v?.gross_cents)} hint="Valor pago pelos clientes" icon={Receipt} />
        <Stat loading={sales.loading} label="Comissões FlyBaterias" value={money(v?.commission_cents)} icon={Coins} />
        <Stat loading={sales.loading} label="Valor líquido da loja" value={money(v?.net_cents)} icon={Wallet} tone="success" />
        <Stat loading={sales.loading} label="Ticket médio" value={money(v?.avg_ticket_cents)} hint={v?.avg_service_minutes != null ? `Atendimento médio: ${v.avg_service_minutes} min` : undefined} icon={BadgeDollarSign} />
      </div>
      {!!v?.top_products?.length && (
        <Card className="mb-6 p-4"><p className="mb-2 text-sm font-bold">Produtos mais vendidos</p>
          <ol className="grid gap-1.5 text-sm sm:grid-cols-2">{v.top_products.map((t: any, i: number) => <li key={t.label} className="flex justify-between rounded-lg bg-surface-2 px-3 py-1.5"><span>{i + 1}. {t.label}</span><span className="font-semibold">{t.qty}</span></li>)}</ol>
        </Card>
      )}
      <h2 className="mb-3 text-sm font-bold">Indicadores de atendimento</h2>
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
