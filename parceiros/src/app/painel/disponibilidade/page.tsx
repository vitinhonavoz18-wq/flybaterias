"use client";
import { Card, CardHeader, PageHeader, Skeleton, Alert, Badge } from "@/components/ui";
import { OperationForm } from "@/components/store-forms";
import { useStoreRow } from "@/components/painel/use-store-row";
import { OnlineToggle, CooldownCountdown, useStorePanel } from "@/components/painel/store-status";
import { useStore, can } from "@/hooks/use-access";

export default function Availability() {
  const row = useStoreRow();
  const { store } = useStore();
  const { panel, reload } = useStorePanel();
  return (
    <>
      <PageHeader title="Disponibilidade" description="Controle quando e quanto sua loja pode atender." />
      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-center gap-4">
          <OnlineToggle />
          <CooldownCountdown />
        </div>
        {panel && (
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <Badge tone={panel.is_open_now ? "success" : "warning"}>{panel.is_open_now ? "Dentro do horário" : "Fora do horário de atendimento"}</Badge>
            <Badge tone="info">Capacidade: {panel.active_orders}/{panel.max_concurrent_orders} pedidos</Badge>
            <Badge>Intervalo após aceite: {panel.cooldown_minutes} min</Badge>
          </div>
        )}
        <Alert tone="info" className="mt-4">Sua loja só recebe pedidos quando está <strong>online</strong>, <strong>dentro do horário</strong>, com <strong>capacidade livre</strong> e fora do <strong>intervalo</strong> de distribuição. O intervalo é controlado pelo servidor e continua correto mesmo se você fechar o navegador.</Alert>
      </Card>
      {can.manageStore(store?.role) && (
        <Card>
          <CardHeader title="Capacidade e horários" />
          <div className="p-5">{row.data ? <OperationForm store={row.data} onSaved={() => { row.reload(); reload(); }} /> : <Skeleton className="h-64" />}</div>
        </Card>
      )}
    </>
  );
}
