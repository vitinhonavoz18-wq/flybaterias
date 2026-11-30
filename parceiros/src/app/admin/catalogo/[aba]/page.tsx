"use client";
import * as React from "react";
import { useParams } from "next/navigation";
import { Plus, Search, Pencil, Link2 } from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Switch, Table, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { TECHNOLOGY } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default function CatalogAdmin() {
  const { aba } = useParams<{ aba: string }>();
  if (aba === "marcas") return <SimpleTable table="brands" title="Marcas" fields={[["name", "Nome"]]} />;
  if (aba === "categorias") return <SimpleTable table="battery_categories" title="Categorias" fields={[["name", "Nome"], ["sort", "Ordem"]]} />;
  if (aba === "aplicacoes") return <Applications />;
  return <Products />;
}

function SimpleTable({ table, title, fields }: { table: string; title: string; fields: [string, string][] }) {
  const toast = useToast();
  const list = useData(async () => must(await supabase().from(table).select("*").order(fields[0][0])) as any[], [table]);
  const [edit, setEdit] = React.useState<any | null>(null);
  async function save() {
    const row: any = { ...edit, slug: edit.slug || slug(edit.name) };
    if (row.sort !== undefined) row.sort = Number(row.sort) || 0;
    const r = row.id ? await supabase().from(table).update(row).eq("id", row.id) : await supabase().from(table).insert(row);
    if (r.error) return toast.error("Erro", errorMessage(r.error));
    toast.success("Salvo"); setEdit(null); list.reload();
  }
  return (
    <>
      <PageHeader title={title} actions={<Button onClick={() => setEdit({ active: true })}><Plus className="size-4" /> Adicionar</Button>} />
      <Card><Table><thead><tr>{fields.map(([, l]) => <th key={l}>{l}</th>)}<th>Ativo</th><th></th></tr></thead>
        <tbody>{list.data?.map((r) => <tr key={r.id}>{fields.map(([k]) => <td key={k}>{r[k]}</td>)}<td>{r.active ? "Sim" : "Não"}</td><td><Button size="sm" variant="ghost" onClick={() => setEdit(r)}><Pencil className="size-4" /></Button></td></tr>)}</tbody></Table></Card>
      {edit && <Modal open onOpenChange={(o) => !o && setEdit(null)} title={title} footer={<Button onClick={save}>Salvar</Button>}>
        <div className="space-y-4">{fields.map(([k, l]) => <Field key={k} label={l}><Input value={edit[k] ?? ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>)}
          <label className="flex items-center gap-2 text-sm"><Switch checked={edit.active ?? true} onCheckedChange={(c) => setEdit({ ...edit, active: c })} label="Ativo" /> Ativo</label></div>
      </Modal>}
    </>
  );
}

function Products() {
  const toast = useToast();
  const [q, setQ] = React.useState("");
  const brands = useData(async () => must(await supabase().from("brands").select("id,name").order("name")) as any[], []);
  const cats = useData(async () => must(await supabase().from("battery_categories").select("id,name").order("sort")) as any[], []);
  const list = useData(async () => {
    let query = supabase().from("batteries").select("*, brands(name), battery_categories(name)").order("created_at", { ascending: false }).limit(300);
    if (q.trim()) query = query.or(`model.ilike.%${q.trim()}%,sku.ilike.%${q.trim()}%`);
    return must(await query) as any[];
  }, [q]);
  const [edit, setEdit] = React.useState<any | null>(null);
  async function save() {
    const { brands: _b, battery_categories: _c, search: _s, created_at: _ca, updated_at: _ua, ...row } = edit;
    void _b; void _c; void _s; void _ca; void _ua;
    for (const k of ["ampere_hours", "voltage", "cca", "length_mm", "width_mm", "height_mm", "warranty_months"]) row[k] = row[k] === "" || row[k] == null ? null : Number(String(row[k]).replace(",", "."));
    row.images = typeof row.images === "string" ? row.images.split(/\s*,\s*/).filter(Boolean) : row.images ?? [];
    if (!row.brand_id || !row.category_id || !row.model || !row.sku || !row.ampere_hours) return toast.error("Preencha marca, categoria, modelo, SKU e amperagem");
    const r = row.id ? await supabase().from("batteries").update(row).eq("id", row.id) : await supabase().from("batteries").insert(row);
    if (r.error) return toast.error("Erro ao salvar", errorMessage(r.error));
    toast.success("Produto salvo"); setEdit(null); list.reload();
  }
  const f = (k: string, l: string, extra: any = {}) => <Field label={l} {...extra.field}><Input value={edit[k] ?? ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} {...extra.input} /></Field>;
  return (
    <>
      <PageHeader title="Catálogo universal" description="Especificações técnicas centralizadas. Não invente dados: registre a fonte e marque como revisado só após conferência." actions={<Button onClick={() => setEdit({ voltage: 12, technology: "convencional", active: true, review_status: "draft", images: "" })}><Plus className="size-4" /> Novo produto</Button>} />
      <Card>
        <div className="border-b border-line p-4"><div className="relative max-w-md"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Modelo ou SKU" className="pl-9" /></div></div>
        {!list.data?.length ? <EmptyState title="Nenhum produto" /> : <Table><thead><tr><th>Produto</th><th>Categoria</th><th>Especificação</th><th>Revisão</th><th>Ativo</th><th></th></tr></thead>
          <tbody>{list.data.map((b) => <tr key={b.id}><td><p className="font-semibold">{b.brands?.name} {b.model}</p><p className="text-xs text-muted">{b.sku}{b.manufacturer_code ? ` · ${b.manufacturer_code}` : ""}</p></td><td>{b.battery_categories?.name}</td>
            <td className="text-xs">{b.ampere_hours}Ah · {b.voltage}V · {b.cca ?? "—"} CCA · {TECHNOLOGY[b.technology]}</td>
            <td><Badge tone={b.review_status === "reviewed" ? "success" : "warning"}>{b.review_status === "reviewed" ? "Revisado" : "Rascunho"}</Badge>{b.is_demo && <Badge tone="warning" className="ml-1">demo</Badge>}</td><td>{b.active ? "Sim" : "Não"}</td>
            <td><Button size="sm" variant="ghost" onClick={() => setEdit({ ...b, images: (b.images ?? []).join(", ") })}><Pencil className="size-4" /></Button></td></tr>)}</tbody></Table>}
      </Card>
      {edit && <Modal open size="xl" onOpenChange={(o) => !o && setEdit(null)} title={edit.id ? "Editar produto" : "Novo produto"} footer={<Button onClick={save}>Salvar</Button>}>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Marca"><Select value={edit.brand_id ?? ""} onChange={(e) => setEdit({ ...edit, brand_id: e.target.value })}><option value="">—</option>{brands.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
          <Field label="Categoria"><Select value={edit.category_id ?? ""} onChange={(e) => setEdit({ ...edit, category_id: e.target.value })}><option value="">—</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          {f("model", "Modelo comercial")}{f("sku", "SKU interno")}
          {f("manufacturer_code", "Código do fabricante")}{f("ampere_hours", "Amperagem (Ah)")}{f("voltage", "Tensão (V)")}{f("cca", "CCA")}
          <Field label="Tecnologia"><Select value={edit.technology} onChange={(e) => setEdit({ ...edit, technology: e.target.value })}>{Object.entries(TECHNOLOGY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Polaridade"><Select value={edit.polarity ?? ""} onChange={(e) => setEdit({ ...edit, polarity: e.target.value || null })}><option value="">—</option><option value="direita">Direita</option><option value="esquerda">Esquerda</option><option value="universal">Universal</option></Select></Field>
          {f("terminal_type", "Tipo de terminal")}{f("warranty_months", "Garantia do fabricante (meses)")}
          {f("length_mm", "Comprimento (mm)")}{f("width_mm", "Largura (mm)")}{f("height_mm", "Altura (mm)")}{f("data_source", "Fonte dos dados técnicos")}
          <Field className="sm:col-span-4" label="URLs de imagens (separadas por vírgula)"><Input value={edit.images ?? ""} onChange={(e) => setEdit({ ...edit, images: e.target.value })} /></Field>
          <Field className="sm:col-span-4" label="Descrição"><Textarea value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={edit.review_status === "reviewed"} onCheckedChange={(c) => setEdit({ ...edit, review_status: c ? "reviewed" : "draft" })} label="Revisado" /> Dados técnicos revisados</label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={edit.active} onCheckedChange={(c) => setEdit({ ...edit, active: c })} label="Ativo" /> Ativo</label>
        </div>
      </Modal>}
    </>
  );
}

function Applications() {
  const toast = useToast();
  const [q, setQ] = React.useState("");
  const vehicles = useData(async () => {
    let query = supabase().from("vehicles").select("*, vehicle_battery_applications(id, verified, source, batteries(model, sku, brands(name)))").order("make").limit(200);
    if (q.trim()) query = query.or(`make.ilike.%${q.trim()}%,model.ilike.%${q.trim()}%`);
    return must(await query) as any[];
  }, [q]);
  const batteries = useData(async () => must(await supabase().from("batteries").select("id, model, sku, brands(name)").eq("active", true).order("sku")) as any[], []);
  const [v, setV] = React.useState<any | null>(null);
  const [app, setApp] = React.useState<any | null>(null);
  async function saveVehicle() {
    const row = { make: v.make, model: v.model, year_start: Number(v.year_start), year_end: v.year_end ? Number(v.year_end) : null, version: v.version || null, engine: v.engine || null, fuel: v.fuel || null, start_stop: !!v.start_stop };
    if (!row.make || !row.model || !row.year_start) return toast.error("Marca, modelo e ano inicial são obrigatórios");
    const r = v.id ? await supabase().from("vehicles").update(row).eq("id", v.id) : await supabase().from("vehicles").insert(row);
    if (r.error) return toast.error("Erro", errorMessage(r.error));
    toast.success("Veículo salvo"); setV(null); vehicles.reload();
  }
  async function saveApp() {
    if (!app.battery_id || !app.source?.trim()) return toast.error("Selecione a bateria e informe a fonte");
    const { error } = await supabase().from("vehicle_battery_applications").insert({ vehicle_id: app.vehicle_id, battery_id: app.battery_id, source: app.source, verified: !!app.verified, notes: app.notes || null });
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success("Aplicação registrada"); setApp(null); vehicles.reload();
  }
  return (
    <>
      <PageHeader title="Aplicações veiculares" description="Qual bateria serve em qual veículo. Toda aplicação exige fonte (catálogo do fabricante, manual) e revisão." actions={<Button onClick={() => setV({ start_stop: false })}><Plus className="size-4" /> Novo veículo</Button>} />
      <Alert tone="warning" className="mb-4">A plataforma não inventa compatibilidades. Cadastre apenas aplicações conferidas em fontes confiáveis; marque “verificada” somente após revisão.</Alert>
      <Card>
        <div className="border-b border-line p-4"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar marca ou modelo" className="max-w-md" /></div>
        {!vehicles.data?.length ? <EmptyState title="Nenhum veículo cadastrado" /> : <Table><thead><tr><th>Veículo</th><th>Baterias aplicáveis</th><th></th></tr></thead>
          <tbody>{vehicles.data.map((x) => <tr key={x.id}><td><p className="font-semibold">{x.make} {x.model}</p><p className="text-xs text-muted">{x.year_start}–{x.year_end ?? "atual"} {x.version ?? ""} {x.engine ?? ""}{x.start_stop ? " · Start-Stop" : ""}</p></td>
            <td><div className="flex flex-wrap gap-1">{x.vehicle_battery_applications.map((a: any) => <Badge key={a.id} tone={a.verified ? "success" : "warning"}>{a.batteries?.brands?.name} {a.batteries?.model}</Badge>)}</div></td>
            <td className="whitespace-nowrap text-right"><Button size="sm" variant="ghost" onClick={() => setApp({ vehicle_id: x.id })}><Link2 className="size-4" /> Aplicação</Button><Button size="sm" variant="ghost" onClick={() => setV(x)}><Pencil className="size-4" /></Button></td></tr>)}</tbody></Table>}
      </Card>
      {v && <Modal open onOpenChange={(o) => !o && setV(null)} title="Veículo" footer={<Button onClick={saveVehicle}>Salvar</Button>}>
        <div className="grid gap-4 sm:grid-cols-2">{[["make", "Marca"], ["model", "Modelo"], ["year_start", "Ano inicial"], ["year_end", "Ano final"], ["version", "Versão"], ["engine", "Motorização"], ["fuel", "Combustível"]].map(([k, l]) => <Field key={k} label={l}><Input value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
          <label className="flex items-center gap-2 text-sm"><Switch checked={!!v.start_stop} onCheckedChange={(c) => setV({ ...v, start_stop: c })} label="Start-Stop" /> Start-Stop</label></div>
      </Modal>}
      {app && <Modal open onOpenChange={(o) => !o && setApp(null)} title="Nova aplicação" footer={<Button onClick={saveApp}>Salvar</Button>}>
        <div className="space-y-4">
          <Field label="Bateria"><Select value={app.battery_id ?? ""} onChange={(e) => setApp({ ...app, battery_id: e.target.value })}><option value="">—</option>{batteries.data?.map((b) => <option key={b.id} value={b.id}>{b.brands?.name} {b.model} ({b.sku})</option>)}</Select></Field>
          <Field label="Fonte da informação"><Input value={app.source ?? ""} onChange={(e) => setApp({ ...app, source: e.target.value })} placeholder="Ex.: Catálogo de aplicação do fabricante 2026" /></Field>
          <Field label="Observações"><Input value={app.notes ?? ""} onChange={(e) => setApp({ ...app, notes: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><Switch checked={!!app.verified} onCheckedChange={(c) => setApp({ ...app, verified: c })} label="Verificada" /> Aplicação revisada e verificada</label>
        </div>
      </Modal>}
    </>
  );
}
