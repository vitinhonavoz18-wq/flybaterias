"use client";
import * as React from "react";
import Link from "next/link";
import { Download, History, PackagePlus, Search, Upload, AlertTriangle } from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Select, Skeleton, Switch, Table, buttonClass } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useStore, can } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { centsToInput, dateTime, money, parseMoney } from "@/lib/format";
import { TECHNOLOGY } from "@/lib/labels";
import { downloadCsv, errorMessage, parseCsv, cn } from "@/lib/utils";

type View = "all" | "precos" | "estoque";
const TITLES: Record<View, [string, string]> = {
  all: ["Meu catálogo", "Baterias que sua loja vende, com seu valor de repasse e estoque. Somente você vê seus preços."],
  precos: ["Gestão de preços", "Defina quanto deseja RECEBER por bateria. O preço final ao consumidor é definido pela FlyBaterias."],
  estoque: ["Controle de estoque", "Mantenha as quantidades atualizadas. Unidades reservadas estão em ofertas ou pedidos em andamento."],
};

export function CatalogTable({ view }: { view: View }) {
  const { store } = useStore();
  const id = store!.store_id;
  const manager = can.manageStore(store!.role);
  const toast = useToast();
  const [q, setQ] = React.useState("");
  const [filter, setFilter] = React.useState(view === "estoque" ? "low" : "");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [bulk, setBulk] = React.useState("");
  const [pct, setPct] = React.useState("5");
  const [importOpen, setImportOpen] = React.useState(false);
  const [history, setHistory] = React.useState<any | null>(null);

  const list = useData(async () => must(await supabase().from("store_products")
    .select("*, batteries(model, sku, ampere_hours, technology, manufacturer_code, brands(name), battery_categories(name))").eq("store_id", id).order("created_at", { ascending: false })) as any[], [id]);

  const rows = (list.data ?? []).filter((r) => {
    const t = `${r.batteries.brands.name} ${r.batteries.model} ${r.batteries.sku} ${r.batteries.ampere_hours}ah ${r.batteries.manufacturer_code ?? ""}`.toLowerCase();
    if (q && !t.includes(q.toLowerCase())) return false;
    const avail = r.stock_qty - r.reserved_qty;
    if (filter === "active" && !r.active) return false;
    if (filter === "inactive" && r.active) return false;
    if (filter === "low" && !(r.active && avail <= r.low_stock_threshold)) return false;
    if (filter === "out" && avail > 0) return false;
    return true;
  });

  async function patch(r: any, values: Record<string, unknown>, msg = "Atualizado") {
    const { error } = await supabase().from("store_products").update(values).eq("id", r.id);
    if (error) { toast.error("Não foi possível salvar", errorMessage(error)); return list.reload(); }
    toast.success(msg, `${r.batteries.brands.name} ${r.batteries.model}`);
    list.setData((list.data ?? []).map((x) => (x.id === r.id ? { ...x, ...values } : x)));
  }
  async function applyBulk() {
    if (!selected.size || !bulk) return;
    const value = bulk === "adjust_percent" ? Math.round(Number(pct.replace(",", ".")) * 100) : null;
    const { data, error } = await supabase().rpc("bulk_update_products", { p_store: id, p_ids: [...selected], p_action: bulk, p_value: value });
    if (error) return toast.error("Falha na alteração em massa", errorMessage(error));
    toast.success(`${data} produto(s) atualizado(s)`);
    setSelected(new Set()); setBulk(""); list.reload();
  }
  function exportCsv() {
    downloadCsv(`catalogo-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["sku", "marca", "modelo", "amperagem", "payout", "stock", "reservado", "active"],
      ...(list.data ?? []).map((r) => [r.batteries.sku, r.batteries.brands.name, r.batteries.model, r.batteries.ampere_hours, centsToInput(r.payout_cents), r.stock_qty, r.reserved_qty, r.active ? "true" : "false"]),
    ]);
  }
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  return (
    <>
      <PageHeader title={TITLES[view][0]} description={TITLES[view][1]} actions={manager && <>
        <Button variant="secondary" onClick={exportCsv}><Download className="size-4" /> Exportar</Button>
        <Button variant="secondary" onClick={() => setImportOpen(true)}><Upload className="size-4" /> Importar planilha</Button>
        <Link href="/painel/catalogo/adicionar" className={buttonClass("primary")}><PackagePlus className="size-4" /> Adicionar baterias</Link>
      </>} />
      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row">
          <div className="relative flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por marca, modelo, SKU ou amperagem (ex.: 60ah)" className="pl-9" /></div>
          <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="sm:w-56">
            <option value="">Todos os produtos</option><option value="active">Somente ativos</option><option value="inactive">Somente inativos</option><option value="low">Estoque baixo</option><option value="out">Sem estoque</option>
          </Select>
        </div>
        {manager && selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-info-soft/50 px-4 py-2.5 text-sm">
            <strong>{selected.size} selecionado(s)</strong>
            <Select value={bulk} onChange={(e) => setBulk(e.target.value)} className="h-9 w-52"><option value="">Ação em massa…</option><option value="activate">Ativar</option><option value="deactivate">Desativar</option><option value="adjust_percent">Reajustar repasse (%)</option></Select>
            {bulk === "adjust_percent" && <Input value={pct} onChange={(e) => setPct(e.target.value)} className="h-9 w-24" aria-label="Percentual" placeholder="%" />}
            <Button size="sm" onClick={applyBulk} disabled={!bulk}>Aplicar</Button>
          </div>
        )}
        {list.loading && !list.data ? <div className="space-y-2 p-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div> : !rows.length ? (
          <EmptyState icon={PackagePlus} title={list.data?.length ? "Nenhum produto com esses filtros" : "Seu catálogo está vazio"} description="Adicione as baterias que sua loja vende a partir do catálogo universal FlyBaterias."
            action={manager && <Link href="/painel/catalogo/adicionar" className={buttonClass("primary")}>Adicionar baterias</Link>} />
        ) : (
          <Table>
            <thead><tr>
              {manager && <th className="w-8"><input type="checkbox" aria-label="Selecionar todos" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))} /></th>}
              <th>Bateria</th><th>Valor de repasse</th><th>Estoque</th><th>Reservado</th><th>Disponível</th><th>Ativo</th><th></th>
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const avail = r.stock_qty - r.reserved_qty;
                return (
                  <tr key={r.id} className={cn(!r.active && "opacity-60")}>
                    {manager && <td><input type="checkbox" aria-label="Selecionar" checked={selected.has(r.id)} onChange={() => { const s = new Set(selected); if (s.has(r.id)) s.delete(r.id); else s.add(r.id); setSelected(s); }} /></td>}
                    <td><p className="font-semibold">{r.batteries.brands.name} {r.batteries.model}</p><p className="text-xs text-muted">{r.batteries.sku} · {r.batteries.ampere_hours}Ah · {TECHNOLOGY[r.batteries.technology]}</p></td>
                    <td>{manager ? <MoneyCell value={r.payout_cents} onSave={(v) => patch(r, { payout_cents: v }, "Repasse atualizado")} /> : <span className="tabular font-semibold">{money(r.payout_cents)}</span>}</td>
                    <td>{manager ? <IntCell value={r.stock_qty} min={r.reserved_qty} onSave={(v) => patch(r, { stock_qty: v }, "Estoque atualizado")} /> : r.stock_qty}</td>
                    <td className="tabular text-muted">{r.reserved_qty}</td>
                    <td>{avail <= 0 ? <Badge tone="danger">Sem estoque</Badge> : avail <= r.low_stock_threshold ? <Badge tone="warning"><AlertTriangle className="size-3" /> {avail}</Badge> : <span className="tabular font-semibold">{avail}</span>}</td>
                    <td><Switch checked={r.active} disabled={!manager} onCheckedChange={(c) => patch(r, { active: c }, c ? "Produto ativado" : "Produto desativado")} label="Produto ativo" /></td>
                    <td><Button variant="ghost" size="icon" onClick={() => setHistory(r)} aria-label="Histórico de preços"><History className="size-4" /></Button></td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} storeId={id} onDone={list.reload} />
      <PriceHistory item={history} onClose={() => setHistory(null)} />
    </>
  );
}

function MoneyCell({ value, onSave }: { value: number; onSave: (v: number) => void }) {
  const [v, setV] = React.useState(centsToInput(value));
  React.useEffect(() => setV(centsToInput(value)), [value]);
  const commit = () => { const c = parseMoney(v); if (c == null || c < 100) { setV(centsToInput(value)); return; } if (c !== value) onSave(c); };
  return <div className="relative w-32"><span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted">R$</span><Input value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} inputMode="decimal" className="h-9 pl-8 tabular font-semibold" aria-label="Valor de repasse" /></div>;
}
function IntCell({ value, min, onSave }: { value: number; min: number; onSave: (v: number) => void }) {
  const [v, setV] = React.useState(String(value));
  React.useEffect(() => setV(String(value)), [value]);
  const commit = () => { const n = Number(v); if (!Number.isInteger(n) || n < min) { setV(String(value)); return; } if (n !== value) onSave(n); };
  return <Input value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} inputMode="numeric" className="h-9 w-20 tabular" aria-label="Estoque" />;
}

function ImportModal({ open, onClose, storeId, onDone }: { open: boolean; onClose: () => void; storeId: string; onDone: () => void }) {
  const toast = useToast();
  const [rows, setRows] = React.useState<Record<string, string>[]>([]);
  const [result, setResult] = React.useState<{ imported: number; errors: { line: number; sku: string; error: string }[] } | null>(null);
  const [busy, setBusy] = React.useState(false);
  async function run() {
    setBusy(true);
    const { data, error } = await supabase().rpc("import_store_products", { p_store: storeId, p_rows: rows.map((r) => ({ sku: r.sku, payout: r.payout ?? r.repasse, stock: r.stock ?? r.estoque, active: r.active ?? r.ativo })) });
    setBusy(false);
    if (error) return toast.error("Falha na importação", errorMessage(error));
    setResult(data as any); onDone();
  }
  return (
    <Modal open={open} onOpenChange={(v) => { if (!v) { onClose(); setRows([]); setResult(null); } }} title="Importar planilha" size="lg"
      footer={!result && <Button onClick={run} disabled={!rows.length} loading={busy}>Importar {rows.length || ""} linha(s)</Button>}>
      <div className="space-y-4 text-sm">
        <p className="text-muted">Use um arquivo CSV com as colunas <code className="rounded bg-surface-2 px-1">sku;payout;stock;active</code>. O SKU precisa existir no catálogo universal. Dica: exporte seu catálogo, edite no Excel e importe de volta.</p>
        <Button variant="secondary" size="sm" onClick={() => downloadCsv("modelo-importacao.csv", [["sku", "payout", "stock", "active"], ["SKU-EXEMPLO", "280,00", "12", "true"]])}><Download className="size-4" /> Baixar modelo</Button>
        <Input type="file" accept=".csv,text/csv" className="h-auto py-2" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setRows(parseCsv(await f.text())); setResult(null); } }} />
        {rows.length > 0 && !result && <Alert tone="info">{rows.length} linha(s) lidas. Revise e clique em importar.</Alert>}
        {result && <>
          <Alert tone={result.errors.length ? "warning" : "success"} title={`${result.imported} produto(s) importado(s)`}>{result.errors.length ? `${result.errors.length} linha(s) com erro:` : "Tudo certo!"}</Alert>
          {result.errors.length > 0 && <ul className="max-h-48 space-y-1 overflow-y-auto text-xs">{result.errors.map((e) => <li key={e.line}>Linha {e.line + 1} ({e.sku || "sem SKU"}): {e.error}</li>)}</ul>}
        </>}
      </div>
    </Modal>
  );
}

function PriceHistory({ item, onClose }: { item: any | null; onClose: () => void }) {
  const h = useData(async () => item ? must(await supabase().from("product_price_history").select("*").eq("store_product_id", item.id).order("changed_at", { ascending: false }).limit(50)) as any[] : [], [item?.id]);
  const m = useData(async () => item ? must(await supabase().from("inventory_movements").select("*").eq("store_product_id", item.id).order("created_at", { ascending: false }).limit(50)) as any[] : [], [item?.id]);
  return (
    <Modal open={!!item} onOpenChange={(v) => !v && onClose()} title="Histórico" description={item ? `${item.batteries.brands.name} ${item.batteries.model}` : ""} size="lg">
      <div className="grid gap-6 md:grid-cols-2">
        <div><p className="mb-2 text-sm font-bold">Preços de repasse</p><ul className="space-y-1.5 text-sm">{h.data?.map((x) => <li key={x.id} className="flex justify-between gap-2"><span className="text-muted">{dateTime(x.changed_at)}</span><span className="tabular">{x.old_payout_cents ? `${money(x.old_payout_cents)} → ` : ""}<strong>{money(x.new_payout_cents)}</strong></span></li>)}</ul></div>
        <div><p className="mb-2 text-sm font-bold">Movimentações de estoque</p><ul className="space-y-1.5 text-sm">{m.data?.map((x) => <li key={x.id} className="flex justify-between gap-2"><span className="text-muted">{dateTime(x.created_at)} · {x.kind}</span><span className={cn("tabular font-semibold", x.qty_delta > 0 ? "text-success" : x.qty_delta < 0 ? "text-danger" : "")}>{x.qty_delta > 0 ? "+" : ""}{x.qty_delta}</span></li>)}</ul></div>
      </div>
    </Modal>
  );
}
