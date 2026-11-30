"use client";
import * as React from "react";
import Link from "next/link";
import { Plus, MessageCircle, Headset } from "lucide-react";
import { Badge, Button, Field, Input, Modal, PageHeader, Select, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { elapsed, maskPhone, onlyDigits } from "@/lib/format";
import { LEAD_SOURCES, LEAD_STAGES } from "@/lib/labels";
import { errorMessage, cn } from "@/lib/utils";

const LOST = ["Preço", "Sem estoque na região", "Fora da área", "Comprou em outro lugar", "Desistiu", "Sem resposta", "Outro"];
export default function Crm() {
  const toast = useToast();
  const leads = useData(async () => must(await supabase().from("leads").select("*").gte("updated_at", new Date(Date.now() - 45 * 864e5).toISOString()).order("updated_at", { ascending: false }).limit(500)) as any[], []);
  useRealtime("crm", [{ table: "leads" }], leads.reload);
  const [open, setOpen] = React.useState<any | null>(null);
  const [drag, setDrag] = React.useState<any | null>(null);
  const blank = { name: "", phone: "", source: "whatsapp", vehicle_text: "", neighborhood: "", notes: "", utm_source: "", utm_campaign: "", gclid: "", stage: "novo_contato", lost_reason: "" };

  async function move(l: any, stage: string, lost_reason?: string) {
    if (stage === "venda_perdida" && !lost_reason) { setOpen({ ...l, stage }); return; }
    const { error } = await supabase().from("leads").update({ stage, ...(lost_reason ? { lost_reason } : {}) }).eq("id", l.id);
    if (error) return toast.error("Erro", errorMessage(error));
    leads.reload();
  }
  async function save(v: any) {
    if (!v.name.trim()) return toast.error("Informe o nome");
    if (v.stage === "venda_perdida" && !v.lost_reason) return toast.error("Informe o motivo da perda");
    const row = { name: v.name, phone: onlyDigits(v.phone) || null, source: v.source, vehicle_text: v.vehicle_text || null, neighborhood: v.neighborhood || null, notes: v.notes || null,
      utm_source: v.utm_source || null, utm_campaign: v.utm_campaign || null, gclid: v.gclid || null, stage: v.stage, lost_reason: v.lost_reason || null };
    const { error } = v.id ? await supabase().from("leads").update(row).eq("id", v.id) : await supabase().from("leads").insert(row);
    if (error) return toast.error("Erro ao salvar", errorMessage(error));
    toast.success("Lead salvo"); setOpen(null); leads.reload();
  }
  return (
    <>
      <PageHeader title="CRM comercial" description="Leads ≠ orçamentos ≠ pedidos. Arraste entre etapas. Venda confirmada só acontece na Central comercial." actions={<Button onClick={() => setOpen(blank)}><Plus className="size-4" /> Novo lead</Button>} />
      <div className="scrollbar-thin -mx-3 flex gap-3 overflow-x-auto px-3 pb-4 sm:-mx-6 sm:px-6">
        {LEAD_STAGES.map((s) => {
          const items = (leads.data ?? []).filter((l) => l.stage === s.id);
          return (
            <section key={s.id} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag && drag.stage !== s.id) move(drag, s.id); setDrag(null); }} className="flex w-72 shrink-0 flex-col rounded-2xl border border-line bg-surface-2/60">
              <header className="flex items-center justify-between px-3.5 py-3"><h2 className="text-sm font-bold">{s.label}</h2><span className="rounded-full bg-line px-2 text-xs font-bold">{items.length}</span></header>
              <div className="flex min-h-32 flex-col gap-2 px-2.5 pb-3">{items.map((l) => (
                <article key={l.id} draggable onDragStart={() => setDrag(l)} onClick={() => setOpen({ ...blank, ...l, phone: maskPhone(l.phone ?? "") })} className="cursor-pointer rounded-xl border border-line bg-surface p-3 text-sm shadow-card hover:border-primary/40">
                  <p className="font-semibold">{l.name}</p>
                  <p className="text-xs text-muted">{l.vehicle_text || "Veículo não informado"}{l.neighborhood ? ` · ${l.neighborhood}` : ""}</p>
                  <div className="mt-2 flex items-center justify-between"><Badge>{LEAD_SOURCES[l.source] ?? l.source}</Badge><span className="text-xs text-muted">há {elapsed(l.updated_at)}</span></div>
                  {l.lost_reason && <p className="mt-1 text-xs text-danger">{l.lost_reason}</p>}
                </article>
              ))}</div>
            </section>
          );
        })}
      </div>
      {open && <LeadModal lead={open} onClose={() => setOpen(null)} onSave={save} />}
    </>
  );
}

function LeadModal({ lead, onClose, onSave }: { lead: any; onClose: () => void; onSave: (v: any) => void }) {
  const [v, setV] = React.useState(lead);
  const set = (p: any) => setV({ ...v, ...p });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={v.id ? "Lead" : "Novo lead"} size="lg" footer={<>
      {v.id && <Link href={`/admin/comercial?lead=${v.id}`} className="mr-auto inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold"><Headset className="size-4" /> Atender na Central</Link>}
      {v.phone && <a href={`https://wa.me/55${onlyDigits(v.phone)}`} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#25d366] px-4 text-sm font-semibold text-[#06142f]"><MessageCircle className="size-4" /> WhatsApp</a>}
      <Button onClick={() => onSave(v)}>Salvar</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome"><Input value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Telefone"><Input value={v.phone} onChange={(e) => set({ phone: maskPhone(e.target.value) })} /></Field>
        <Field label="Etapa"><Select value={v.stage} onChange={(e) => set({ stage: e.target.value })}>{LEAD_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
        <Field label="Origem"><Select value={v.source} onChange={(e) => set({ source: e.target.value })}>{Object.entries(LEAD_SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        {v.stage === "venda_perdida" && <Field className="sm:col-span-2" label="Motivo da perda"><Select value={v.lost_reason ?? ""} onChange={(e) => set({ lost_reason: e.target.value })}><option value="">Selecione…</option>{LOST.map((r) => <option key={r}>{r}</option>)}</Select></Field>}
        <Field label="Veículo"><Input value={v.vehicle_text ?? ""} onChange={(e) => set({ vehicle_text: e.target.value })} /></Field>
        <Field label="Bairro"><Input value={v.neighborhood ?? ""} onChange={(e) => set({ neighborhood: e.target.value })} /></Field>
        <Field label="UTM Source"><Input value={v.utm_source ?? ""} onChange={(e) => set({ utm_source: e.target.value })} /></Field>
        <Field label="UTM Campaign"><Input value={v.utm_campaign ?? ""} onChange={(e) => set({ utm_campaign: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label="GCLID"><Input value={v.gclid ?? ""} onChange={(e) => set({ gclid: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label="Anotações"><Textarea value={v.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} /></Field>
      </div>
      <p className={cn("mt-3 text-xs text-muted")}>Dados de atribuição só devem ser registrados quando disponíveis e permitidos pelo consentimento do cliente.</p>
    </Modal>
  );
}
