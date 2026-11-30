"use client";
import * as React from "react";
import { Battery, Check, Plus, Search } from "lucide-react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, Switch, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { money, parseMoney } from "@/lib/format";
import { TECHNOLOGY } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";

export default function AddProducts() {
  const { store } = useStore();
  const id = store!.store_id;
  const toast = useToast();
  const [q, setQ] = React.useState(""); const [brand, setBrand] = React.useState(""); const [tech, setTech] = React.useState(""); const [amp, setAmp] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  React.useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const brands = useData(async () => must(await supabase().from("brands").select("id,name").eq("active", true).order("name")) as any[], []);
  const mine = useData(async () => new Set((must(await supabase().from("store_products").select("battery_id").eq("store_id", id)) as any[]).map((r) => r.battery_id)), [id]);
  const results = useData(async () => {
    let query = supabase().from("batteries").select("*, brands(name), battery_categories(name)").eq("active", true).order("ampere_hours").limit(60);
    if (brand) query = query.eq("brand_id", brand);
    if (tech) query = query.eq("technology", tech);
    if (amp) query = query.eq("ampere_hours", Number(amp));
    const t = debounced.trim();
    if (t) query = query.or(`model.ilike.%${t}%,sku.ilike.%${t}%,manufacturer_code.ilike.%${t}%`);
    return must(await query) as any[];
  }, [debounced, brand, tech, amp]);
  const [adding, setAdding] = React.useState<any | null>(null);

  return (
    <>
      <PageHeader title="Adicionar baterias" description="Pesquise no catálogo universal FlyBaterias. As especificações técnicas já estão cadastradas — você só informa preço e estoque." />
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-[1fr_180px_160px_120px]">
        <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, modelo ou SKU" className="pl-9" /></div>
        <Select value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">Todas as marcas</option>{brands.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
        <Select value={tech} onChange={(e) => setTech(e.target.value)}><option value="">Toda tecnologia</option>{Object.entries(TECHNOLOGY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Input value={amp} onChange={(e) => setAmp(e.target.value.replace(/[^\d.]/g, ""))} placeholder="Ah" inputMode="numeric" aria-label="Amperagem" />
      </Card>
      {results.loading && !results.data ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div> : !results.data?.length ? <Card><EmptyState icon={Battery} title="Nenhuma bateria encontrada" description="Não encontrou o modelo? Fale com a FlyBaterias para incluí-lo no catálogo universal." /></Card> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {results.data.map((b) => {
            const has = mine.data?.has(b.id);
            return (
              <Card key={b.id} className="flex flex-col p-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-info-soft text-primary"><Battery className="size-6" /></span>
                  <div className="min-w-0"><p className="font-bold leading-tight">{b.brands.name} {b.model}</p><p className="text-xs text-muted">{b.sku}{b.manufacturer_code ? ` · ${b.manufacturer_code}` : ""}</p></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge tone="info">{b.ampere_hours}Ah</Badge><Badge>{TECHNOLOGY[b.technology]}</Badge>{b.cca && <Badge>{b.cca} CCA</Badge>}{b.polarity && <Badge>Polo {b.polarity}</Badge>}{b.warranty_months && <Badge>{b.warranty_months}m garantia</Badge>}
                  {b.is_demo && <Badge tone="warning">Demonstração</Badge>}
                </div>
                <div className="mt-auto pt-4">{has ? <Button variant="secondary" disabled className="w-full"><Check className="size-4" /> Já está no seu catálogo</Button> : <Button className="w-full" onClick={() => setAdding(b)}><Plus className="size-4" /> Adicionar ao meu catálogo</Button>}</div>
              </Card>
            );
          })}
        </div>
      )}
      {adding && <AddModal battery={adding} storeId={id} onClose={() => setAdding(null)} onDone={() => { setAdding(null); mine.reload(); toast.success("Bateria adicionada ao seu catálogo"); }} />}
    </>
  );
}

function AddModal({ battery, storeId, onClose, onDone }: { battery: any; storeId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [payout, setPayout] = React.useState(""); const [stock, setStock] = React.useState("1");
  const [v, setV] = React.useState({ active: true, includes_delivery: true, includes_installation: true, collects_used_battery: true, restrictions: "" });
  const [busy, setBusy] = React.useState(false);
  const cents = parseMoney(payout);
  async function save() {
    if (cents == null || cents < 100) return toast.error("Informe um valor de repasse válido");
    setBusy(true);
    const { error } = await supabase().from("store_products").insert({ store_id: storeId, battery_id: battery.id, payout_cents: cents, stock_qty: Number(stock) || 0, ...v, restrictions: v.restrictions || null });
    setBusy(false);
    if (error) return toast.error("Não foi possível adicionar", errorMessage(error));
    onDone();
  }
  const sw = (k: keyof typeof v, label: string) => <label className="flex items-center justify-between gap-3 text-sm"><span>{label}</span><Switch checked={Boolean(v[k])} onCheckedChange={(c) => setV({ ...v, [k]: c })} label={label} /></label>;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`${battery.brands.name} ${battery.model}`} description={`${battery.sku} · ${battery.ampere_hours}Ah`} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={busy}>Adicionar ao catálogo</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valor que deseja receber" hint={cents ? `Você recebe ${money(cents)} por unidade` : "Ex.: 280,00"}><Input autoFocus value={payout} onChange={(e) => setPayout(e.target.value)} inputMode="decimal" placeholder="R$ 0,00" /></Field>
          <Field label="Quantidade disponível"><Input value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></Field>
        </div>
        <div className="space-y-3 rounded-xl border border-line p-4">
          {sw("active", "Produto ativo (disponível para pedidos)")}
          {sw("includes_delivery", "Entrega incluída na área padrão")}
          {sw("includes_installation", "Instalação incluída")}
          {sw("collects_used_battery", "Recolhe a bateria usada")}
        </div>
        <Field label="Restrições de atendimento (opcional)"><Textarea value={v.restrictions} onChange={(e) => setV({ ...v, restrictions: e.target.value })} placeholder="Ex.: instalação somente em horário comercial" /></Field>
      </div>
    </Modal>
  );
}
