"use client";
import * as React from "react";
import { ArrowDownUp, FileDown } from "lucide-react";
import { Badge, Card, EmptyState, Modal, PageHeader, Table, Button } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { date, dateTime, money } from "@/lib/format";

export default function Payouts() {
  const { store } = useStore();
  const id = store!.store_id;
  const list = useData(async () => must(await supabase().from("payouts").select("*").eq("store_id", id).order("created_at", { ascending: false })) as any[], [id]);
  const [open, setOpen] = React.useState<any | null>(null);
  const items = useData(async () => open ? must(await supabase().from("payout_items").select("*, orders(number, completed_at)").eq("payout_id", open.id)) as any[] : [], [open?.id]);
  return (
    <>
      <PageHeader title="Meus repasses" description="Pagamentos programados e realizados pela FlyBaterias para a sua conta." />
      <Card>
        {!list.data?.length ? <EmptyState icon={ArrowDownUp} title="Nenhum repasse ainda" description="Após a conclusão e validação dos pedidos, os repasses aparecem aqui." /> : (
          <Table>
            <thead><tr><th>Repasse</th><th>Programado para</th><th>Valor</th><th>Status</th><th>Pago em</th><th>Referência</th><th></th></tr></thead>
            <tbody>{list.data.map((p) => (
              <tr key={p.id}><td className="font-semibold">#{p.number}</td><td>{p.scheduled_for ? date(p.scheduled_for + "T12:00:00") : "—"}</td><td className="tabular font-bold">{money(p.amount_cents)}</td>
                <td><Badge tone={p.status === "realizado" ? "success" : p.status === "cancelado" ? "danger" : "info"}>{p.status === "realizado" ? "Realizado" : p.status === "cancelado" ? "Cancelado" : "Programado"}</Badge></td>
                <td>{dateTime(p.paid_at)}</td><td className="text-xs">{p.reference ?? "—"}</td><td><Button size="sm" variant="ghost" onClick={() => setOpen(p)}>Pedidos</Button></td></tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <Modal open={!!open} onOpenChange={(v) => !v && setOpen(null)} title={`Repasse #${open?.number ?? ""}`} description="Pedidos incluídos neste repasse">
        <ul className="divide-y divide-line text-sm">{items.data?.map((i) => <li key={i.order_id} className="flex justify-between py-2"><span>Pedido #{i.orders?.number} · {dateTime(i.orders?.completed_at)}</span><strong className="tabular">{money(i.amount_cents)}</strong></li>)}</ul>
        {open?.proof_path && <p className="mt-3 flex items-center gap-1.5 text-xs text-muted"><FileDown className="size-4" /> Comprovante anexado pelo financeiro.</p>}
      </Modal>
    </>
  );
}
