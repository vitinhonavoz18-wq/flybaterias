"use client";
import { Alert, Card, PageHeader } from "@/components/ui";
import { BankForm } from "@/components/store-forms";
import { useStore, can } from "@/hooks/use-access";

export default function Bank() {
  const { store } = useStore();
  return (
    <>
      <PageHeader title="Dados bancários" description="Conta que recebe os repasses da FlyBaterias." />
      <Card className="p-5">{can.owner(store?.role) ? <BankForm storeId={store!.store_id} /> : <Alert tone="warning">Somente o proprietário da loja acessa os dados bancários.</Alert>}</Card>
    </>
  );
}
