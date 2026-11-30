"use client";
import * as React from "react";
import { Plus, AlertOctagon } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Table, Tabs, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useAccess } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { dateTime } from "@/lib/format";
import { INCIDENT_KINDS } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";

const ST: Record<string, [string, any]> = { aberta: ["Aberta", "danger"], em_analise: ["Em análise", "warning"], aguardando_parceiro: ["Aguardando parceiro", "info"], resolvida: ["Resolvida", "success"], encerrada: ["Encerrada", "neutral"] };
export default function Incidents() {
  const toast = useToast();
  const { user } = useAccess();
  const [tab, setTab] = React.useState("abertas");
  const list = useData(async () => {
    let q = supabase().from("incidents").select("*, orders(number), stores(trade_name)").order("created_at", { ascending: false }).limit(200);
    q = tab === "abertas" ? q.not("status", "in", "(resolvida,encerrada)") : q.in("status", ["resolvida", "encerrada"]);
    return must(await q) as any[];
  }, [tab]);
  const [open, setOpen] = React.useState<any | null>(null);
  const [note, setNote] = React.useState("");
  const events = useData(async () => open?.id ? must(await supabase().from("incident_events").select("*").eq("incident_id", open.id).order("created_at")) as any[] : [], [open?.id]);

  async function save() {
    let orderRow: any = null;
    if (open.order_number) {
      const { data } = await supabase().from("orders").select("id, store_id, customer_id, battery_serial").eq("number", Number(open.order_number)).maybeSingle();
      if (!data) return toast.error("Pedido não encontrado");
      orderRow = data;
    }
    const row = { kind: open.kind, status: open.status, description: open.description, battery_serial: open.battery_serial || orderRow?.battery_serial || null,
      due_at: open.due_at ? new Date(open.due_at).toISOString() : null, resolution: open.resolution || null,
      ...(orderRow ? { order_id: orderRow.id, store_id: orderRow.store_id, customer_id: orderRow.customer_id } : {}) };
    if (!row.description?.trim()) return toast.error("Descreva a ocorrência");
    const r = open.id ? await supabase().from("incidents").update(row).eq("id", open.id) : await supabase().from("incidents").insert({ ...row, created_by: user?.id });
    if (r.error) return toast.error("Erro", errorMessage(r.error));
    toast.success("Ocorrência salva"); setOpen(null); list.reload();
  }
  async function addNote() {
    if (!note.trim()) return;
    const { error } = await supabase().from("incident_events").insert({ incident_id: open.id, author_id: user?.id, note });
    if (error) return toast.error("Erro", errorMessage(error));
    setNote(""); events.reload();
  }
  return (
    <>
      <PageHeader title="Ocorrências e pós-venda" description="Garantias, defeitos, atrasos, reclamações, cancelamentos, devoluções e estornos — controle centralizado." actions={<Button onClick={() => setOpen({ kind: "garantia", status: "aberta", description: "" })}><Plus className="size-4" /> Nova ocorrência</Button>} />
      <Tabs className="mb-4 w-fit" value={tab} onChange={setTab} items={[{ id: "abertas", label: "Em aberto" }, { id: "fechadas", label: "Resolvidas" }]} />
      <Card>
        {!list.data?.length ? <EmptyState icon={AlertOctagon} title="Nenhuma ocorrência" /> : (
          <Table><thead><tr><th>#</th><th>Tipo</th><th>Pedido</th><th>Fornecedor</th><th>Prazo</th><th>Status</th></tr></thead>
            <tbody>{list.data.map((i) => (
              <tr key={i.id} className="cursor-pointer" onClick={() => setOpen({ ...i, order_number: i.orders?.number ?? "", due_at: i.due_at ? i.due_at.slice(0, 16) : "" })}>
                <td className="font-semibold">{i.number}</td><td>{INCIDENT_KINDS[i.kind]}<div className="line-clamp-1 text-xs text-muted">{i.description}</div></td><td>{i.orders?.number ? `#${i.orders.number}` : "—"}</td>
                <td>{i.stores?.trade_name ?? "—"}</td><td className={i.due_at && new Date(i.due_at) < new Date() && !["resolvida", "encerrada"].includes(i.status) ? "font-semibold text-danger" : ""}>{dateTime(i.due_at)}</td><td><Badge tone={ST[i.status][1]}>{ST[i.status][0]}</Badge></td>
              </tr>))}</tbody></Table>
        )}
      </Card>
      {open && (
        <Modal open onOpenChange={(o) => !o && setOpen(null)} size="lg" title={open.id ? `Ocorrência ${open.number}` : "Nova ocorrência"} footer={<Button onClick={save}>Salvar</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo"><Select value={open.kind} onChange={(e) => setOpen({ ...open, kind: e.target.value })}>{Object.entries(INCIDENT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Status"><Select value={open.status} onChange={(e) => setOpen({ ...open, status: e.target.value })}>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</Select></Field>
            <Field label="Nº do pedido" hint="Vincula cliente, produto e fornecedor automaticamente"><Input value={open.order_number ?? ""} onChange={(e) => setOpen({ ...open, order_number: e.target.value.replace(/\D/g, "") })} /></Field>
            <Field label="Número de série"><Input value={open.battery_serial ?? ""} onChange={(e) => setOpen({ ...open, battery_serial: e.target.value })} /></Field>
            <Field label="Prazo"><Input type="datetime-local" value={open.due_at ?? ""} onChange={(e) => setOpen({ ...open, due_at: e.target.value })} /></Field>
            <Field className="sm:col-span-2" label="Descrição"><Textarea value={open.description} onChange={(e) => setOpen({ ...open, description: e.target.value })} /></Field>
            <Field className="sm:col-span-2" label="Resolução"><Textarea value={open.resolution ?? ""} onChange={(e) => setOpen({ ...open, resolution: e.target.value })} /></Field>
          </div>
          {open.id && <div className="mt-6">
            <p className="mb-2 text-sm font-bold">Histórico</p>
            <ul className="space-y-2 text-sm">{events.data?.map((e) => <li key={e.id} className="rounded-lg bg-surface-2 p-2.5"><p>{e.note}</p><p className="text-xs text-muted">{dateTime(e.created_at)}</p></li>)}</ul>
            <div className="mt-2 flex gap-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Adicionar atualização…" /><Button variant="secondary" onClick={addNote}>Registrar</Button></div>
          </div>}
        </Modal>
      )}
    </>
  );
}
