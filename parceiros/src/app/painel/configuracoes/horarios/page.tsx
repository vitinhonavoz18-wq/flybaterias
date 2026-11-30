"use client";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { OperationForm } from "@/components/store-forms";
import { useStoreRow } from "@/components/painel/use-store-row";

export default function Hours() {
  const row = useStoreRow();
  return (
    <>
      <PageHeader title="Horários de atendimento" description="Fora destes horários sua loja não recebe pedidos automáticos (horário de Salvador)." />
      <Card className="p-5">{row.data ? <OperationForm store={row.data} onSaved={row.reload} /> : <Skeleton className="h-80" />}</Card>
    </>
  );
}
