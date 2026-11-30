"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import { Lightbulb, TrendingUp, PackageX, Timer, CheckCircle2 } from "lucide-react";
import { Card, CardHeader, Skeleton, Tabs } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";

const MoneyArea = dynamic(() => import("@/components/charts/bar-area").then((m) => m.MoneyArea), { ssr: false, loading: () => <Skeleton className="h-60" /> });
const CountBars = dynamic(() => import("@/components/charts/bar-area").then((m) => m.CountBars), { ssr: false, loading: () => <Skeleton className="h-60" /> });

type Period = "day" | "week" | "month" | "year";
export function PerformanceCharts({ storeId }: { storeId: string }) {
  const [period, setPeriod] = React.useState<Period>("day");
  const ts = useData(async () => must(await supabase().rpc("store_timeseries", { p_store: storeId, p_period: period })) as any[], [storeId, period]);
  return (
    <Card>
      <CardHeader title="Desempenho da minha loja" description="Pedidos finalizados e repasses no período" action={
        <Tabs value={period} onChange={setPeriod} items={[{ id: "day", label: "Diário" }, { id: "week", label: "Semanal" }, { id: "month", label: "Mensal" }, { id: "year", label: "Anual" }]} />
      } />
      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <div><p className="mb-2 text-sm font-medium text-muted">Repasses (R$)</p>{ts.data ? <MoneyArea data={ts.data} dataKey="payout_cents" /> : <Skeleton className="h-60" />}</div>
        <div><p className="mb-2 text-sm font-medium text-muted">Pedidos finalizados</p>{ts.data ? <CountBars data={ts.data} dataKey="orders" /> : <Skeleton className="h-60" />}</div>
      </div>
    </Card>
  );
}

/** Sugestões geradas a partir dos dados reais da loja */
export function Suggestions({ d }: { d: any }) {
  const tips: { icon: React.ElementType; text: string; tone: string }[] = [];
  if (d.products_out_of_stock > 0) tips.push({ icon: PackageX, tone: "text-danger", text: `Você possui ${d.products_out_of_stock} produto(s) ativo(s) sem estoque informado. Atualize para não perder oportunidades.` });
  if (d.products_low_stock > 0) tips.push({ icon: PackageX, tone: "text-warning", text: `${d.products_low_stock} produto(s) com estoque baixo.` });
  if (d.products_active < 5) tips.push({ icon: Lightbulb, tone: "text-primary", text: "Mantenha seu catálogo atualizado e com mais modelos para aumentar suas oportunidades." });
  if (d.acceptance_rate != null && d.acceptance_rate_prev != null && d.acceptance_rate > d.acceptance_rate_prev) tips.push({ icon: TrendingUp, tone: "text-success", text: "Sua taxa de aceitação melhorou neste mês. Continue assim!" });
  if (d.acceptance_rate != null && d.acceptance_rate < 0.7) tips.push({ icon: CheckCircle2, tone: "text-warning", text: "Sua taxa de aceitação está abaixo de 70%. Fique offline quando não puder atender para evitar recusas." });
  if (d.avg_response_seconds != null && d.avg_response_seconds > 30) tips.push({ icon: Timer, tone: "text-warning", text: `Reduza seu tempo de resposta (média atual: ${d.avg_response_seconds}s) para melhorar sua operação.` });
  if (!tips.length) tips.push({ icon: CheckCircle2, tone: "text-success", text: "Tudo certo por aqui! Sua operação está em dia." });
  return (
    <Card>
      <CardHeader title="Sugestões para sua loja" />
      <ul className="space-y-3 p-5">
        {tips.map((t, i) => <li key={i} className="flex gap-3 text-sm"><t.icon className={`mt-0.5 size-4 shrink-0 ${t.tone}`} />{t.text}</li>)}
      </ul>
    </Card>
  );
}
