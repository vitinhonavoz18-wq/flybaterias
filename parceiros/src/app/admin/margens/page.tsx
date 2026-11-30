"use client";
import * as React from "react";
import { Plus, Pencil, Calculator } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Switch, Table } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useAccess, can } from "@/hooks/use-access";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { TECHNOLOGY } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";

const SCOPES: Record<string, string> = { global: "Global", category: "Categoria", technology: "Tecnologia", brand: "Marca", amperage: "Faixa de amperagem", product: "Produto" };
export default function Margins() {
  const toast = useToast();
  const { access } = useAccess();
  const editable = can.superAdmin(access?.staff_role);
  const rules = useData(async () => must(await supabase().from("pricing_rules").select("*, brands(name), batteries(model, sku), battery_categories(name)").order("created_at", { ascending: false })) as any[], []);
  const settings = useData(async () => must(await supabase().from("platform_settings").select("*").single()) as any, []);
  const opts = useData(async () => {
    const sb = supabase();
    const [b, c, p] = await Promise.all([sb.from("brands").select("id,name").order("name"), sb.from("battery_categories").select("id,name"), sb.from("batteries").select("id, model, sku").eq("active", true).order("sku")]);
    return { brands: b.data ?? [], cats: c.data ?? [], products: p.data ?? [] };
  }, []);
  const [edit, setEdit] = React.useState<any | null>(null);
  const [sim, setSim] = React.useState({ battery: "", city: "Salvador", cost: "280,00" });
  const [simR, setSimR] = React.useState<any | null>(null);

  async function save() {
    const row: any = { name: edit.name, scope: edit.scope, city: edit.city || null, active: edit.active ?? true,
      margin_fixed_cents: parseMoney(edit.fixed ?? "0") ?? 0, margin_percent_bps: Math.round(Number(String(edit.pct ?? "0").replace(",", ".")) * 100),
      min_margin_cents: edit.min ? parseMoney(edit.min) : null, extra_cost_cents: parseMoney(edit.extra ?? "0") ?? 0,
      brand_id: edit.scope === "brand" ? edit.brand_id : null, category_id: edit.scope === "category" ? edit.category_id : null, battery_id: edit.scope === "product" ? edit.battery_id : null,
      technology: edit.scope === "technology" ? edit.technology : null, amp_min: edit.scope === "amperage" ? Number(edit.amp_min) : null, amp_max: edit.scope === "amperage" ? Number(edit.amp_max) : null };
    if (!row.name) return toast.error("Dê um nome à regra");
    const r = edit.id ? await supabase().from("pricing_rules").update(row).eq("id", edit.id) : await supabase().from("pricing_rules").insert(row);
    if (r.error) return toast.error("Erro", errorMessage(r.error));
    toast.success("Regra salva"); setEdit(null); rules.reload();
  }
  async function simulate() {
    const c = parseMoney(sim.cost);
    if (!sim.battery || !c) return toast.error("Escolha o produto e o custo");
    const { data, error } = await supabase().rpc("suggest_price", { p_battery: sim.battery, p_city: sim.city, p_cost_cents: c });
    if (error) return toast.error("Erro", errorMessage(error));
    setSimR(data);
  }
  const s = settings.data;
  return (
    <>
      <PageHeader title="Gestão de preços e margens" description="A regra mais específica vence: produto > marca > amperagem > tecnologia > categoria > global. Regras com cidade têm prioridade na cidade." actions={editable && <Button onClick={() => setEdit({ scope: "global", active: true, fixed: "80,00", pct: "0" })}><Plus className="size-4" /> Nova regra</Button>} />
      {!editable && <Alert tone="info" className="mb-4">Somente o Super Admin altera margens.</Alert>}
      {s && <Card className="mb-6 grid gap-4 p-5 text-sm sm:grid-cols-5">
        <div><p className="text-xs text-muted">Margem padrão</p><p className="font-bold">{money(s.default_margin_fixed_cents)} + {(s.default_margin_percent_bps / 100).toString().replace(".", ",")}%</p></div>
        <div><p className="text-xs text-muted">Margem mínima padrão</p><p className="font-bold">{money(s.default_min_margin_cents)}</p></div>
        <div><p className="text-xs text-muted">Taxa de pagamento</p><p className="font-bold">{s.payment_fee_bps / 100}%</p></div>
        <div><p className="text-xs text-muted">Tributos estimados</p><p className="font-bold">{s.tax_bps / 100}%</p></div>
        <div className="text-xs text-muted">Alterar em Configurações → Regras de distribuição</div>
      </Card>}
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card><Table><thead><tr><th>Regra</th><th>Escopo</th><th>Margem</th><th>Mínima</th><th>Custos extras</th><th>Status</th><th></th></tr></thead>
          <tbody>{rules.data?.map((r) => <tr key={r.id}><td className="font-semibold">{r.name}{r.city && <div className="text-xs text-muted">{r.city}</div>}</td>
            <td>{SCOPES[r.scope]}: <span className="text-muted">{r.brands?.name ?? r.battery_categories?.name ?? (r.batteries ? `${r.batteries.model}` : null) ?? (r.technology ? TECHNOLOGY[r.technology] : null) ?? (r.amp_min ? `${r.amp_min}–${r.amp_max}Ah` : "todos")}</span></td>
            <td className="tabular">{money(r.margin_fixed_cents)} + {r.margin_percent_bps / 100}%</td><td className="tabular">{r.min_margin_cents != null ? money(r.min_margin_cents) : "padrão"}</td><td className="tabular">{money(r.extra_cost_cents)}</td>
            <td><Badge tone={r.active ? "success" : "neutral"}>{r.active ? "Ativa" : "Inativa"}</Badge></td>
            <td>{editable && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...r, fixed: centsToInput(r.margin_fixed_cents), pct: String(r.margin_percent_bps / 100), min: r.min_margin_cents != null ? centsToInput(r.min_margin_cents) : "", extra: centsToInput(r.extra_cost_cents) })}><Pencil className="size-4" /></Button>}</td></tr>)}</tbody></Table>
          {!rules.data?.length && <p className="p-5 text-sm text-muted">Sem regras: vale a margem padrão da plataforma.</p>}
        </Card>
        <Card><CardHeader title={<span className="flex items-center gap-2"><Calculator className="size-4" /> Simulador de preço</span>} />
          <div className="space-y-3 p-5">
            <Field label="Produto"><Select value={sim.battery} onChange={(e) => setSim({ ...sim, battery: e.target.value })}><option value="">—</option>{opts.data?.products.map((p: any) => <option key={p.id} value={p.id}>{p.model} ({p.sku})</option>)}</Select></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Custo do fornecedor"><Input value={sim.cost} onChange={(e) => setSim({ ...sim, cost: e.target.value })} /></Field><Field label="Cidade"><Input value={sim.city} onChange={(e) => setSim({ ...sim, city: e.target.value })} /></Field></div>
            <Button onClick={simulate} className="w-full">Calcular</Button>
            {simR && <dl className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface-2 p-3 text-sm"><dt className="text-muted">Regra</dt><dd className="text-right">{simR.rule_name}</dd><dt className="text-muted">Preço sugerido</dt><dd className="text-right font-bold text-primary">{money(simR.sale_price_cents)}</dd>
              <dt className="text-muted">Margem bruta</dt><dd className="text-right">{money(simR.gross_margin_cents)}</dd><dt className="text-muted">Contribuição</dt><dd className="text-right">{money(simR.contribution_margin_cents)}</dd><dt className="text-muted">Mínimo</dt><dd className="text-right">{money(simR.min_margin_cents)}</dd></dl>}
            <p className="text-xs text-muted">Margem bruta = antes de anúncios, taxas e tributos. Contribuição = após taxa de pagamento e tributos estimados.</p>
          </div>
        </Card>
      </div>
      {edit && <Modal open size="lg" onOpenChange={(o) => !o && setEdit(null)} title="Regra de margem" footer={<Button onClick={save}>Salvar</Button>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome"><Input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="Escopo"><Select value={edit.scope} onChange={(e) => setEdit({ ...edit, scope: e.target.value })}>{Object.entries(SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          {edit.scope === "brand" && <Field label="Marca"><Select value={edit.brand_id ?? ""} onChange={(e) => setEdit({ ...edit, brand_id: e.target.value })}><option value="">—</option>{opts.data?.brands.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>}
          {edit.scope === "category" && <Field label="Categoria"><Select value={edit.category_id ?? ""} onChange={(e) => setEdit({ ...edit, category_id: e.target.value })}><option value="">—</option>{opts.data?.cats.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>}
          {edit.scope === "product" && <Field label="Produto"><Select value={edit.battery_id ?? ""} onChange={(e) => setEdit({ ...edit, battery_id: e.target.value })}><option value="">—</option>{opts.data?.products.map((b: any) => <option key={b.id} value={b.id}>{b.model} ({b.sku})</option>)}</Select></Field>}
          {edit.scope === "technology" && <Field label="Tecnologia"><Select value={edit.technology ?? ""} onChange={(e) => setEdit({ ...edit, technology: e.target.value })}><option value="">—</option>{Object.entries(TECHNOLOGY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>}
          {edit.scope === "amperage" && <><Field label="Ah mínimo"><Input value={edit.amp_min ?? ""} onChange={(e) => setEdit({ ...edit, amp_min: e.target.value })} /></Field><Field label="Ah máximo"><Input value={edit.amp_max ?? ""} onChange={(e) => setEdit({ ...edit, amp_max: e.target.value })} /></Field></>}
          <Field label="Margem fixa (R$)"><Input value={edit.fixed ?? ""} onChange={(e) => setEdit({ ...edit, fixed: e.target.value })} /></Field>
          <Field label="Margem percentual sobre o custo (%)"><Input value={edit.pct ?? ""} onChange={(e) => setEdit({ ...edit, pct: e.target.value })} /></Field>
          <Field label="Margem mínima por pedido (R$)" hint="Em branco = padrão da plataforma"><Input value={edit.min ?? ""} onChange={(e) => setEdit({ ...edit, min: e.target.value })} /></Field>
          <Field label="Custos extras estimados (R$)" hint="Aquisição, deslocamento etc."><Input value={edit.extra ?? ""} onChange={(e) => setEdit({ ...edit, extra: e.target.value })} /></Field>
          <Field label="Cidade (opcional)"><Input value={edit.city ?? ""} onChange={(e) => setEdit({ ...edit, city: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><Switch checked={edit.active ?? true} onCheckedChange={(c) => setEdit({ ...edit, active: c })} label="Ativa" /> Regra ativa</label>
        </div>
      </Modal>}
    </>
  );
}
