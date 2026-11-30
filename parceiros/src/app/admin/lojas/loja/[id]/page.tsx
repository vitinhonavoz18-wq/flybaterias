"use client";
import * as React from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, FileText, ShieldAlert, Ban, RotateCcw, XCircle, Pencil } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, Field, Modal, PageHeader, Skeleton, Switch, Table, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useAccess, can } from "@/hooks/use-access";
import { dateTime, maskCep, maskCnpj, maskPhone, money, percent } from "@/lib/format";
import { ROLE_LABEL, STORE_STATUS, WEEKDAYS } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";

const ACTIONS: { id: string; label: string; icon: React.ElementType; variant: any; needs: boolean; when: string[] }[] = [
  { id: "approve", label: "Aprovar", icon: CheckCircle2, variant: "success", needs: false, when: ["pending_approval", "changes_requested", "onboarding", "rejected"] },
  { id: "request_changes", label: "Solicitar correções", icon: Pencil, variant: "secondary", needs: true, when: ["pending_approval"] },
  { id: "reject", label: "Rejeitar", icon: XCircle, variant: "danger", needs: true, when: ["pending_approval", "changes_requested"] },
  { id: "suspend", label: "Suspender", icon: ShieldAlert, variant: "secondary", needs: true, when: ["approved"] },
  { id: "block", label: "Bloquear", icon: Ban, variant: "danger", needs: true, when: ["approved", "suspended"] },
  { id: "reactivate", label: "Reativar", icon: RotateCcw, variant: "success", needs: false, when: ["suspended", "blocked"] },
];

