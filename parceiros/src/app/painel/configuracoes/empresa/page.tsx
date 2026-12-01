"use client";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { CompanyForm, DocumentsForm } from "@/components/store-forms";
import { useStoreRow } from "@/components/painel/use-store-row";
import { useAccess } from "@/hooks/use-access";

export default function Company() {
  const row = useStoreRow();
  const { refresh } = useAccess();
  return (
    <>
      <PageHeader title="Minha empresa" description="Dados cadastrais, endereço e localização da loja." />
      <Card className="mb-6 p-5">{row.data ? <CompanyForm store={row.data} onSaved={() => { row.reload(); refresh({ silent: true }); }} /> : <Skeleton className="h-80" />}</Card>
      {row.data && <Card className="p-5"><h2 className="mb-4 font-bold">Documentos</h2><DocumentsForm storeId={row.data.id} /></Card>}
    </>
  );
}
