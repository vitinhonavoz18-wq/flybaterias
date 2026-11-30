"use client";
import * as React from "react";
import { Download, ReceiptText } from "lucide-react";
import { Button, Card, EmptyState, Input, PageHeader, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { dateTime, money } from "@/lib/format";
import { downloadCsv, cn } from "@/lib/utils";

const KIND: Record<string, string> = { repasse_devido: "Crédito de repasse (pedido concluído)", repasse_pago: "Repasse pago", ajuste: "Ajuste", estorno: "Estorno" };
export default function Statement() {
  const { store } = useStore();
  const id = store!.store_id;
  const [from, setFrom] = React.useState(""); const [to, setTo] = React.useState("");
  const q = useData(async () => {
    let query = supabase().from("financial_transactions").select("*, orders(number)").eq("store_id", id).eq("account", "store_payable").order("created_at", { ascending: false }).limit(1000);
    if (from) query = query.gte("created_at", new Date(from + "T00:00:00-03:00").toISOString());
    if (to) query = query.lte("created_at", new Date(to + "T23:59:59-03:00").toISOString());
    return must(await query) as any[];
  }, [id, from, to]);
  const rows = q.data ?? [];
  // Saldo acumulado (do mais recente para o mais antigo), sem variáveis mutáveis
  const total = rows.reduce((s, r) => s + Number(r.amount_cents), 0);
  const withBalance = rows.map((r, i) => ({ ...r, balance: total - rows.slice(0, i).reduce((s, x) => s + Number(x.amount_cents), 0) }));
  return (
    <>
      <PageHeader title="Extrato financeiro" description="Todos os lançamentos da sua loja. Lançamentos não são apagados: correções aparecem como ajustes." actions={
        <Button variant="secondary" onClick={() => downloadCsv(`extrato-${new Date().toISOString().slice(0, 10)}.csv`, [["Data", "Descrição", "Pedido", "Valor", "Saldo a receber"], ...withBalance.map((r) => [dateTime(r.created_at), r.description, r.orders?.number ?? "", (Number(r.amount_cents) / 100).toFixed(2).replace(".", ","), (r.balance / 100).toFixed(2).replace(".", ",")])])}><Download className="size-4" /> Exportar extrato</Button>
      } />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-line p-4"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-44" aria-label="De" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-44" aria-label="Até" /></div>
        {!rows.length ? <EmptyState icon={ReceiptText} title="Sem lançamentos no período" /> : (
          <Table>
            <thead><tr><th>Data</th><th>Lançamento</th><th>Pedido</th><th className="text-right">Valor</th><th className="text-right">Saldo a receber</th></tr></thead>
            <tbody>{withBalance.map((r) => (
              <tr key={r.id}><td className="whitespace-nowrap">{dateTime(r.created_at)}</td><td><p className="font-medium">{KIND[r.kind] ?? r.kind}</p><p className="text-xs text-muted">{r.description}</p></td><td>{r.orders?.number ? `#${r.orders.number}` : "—"}</td>
                <td className={cn("tabular text-right font-semibold", Number(r.amount_cents) >= 0 ? "text-success" : "text-danger")}>{money(r.amount_cents)}</td><td className="tabular text-right">{money(r.balance)}</td></tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