export default function StoreAdmin() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { access } = useAccess();
  const q = useData(async () => {
    const sb = supabase();
    const [s, docs, hours, areas, members, products, bank, perf] = await Promise.all([
      sb.from("stores").select("*, profiles!stores_owner_id_fkey(full_name, email, phone, cpf)").eq("id", id).single(),
      sb.from("store_documents").select("*").eq("store_id", id).order("created_at"),
      sb.from("store_operating_hours").select("*").eq("store_id", id).order("weekday"),
      sb.from("store_service_areas").select("*").eq("store_id", id),
      sb.from("store_members").select("role, active, profiles(full_name, email)").eq("store_id", id),
      sb.from("store_products").select("payout_cents, stock_qty, active, batteries(model, sku, brands(name))").eq("store_id", id).limit(200),
      can.finance(access?.staff_role) ? sb.from("store_bank_accounts").select("*").eq("store_id", id).maybeSingle() : Promise.resolve({ data: null }),
      sb.rpc("store_dashboard", { p_store: id }),
    ]);
    return { s: must(s) as any, docs: docs.data ?? [], hours: hours.data ?? [], areas: areas.data ?? [], members: members.data ?? [], products: products.data ?? [], bank: (bank as any).data, perf: perf.data as any };
  }, [id]);
  const [action, setAction] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  if (!q.data) return <Skeleton className="h-96" />;
  const { s, docs, hours, areas, members, products, bank, perf } = q.data;
  async function review() {
    setBusy(true);
    const { error } = await supabase().rpc("review_store", { p_store: id, p_action: action, p_reason: reason || null });
    setBusy(false);
    if (error) return toast.error("Não foi possível concluir", errorMessage(error));
    toast.success("Status atualizado"); setAction(null); setReason(""); q.reload();
  }
  async function openDoc(path: string) {
    const { data, error } = await supabase().storage.from("store-documents").createSignedUrl(path, 120);
    if (error) return toast.error("Sem acesso ao arquivo", errorMessage(error));
    window.open(data.signedUrl, "_blank", "noopener");
  }
  async function docStatus(d: any, status: string) { await supabase().from("store_documents").update({ status }).eq("id", d.id); q.reload(); }
  async function block(v: boolean) {
    const { error } = await supabase().from("stores").update({ admin_block_distribution: v }).eq("id", id);
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success(v ? "Distribuição bloqueada para a loja" : "Distribuição liberada"); q.reload();
  }
  const act = ACTIONS.find((a) => a.id === action);
  return (
    <>
      <PageHeader title={s.trade_name} description={<span className="flex flex-wrap items-center gap-2"><Badge tone={STORE_STATUS[s.status]?.tone}>{STORE_STATUS[s.status]?.label}</Badge>{s.legal_name} · {s.cnpj ? maskCnpj(s.cnpj) : "sem CNPJ"}</span>}
        actions={ACTIONS.filter((a) => a.when.includes(s.status)).map((a) => <Button key={a.id} variant={a.variant} onClick={() => setAction(a.id)}><a.icon className="size-4" /> {a.label}</Button>)} />
      {s.status_reason && <Alert tone="warning" className="mb-4" title="Último motivo registrado">{s.status_reason}</Alert>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card><CardHeader title="Empresa e responsável" />
          <dl className="grid gap-3 p-5 text-sm sm:grid-cols-2">
            <I l="Responsável" v={`${s.profiles?.full_name} (${s.profiles?.email})`} /><I l="Telefone" v={maskPhone(s.phone ?? "")} />
            <I l="Endereço" v={`${s.street ?? ""}, ${s.number ?? ""} ${s.complement ?? ""} — ${s.neighborhood ?? ""}, ${s.city ?? ""}/${s.state ?? ""}`} /><I l="CEP" v={s.cep ? maskCep(s.cep) : "—"} />
            <I l="Localização" v={s.lat ? `${s.lat}, ${s.lng}` : "Não informada"} /><I l="Inscrição estadual" v={s.state_registration ?? "—"} />
            <I l="Enviado em" v={dateTime(s.submitted_at)} /><I l="Termos aceitos" v={dateTime(s.terms_accepted_at)} />
          </dl>
        </Card>
        <Card><CardHeader title="Operação" action={<label className="flex items-center gap-2 text-sm">Bloquear distribuição <Switch checked={s.admin_block_distribution} onCheckedChange={block} label="Bloquear distribuição" /></label>} />
          <dl className="grid gap-3 p-5 text-sm sm:grid-cols-3">
            <I l="Online" v={s.is_online ? "Sim" : "Não"} /><I l="24 horas" v={s.open_24h ? "Sim" : "Não"} /><I l="Capacidade" v={`${s.max_concurrent_orders} simultâneos`} />
            <I l="Entrega própria" v={s.has_own_delivery ? "Sim" : "Não"} /><I l="Instalação" v={s.does_installation ? "Sim" : "Não"} /><I l="Recolhe usada" v={s.collects_used_battery ? "Sim" : "Não"} />
            <I l="Aceitação 30d" v={percent(perf?.acceptance_rate)} /><I l="Resposta média" v={perf?.avg_response_seconds ? `${perf.avg_response_seconds}s` : "—"} /><I l="Finalizados" v={perf?.completed_total ?? 0} />
          </dl>
          {!s.open_24h && <p className="px-5 pb-4 text-xs text-muted">{hours.map((h: any) => `${WEEKDAYS[h.weekday].slice(0, 3)} ${h.opens_at.slice(0, 5)}–${h.closes_at.slice(0, 5)}`).join(" · ") || "Sem horários"}</p>}
        </Card>
        <Card><CardHeader title="Documentos" />
          <ul className="divide-y divide-line">{docs.map((d: any) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm"><FileText className="size-4 text-primary" /><button onClick={() => openDoc(d.storage_path)} className="font-medium text-primary hover:underline">{d.file_name ?? d.kind}</button>
              <Badge tone={d.status === "approved" ? "success" : d.status === "rejected" ? "danger" : "warning"}>{d.status}</Badge>
              <span className="ml-auto flex gap-1"><Button size="sm" variant="ghost" onClick={() => docStatus(d, "approved")}>Aprovar</Button><Button size="sm" variant="ghost" onClick={() => docStatus(d, "rejected")}>Recusar</Button></span></li>
          ))}{!docs.length && <li className="p-5 text-sm text-muted">Nenhum documento enviado.</li>}</ul>
        </Card>
        <Card><CardHeader title="Áreas de atendimento" />
          <ul className="space-y-1 p-5 text-sm">{areas.map((a: any) => <li key={a.id}>• {a.kind === "neighborhood" ? `${a.neighborhood}, ${a.city}` : a.kind === "city" ? a.city : a.kind === "radius" ? `Raio ${a.radius_km} km` : a.kind === "cep_range" ? `CEP ${a.cep_start}–${a.cep_end}` : "Polígono"} {a.travel_fee_cents ? `(+${money(a.travel_fee_cents)})` : ""}{!a.active && " — inativa"}</li>)}</ul>
        </Card>
        <Card><CardHeader title="Equipe" /><ul className="space-y-1 p-5 text-sm">{members.map((m: any, i: number) => <li key={i}>{m.profiles?.full_name || m.profiles?.email} — {ROLE_LABEL[m.role]}{!m.active && " (inativo)"}</li>)}</ul></Card>
        {bank !== undefined && can.finance(access?.staff_role) && <Card><CardHeader title="Dados bancários" description="Visível somente ao financeiro" />
          {bank ? <dl className="grid gap-3 p-5 text-sm sm:grid-cols-2"><I l="Titular" v={`${bank.holder_name} (${bank.holder_document})`} /><I l="Banco" v={bank.bank_name} /><I l="Agência / conta" v={`${bank.agency} / ${bank.account} (${bank.account_type})`} /><I l="Pix" v={bank.pix_key ? `${bank.pix_key} (${bank.pix_key_type})` : "—"} /></dl> : <p className="p-5 text-sm text-muted">Não informado.</p>}
        </Card>}
        <Card className="xl:col-span-2"><CardHeader title={`Catálogo (${products.length})`} description="Preços de repasse — informação confidencial, visível só para a administração." />
          <Table><thead><tr><th>Produto</th><th>Repasse</th><th>Estoque</th><th>Ativo</th></tr></thead><tbody>{products.map((p: any, i: number) => <tr key={i}><td>{p.batteries?.brands?.name} {p.batteries?.model} <span className="text-xs text-muted">{p.batteries?.sku}</span></td><td className="tabular">{money(p.payout_cents)}</td><td>{p.stock_qty}</td><td>{p.active ? "Sim" : "Não"}</td></tr>)}</tbody></Table>
        </Card>
      </div>
      <Modal open={!!action} onOpenChange={(v) => !v && setAction(null)} title={act?.label ?? ""} description={s.trade_name} footer={<Button variant={act?.variant} loading={busy} disabled={act?.needs && !reason.trim()} onClick={review}>Confirmar</Button>}>
        <Field label={act?.needs ? "Motivo (obrigatório — a loja verá esta mensagem)" : "Mensagem para a loja (opcional)"}><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </>
  );
}
function I({ l, v }: { l: string; v: React.ReactNode }) { return <div><dt className="text-xs text-muted">{l}</dt><dd className="font-medium">{v}</dd></div>; }
