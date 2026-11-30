"use client";
import * as React from "react";
import Link from "next/link";
import { Search, Store } from "lucide-react";
import { Badge, Card, EmptyState, Input, PageHeader, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { dateTime, maskCnpj } from "@/lib/format";
import { STORE_STATUS } from "@/lib/labels";

const FILTERS: Record<string, { title: string; statuses: string[] | null }> = {
  todas: { title: "Lojas cadastradas", statuses: null },
  aguardando: { title: "Aguardando aprovação", statuses: ["pending_approval"] },
  ativas: { title: "Lojas ativas", statuses: ["approved"] },
  suspensas: { title: "Lojas suspensas e bloqueadas", statuses: ["suspended", "blocked", "rejected"] },
};
export function StoresList({ filter }: { filter: string }) {
  const f = FILTERS[filter] ?? FILTERS.todas;
  const [q, setQ] = React.useState("");
  const list = useData(async () => {
    let query = supabase().from("stores").select("id, trade_name, cnpj, city, neighborhood, status, is_online, created_at, submitted_at, is_demo").order("submitted_at", { ascending: false, nullsFirst: false }).limit(500);
    if (f.statuses) query = query.in("status", f.statuses);
    if (q.trim()) query = query.or(`trade_name.ilike.%${q.trim()}%,cnpj.ilike.%${q.replace(/\D/g, "") || "x"}%`);
    return must(await query) as any[];
  }, [filter, q]);
  return (
    <>
      <PageHeader title={f.title} description="Aprovar, solicitar correções, rejeitar, suspender ou bloquear. Lojas não aprovadas nunca recebem pedidos reais." />
      <Card>
        <div className="border-b border-line p-4"><div className="relative max-w-md"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou CNPJ" className="pl-9" /></div></div>
        {!list.data?.length ? <EmptyState icon={Store} title="Nenhuma loja aqui" /> : (
          <Table><thead><tr><th>Loja</th><th>CNPJ</th><th>Cidade</th><th>Enviado em</th><th>Status</th></tr></thead>
            <tbody>{list.data.map((s) => (
              <tr key={s.id}><td><Link href={`/admin/lojas/loja/${s.id}`} className="font-semibold text-primary hover:underline">{s.trade_name}</Link>{s.is_demo && <Badge tone="warning" className="ml-2">demo</Badge>}<div className="text-xs text-muted">{s.neighborhood}</div></td>
                <td className="tabular">{s.cnpj ? maskCnpj(s.cnpj) : "—"}</td><td>{s.city ?? "—"}</td><td>{dateTime(s.submitted_at)}</td>
                <td><div className="flex gap-1.5"><Badge tone={STORE_STATUS[s.status]?.tone}>{STORE_STATUS[s.status]?.label}</Badge>{s.status === "approved" && <Badge tone={s.is_online ? "success" : "neutral"} dot>{s.is_online ? "Online" : "Offline"}</Badge>}</div></td></tr>
            ))}</tbody></Table>
        )}
      </Card>
    </>
  );
}
