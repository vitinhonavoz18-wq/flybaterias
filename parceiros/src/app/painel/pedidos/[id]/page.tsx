"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { OrderDetail } from "@/components/painel/order-detail";

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <>
      <PageHeader title="Detalhes do pedido" actions={<Link href="/painel/pedidos" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary"><ArrowLeft className="size-4" /> Voltar</Link>} />
      <Card className="mx-auto max-w-3xl"><OrderDetail orderId={id} /></Card>
    </>
  );
}
