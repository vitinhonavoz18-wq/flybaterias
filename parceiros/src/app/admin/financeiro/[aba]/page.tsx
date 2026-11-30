"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { Download, Plus, CheckCircle2, Upload, Wallet, TrendingUp, HandCoins, ArrowUpDown, Receipt, Scale, AlertTriangle } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, Stat, Table, Tabs, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { date, dateTime, money, parseMoney } from "@/lib/format";
import { PAYMENT_METHOD } from "@/lib/labels";
import { downloadCsv, errorMessage, cn } from "@/lib/utils";

const MoneyArea = dynamic(() => import("@/components/charts/bar-area").then((m) => m.MoneyArea), { ssr: false, loading: () => <Skeleton className="h-60" /> });

function usePeriod() {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = React.useState(today.slice(0, 8) + "01");
  const [to, setTo] = React.useState(today);
  const range = { p_from: new Date(from + "T00:00:00-03:00").toISOString(), p_to: new Date(to + "T23:59:59-03:00").toISOString() };
  const picker = <div className="flex gap-2"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" aria-label="De" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" aria-label="Até" /></div>;
  return { from, to, range, picker };
}

export default function Finance() {
  const { aba } = useParams<{ aba: string }>();
  switch (aba) {
    case "recebimentos": return <Receipts />;
    case "repasses": return <Payouts />;
    case "conciliacao": return <Reconciliation />;
    case "despesas": return <Expenses />;
    case "rentabilidade": return <Profitability />;
    case "relatorios": return <Reports />;
    default: return <Dashboard />;
  }
}

