"use client";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { AreasEditor } from "@/components/store-forms";
import { useStoreRow } from "@/components/painel/use-store-row";

export default function Areas() {
  const row = useStoreRow();
  return (
    <>
      <PageHeader title="Áreas de atendimento" description="Defina por cidade, bairro, faixa de CEP ou raio em km. Pedidos fora dessas áreas não são enviados para sua loja." />
      <Card className="p-5">{row.data ? <AreasEditor store={row.data} /> : <Skeleton className="h-64" />}</Card>
    </>
  );
}