function Dashboard() {
  const p = usePeriod();
  const r = useData(async () => must(await supabase().rpc("finance_report", { ...p.range, p_group: "day" })) as any, [p.range.p_from, p.range.p_to]);
  const d = r.data; const t = d?.totals;
  const exp = d ? Object.values(d.expenses as Record<string, number>).reduce((a, b) => a + Number(b), 0) : 0;
  const traffic = Number(d?.expenses?.trafego_pago ?? 0);
  const fees = Number(d?.expenses?.taxas_pagamento ?? 0), taxes = Number(d?.expenses?.tributos ?? 0);
  return (
    <>
      <PageHeader title="Dashboard financeiro" description="Valores registrados no sistema. O resultado líquido só é real quando todas as despesas do período estiverem lançadas." actions={p.picker} />
      {r.error && <Alert tone="danger" className="mb-4">{r.error}</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat loading={!d} label="Volume bruto de vendas" value={money(t?.sale_cents)} icon={Wallet} />
        <Stat loading={!d} label="Recebido dos consumidores" value={money(t?.received_cents)} icon={HandCoins} tone="success" />
        <Stat loading={!d} label="Devido aos parceiros (aberto)" value={money(d?.payable_open_cents)} icon={ArrowUpDown} tone="warning" />
        <Stat loading={!d} label="Repasses realizados" value={money(d?.payouts_paid_cents)} icon={CheckCircle2} />
        <Stat loading={!d} label="Margem comercial bruta" value={money(t?.gross_margin_cents)} icon={TrendingUp} tone="success" />
        <Stat loading={!d} label="Margem de contribuição" value={money((t?.gross_margin_cents ?? 0) - fees - taxes)} hint="Bruta − taxas − tributos lançados" icon={TrendingUp} />
        <Stat loading={!d} label="Investimento em tráfego" value={money(traffic)} icon={Receipt} />
        <Stat loading={!d} label="Custo por cliente (CAC)" value={d?.customers ? money(Math.round(traffic / d.customers)) : "—"} hint={`${d?.customers ?? 0} clientes`} icon={Receipt} />
        <Stat loading={!d} label="Taxas de pagamento" value={money(fees)} icon={Receipt} />
        <Stat loading={!d} label="Tributos estimados" value={money(taxes)} icon={Receipt} />
        <Stat loading={!d} label="Cancelamentos / estornos" value={`${d?.cancelled ?? 0} / ${money(d?.refunds_cents)}`} icon={AlertTriangle} tone="danger" />
        <Stat loading={!d} label="Resultado líquido (registrado)" value={money((t?.gross_margin_cents ?? 0) - exp)} hint="Margem bruta − todas as despesas" icon={Scale} tone={(t?.gross_margin_cents ?? 0) - exp >= 0 ? "success" : "danger"} />
      </div>
      <Card className="mt-6"><CardHeader title="Margem bruta por dia" /><div className="p-5">{d ? <MoneyArea data={[...d.rows].sort((a: any, b: any) => a.key.localeCompare(b.key))} dataKey="gross_margin_cents" xKey="key" /> : <Skeleton className="h-60" />}</div></Card>
    </>
  );
}

function Receipts() {
  const toast = useToast();
  const [open, setOpen] = React.useState(false);
  const [f, setF] = React.useState({ number: "", amount: "", method: "pix", reference: "", notes: "" });
  const [file, setFile] = React.useState<File | null>(null);
  const list = useData(async () => must(await supabase().from("payments").select("*, orders(number, customer_name)").order("created_at", { ascending: false }).limit(200)) as any[], []);
  async function save() {
    const { data: o } = await supabase().from("orders").select("id").eq("number", Number(f.number)).maybeSingle();
    if (!o) return toast.error("Pedido não encontrado");
    const amount = parseMoney(f.amount); if (!amount) return toast.error("Valor inválido");
    let proof: string | null = null;
    if (file) { const path = `recebimentos/${o.id}-${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`; const up = await supabase().storage.from("finance-proofs").upload(path, file); if (up.error) return toast.error("Falha no comprovante", errorMessage(up.error)); proof = path; }
    const { error } = await supabase().rpc("record_payment", { p_order: o.id, p_amount: amount, p_method: f.method, p_reference: f.reference || null, p_proof: proof, p_notes: f.notes || null });
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success("Recebimento registrado"); setOpen(false); setF({ number: "", amount: "", method: "pix", reference: "", notes: "" }); setFile(null); list.reload();
  }
  return (
    <>
      <PageHeader title="Recebimentos" description="Pagamentos dos consumidores. Registre somente pagamentos confirmados (com comprovante ou referência)." actions={<Button onClick={() => setOpen(true)}><Plus className="size-4" /> Registrar recebimento</Button>} />
      <Card>{!list.data?.length ? <EmptyState icon={HandCoins} title="Nenhum recebimento registrado" /> : <Table><thead><tr><th>Data</th><th>Pedido</th><th>Valor</th><th>Forma</th><th>Origem</th><th>Referência</th></tr></thead>
        <tbody>{list.data.map((p) => <tr key={p.id}><td>{dateTime(p.confirmed_at)}</td><td>#{p.orders?.number} · {p.orders?.customer_name}</td><td className="tabular font-semibold">{money(p.amount_cents)}</td><td>{PAYMENT_METHOD[p.method] ?? p.method}</td><td><Badge>{p.provider}</Badge></td><td className="text-xs">{p.external_id ?? "—"}</td></tr>)}</tbody></Table>}</Card>
      <Modal open={open} onOpenChange={setOpen} title="Registrar recebimento" footer={<Button onClick={save}>Registrar</Button>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nº do pedido"><Input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value.replace(/\D/g, "") })} /></Field>
          <Field label="Valor recebido"><Input value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="R$ 0,00" /></Field>
          <Field label="Forma"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{Object.entries(PAYMENT_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Referência (ID da transação)" hint="Impede lançamento duplicado"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
          <Field className="sm:col-span-2" label="Comprovante"><Input type="file" accept="application/pdf,image/*" className="h-auto py-2" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
          <Field className="sm:col-span-2" label="Observações"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  );
}

function Payouts() {
  const toast = useToast();
  const [tab, setTab] = React.useState<"validar" | "pendentes" | "programados" | "historico">("validar");
  const orders = useData(async () => must(await supabase().from("orders").select("id, number, store_id, payout_cents, travel_fee_cents, completed_at, payout_status, stores(trade_name)")
    .eq("status", "finalizado").in("payout_status", ["aguardando_validacao", "repasse_pendente"]).order("completed_at")) as any[], []);
  const payouts = useData(async () => must(await supabase().from("payouts").select("*, stores(trade_name)").order("created_at", { ascending: false }).limit(200)) as any[], []);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [pay, setPay] = React.useState<any | null>(null);
  const [ref, setRef] = React.useState(""); const [file, setFile] = React.useState<File | null>(null);
  const [date_, setDate] = React.useState(new Date().toISOString().slice(0, 10));

  async function validate(ids: string[]) {
    for (const id of ids) { const { error } = await supabase().rpc("validate_payout", { p_order: id }); if (error) return toast.error("Erro", errorMessage(error)); }
    toast.success(`${ids.length} pedido(s) validado(s)`); setSel(new Set()); orders.reload();
  }
  async function schedule() {
    const chosen = (orders.data ?? []).filter((o) => sel.has(o.id));
    const byStore = new Map<string, string[]>();
    chosen.forEach((o) => byStore.set(o.store_id, [...(byStore.get(o.store_id) ?? []), o.id]));
    for (const [store, ids] of byStore) {
      const { error } = await supabase().rpc("create_payout", { p_store: store, p_orders: ids, p_date: date_ });
      if (error) return toast.error("Erro ao programar", errorMessage(error));
    }
    toast.success(`${byStore.size} repasse(s) programado(s)`); setSel(new Set()); orders.reload(); payouts.reload(); setTab("programados");
  }
  async function markPaid() {
    let proof: string | null = null;
    if (file) { const path = `repasses/${pay.id}-${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`; const up = await supabase().storage.from("finance-proofs").upload(path, file); if (up.error) return toast.error("Falha no comprovante", errorMessage(up.error)); proof = path; }
    const { error } = await supabase().rpc("mark_payout_paid", { p_payout: pay.id, p_reference: ref, p_proof: proof });
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success("Repasse marcado como realizado"); setPay(null); setRef(""); setFile(null); payouts.reload();
  }
  async function bankOf(storeId: string) {
    const { data } = await supabase().from("store_bank_accounts").select("*").eq("store_id", storeId).maybeSingle();
    return data;
  }
  const list = (orders.data ?? []).filter((o) => o.payout_status === (tab === "validar" ? "aguardando_validacao" : "repasse_pendente"));
  const total = list.filter((o) => sel.has(o.id)).reduce((s, o) => s + o.payout_cents + o.travel_fee_cents, 0);
  return (
    <>
      <PageHeader title="Repasses" description="Fluxo: pedido concluído → validação → repasse programado → pagamento com comprovante. Nada é marcado como pago sem referência real." />
      <Tabs className="mb-4 w-fit" value={tab} onChange={(v) => { setTab(v); setSel(new Set()); }} items={[
        { id: "validar", label: "Validar", count: orders.data?.filter((o) => o.payout_status === "aguardando_validacao").length },
        { id: "pendentes", label: "Pendentes", count: orders.data?.filter((o) => o.payout_status === "repasse_pendente").length },
        { id: "programados", label: "Programados", count: payouts.data?.filter((p) => p.status === "programado").length },
        { id: "historico", label: "Realizados" }]} />
      {(tab === "validar" || tab === "pendentes") && (
        <Card>
          {sel.size > 0 && <div className="flex flex-wrap items-center gap-3 border-b border-line bg-info-soft/50 px-4 py-3 text-sm"><strong>{sel.size} pedido(s) · {money(total)}</strong>
            {tab === "validar" ? <Button size="sm" onClick={() => validate([...sel])}>Validar selecionados</Button> : <><Input type="date" value={date_} onChange={(e) => setDate(e.target.value)} className="h-9 w-40" /><Button size="sm" onClick={schedule}>Programar repasse (agrupa por loja)</Button></>}</div>}
          {!list.length ? <EmptyState title="Nada por aqui" /> : <Table><thead><tr><th className="w-8"><input type="checkbox" aria-label="Todos" onChange={(e) => setSel(e.target.checked ? new Set(list.map((o) => o.id)) : new Set())} /></th><th>Pedido</th><th>Loja</th><th>Concluído</th><th className="text-right">Repasse</th></tr></thead>
            <tbody>{list.map((o) => <tr key={o.id}><td><input type="checkbox" aria-label="Selecionar" checked={sel.has(o.id)} onChange={() => { const s = new Set(sel); if (s.has(o.id)) s.delete(o.id); else s.add(o.id); setSel(s); }} /></td><td className="font-semibold">#{o.number}</td><td>{o.stores?.trade_name}</td><td>{dateTime(o.completed_at)}</td><td className="tabular text-right font-semibold">{money(o.payout_cents + o.travel_fee_cents)}</td></tr>)}</tbody></Table>}
        </Card>
      )}
      {(tab === "programados" || tab === "historico") && (
        <Card>{!payouts.data?.filter((p) => p.status === (tab === "programados" ? "programado" : "realizado")).length ? <EmptyState title="Nenhum repasse" /> : <Table><thead><tr><th>#</th><th>Loja</th><th>Valor</th><th>Data</th><th>Status</th><th></th></tr></thead>
          <tbody>{payouts.data.filter((p) => p.status === (tab === "programados" ? "programado" : "realizado")).map((p) => <tr key={p.id}><td className="font-semibold">{p.number}</td><td>{p.stores?.trade_name}</td><td className="tabular font-bold">{money(p.amount_cents)}</td>
            <td>{p.paid_at ? dateTime(p.paid_at) : p.scheduled_for ? date(p.scheduled_for + "T12:00:00") : "—"}</td><td><Badge tone={p.status === "realizado" ? "success" : "info"}>{p.status}</Badge></td>
            <td>{p.status === "programado" && <Button size="sm" onClick={async () => setPay({ ...p, bank: await bankOf(p.store_id) })}>Marcar como pago</Button>}{p.reference && <span className="text-xs text-muted">{p.reference}</span>}</td></tr>)}</tbody></Table>}</Card>
      )}
      {pay && <Modal open onOpenChange={(o) => !o && setPay(null)} title={`Pagar repasse #${pay.number}`} description={`${pay.stores?.trade_name} · ${money(pay.amount_cents)}`} footer={<Button variant="success" onClick={markPaid} disabled={!ref.trim() && !file}>Confirmar pagamento</Button>}>
        <div className="space-y-4">
          {pay.bank ? <Alert tone="info" title="Dados para transferência">{pay.bank.holder_name} ({pay.bank.holder_document}) · {pay.bank.bank_name} ag. {pay.bank.agency} cc {pay.bank.account}{pay.bank.pix_key ? ` · Pix: ${pay.bank.pix_key}` : ""}</Alert> : <Alert tone="danger">Loja sem dados bancários cadastrados.</Alert>}
          <Field label="Referência da transferência (ID Pix / TED)"><Input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
          <Field label="Comprovante"><label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line p-3 text-sm"><Upload className="size-4" />{file?.name ?? "Anexar arquivo"}<input type="file" className="sr-only" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label></Field>
        </div>
      </Modal>}
    </>
  );
}

function Reconciliation() {
  const q = useData(async () => {
    const sb = supabase();
    const [o, p] = await Promise.all([
      sb.from("orders").select("id, number, status, customer_name, payment_method, created_at, order_financials(sale_price_cents)").neq("status", "cancelado").order("created_at", { ascending: false }).limit(300),
      sb.from("payments").select("order_id, amount_cents").eq("status", "confirmed"),
    ]);
    const paid = new Map<string, number>();
    (p.data ?? []).forEach((x: any) => paid.set(x.order_id, (paid.get(x.order_id) ?? 0) + x.amount_cents));
    return (must(o) as any[]).map((x) => { const sale = x.order_financials?.sale_price_cents ?? 0; const rec = paid.get(x.id) ?? 0; return { ...x, sale, rec, diff: rec - sale }; });
  }, []);
  const [only, setOnly] = React.useState(true);
  const rows = (q.data ?? []).filter((r) => !only || r.diff !== 0);
  return (
    <>
      <PageHeader title="Conciliação" description="Compara o preço confirmado de cada pedido com os recebimentos registrados." actions={<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Somente divergências</label>} />
      <Card>{!rows.length ? <EmptyState icon={Scale} title="Tudo conciliado" /> : <Table><thead><tr><th>Pedido</th><th>Cliente</th><th>Pagamento</th><th className="text-right">Venda</th><th className="text-right">Recebido</th><th className="text-right">Diferença</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="font-semibold">#{r.number}</td><td>{r.customer_name}</td><td>{PAYMENT_METHOD[r.payment_method]}</td><td className="tabular text-right">{money(r.sale)}</td><td className="tabular text-right">{money(r.rec)}</td>
          <td className={cn("tabular text-right font-semibold", r.diff < 0 ? "text-danger" : r.diff > 0 ? "text-warning" : "text-success")}>{money(r.diff)}</td></tr>)}</tbody></Table>}</Card>
    </>
  );
}

const EXP: Record<string, string> = { trafego_pago: "Tráfego pago", taxas_pagamento: "Taxas de pagamento", tributos: "Tributos", operacional: "Operacional", pessoal: "Pessoal", outros: "Outros" };
function Expenses() {
  const toast = useToast();
  const list = useData(async () => must(await supabase().from("expenses").select("*").order("incurred_on", { ascending: false }).limit(300)) as any[], []);
  const [e, setE] = React.useState<any | null>(null);
  async function save() {
    const amount = parseMoney(e.amount ?? ""); if (!amount || !e.description) return toast.error("Valor e descrição obrigatórios");
    const { error } = await supabase().from("expenses").insert({ category: e.category, amount_cents: amount, incurred_on: e.incurred_on, campaign: e.campaign || null, city: e.city || null, description: e.description });
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success("Despesa lançada"); setE(null); list.reload();
  }
  return (
    <>
      <PageHeader title="Despesas" description="Investimento em tráfego, taxas, tributos e custos operacionais — base para margem de contribuição e resultado." actions={<Button onClick={() => setE({ category: "trafego_pago", incurred_on: new Date().toISOString().slice(0, 10) })}><Plus className="size-4" /> Lançar despesa</Button>} />
      <Card>{!list.data?.length ? <EmptyState icon={Receipt} title="Nenhuma despesa lançada" /> : <Table><thead><tr><th>Data</th><th>Categoria</th><th>Descrição</th><th>Campanha</th><th className="text-right">Valor</th></tr></thead>
        <tbody>{list.data.map((x) => <tr key={x.id}><td>{date(x.incurred_on + "T12:00:00")}</td><td>{EXP[x.category]}</td><td>{x.description}</td><td>{x.campaign ?? "—"}</td><td className="tabular text-right font-semibold">{money(x.amount_cents)}</td></tr>)}</tbody></Table>}</Card>
      {e && <Modal open onOpenChange={(o) => !o && setE(null)} title="Lançar despesa" footer={<Button onClick={save}>Salvar</Button>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Categoria"><Select value={e.category} onChange={(x) => setE({ ...e, category: x.target.value })}>{Object.entries(EXP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Data"><Input type="date" value={e.incurred_on} onChange={(x) => setE({ ...e, incurred_on: x.target.value })} /></Field>
          <Field label="Valor"><Input value={e.amount ?? ""} onChange={(x) => setE({ ...e, amount: x.target.value })} placeholder="R$ 0,00" /></Field>
          <Field label="Campanha (UTM)"><Input value={e.campaign ?? ""} onChange={(x) => setE({ ...e, campaign: x.target.value })} /></Field>
          <Field className="sm:col-span-2" label="Descrição"><Input value={e.description ?? ""} onChange={(x) => setE({ ...e, description: x.target.value })} /></Field>
        </div>
      </Modal>}
    </>
  );
}

const GROUPS = { order: "Pedido", product: "Produto", brand: "Marca", store: "Loja", city: "Cidade", campaign: "Campanha", day: "Dia", month: "Mês" } as const;
function Profitability() {
  const p = usePeriod();
  const [g, setG] = React.useState<keyof typeof GROUPS>("store");
  const r = useData(async () => must(await supabase().rpc("finance_report", { ...p.range, p_group: g })) as any, [p.range.p_from, p.range.p_to, g]);
  return (
    <>
      <PageHeader title="Rentabilidade" description="Margem bruta por dimensão. Região = cidade." actions={p.picker} />
      <Card>
        <CardHeader title="Agrupar por" action={<Select value={g} onChange={(e) => setG(e.target.value as keyof typeof GROUPS)} className="w-44">{Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>} />
        <Table><thead><tr><th>{GROUPS[g]}</th><th>Pedidos</th><th className="text-right">Vendas</th><th className="text-right">Custo (repasses)</th><th className="text-right">Margem bruta</th><th className="text-right">%</th></tr></thead>
          <tbody>{r.data?.rows.map((x: any) => <tr key={x.key}><td className="font-medium">{x.key}</td><td>{x.orders}</td><td className="tabular text-right">{money(x.sale_cents)}</td><td className="tabular text-right">{money(x.cost_cents)}</td><td className="tabular text-right font-semibold text-success">{money(x.gross_margin_cents)}</td><td className="text-right">{x.sale_cents ? Math.round((x.gross_margin_cents / x.sale_cents) * 100) : 0}%</td></tr>)}</tbody></Table>
      </Card>
    </>
  );
}

function Reports() {
  const p = usePeriod();
  async function exportLedger() {
    const rows = must(await supabase().from("financial_transactions").select("*, orders(number), stores(trade_name)").gte("created_at", p.range.p_from).lte("created_at", p.range.p_to).order("created_at").limit(10000)) as any[];
    downloadCsv(`ledger-${p.from}-${p.to}.csv`, [["ID", "Data", "Tipo", "Conta", "Pedido", "Loja", "Valor", "Descrição", "Estorno de"], ...rows.map((r) => [r.id, dateTime(r.created_at), r.kind, r.account, r.orders?.number ?? "", r.stores?.trade_name ?? "", (Number(r.amount_cents) / 100).toFixed(2).replace(".", ","), r.description, r.reversal_of ?? ""])]);
  }
  async function exportOrders() {
    const r = must(await supabase().rpc("finance_report", { ...p.range, p_group: "order" })) as any;
    downloadCsv(`pedidos-${p.from}-${p.to}.csv`, [["Pedido", "Vendas", "Custo", "Margem", "Recebido"], ...r.rows.map((x: any) => [x.key, x.sale_cents / 100, x.cost_cents / 100, x.gross_margin_cents / 100, x.received_cents / 100])]);
  }
  return (
    <>
      <PageHeader title="Relatórios financeiros" actions={p.picker} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-5"><h2 className="font-bold">Ledger (livro-razão)</h2><p className="mt-1 text-sm text-muted">Todos os lançamentos imutáveis do período, incluindo ajustes e estornos.</p><Button className="mt-4" variant="secondary" onClick={exportLedger}><Download className="size-4" /> Exportar CSV</Button></Card>
        <Card className="p-5"><h2 className="font-bold">Rentabilidade por pedido</h2><p className="mt-1 text-sm text-muted">Venda, custo, margem e recebimento de cada pedido.</p><Button className="mt-4" variant="secondary" onClick={exportOrders}><Download className="size-4" /> Exportar CSV</Button></Card>
      </div>
      <Alert tone="info" className="mt-4">O fluxo fiscal (emissão de notas e responsabilidade pela venda) deve ser configurado conforme o modelo validado pela contabilidade. Os relatórios aqui são gerenciais.</Alert>
    </>
  );
}
