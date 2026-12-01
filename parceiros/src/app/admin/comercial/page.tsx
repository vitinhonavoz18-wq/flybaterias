"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Battery, Car, CheckCircle2, Copy, MapPin, MessageCircle, Search, User, Calculator, Send, AlertTriangle } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Switch, Table, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { centsToInput, maskCep, maskPhone, money, onlyDigits, parseMoney } from "@/lib/format";
import { PAYMENT_METHOD, REASONS, SERVICE_MODE, TECHNOLOGY } from "@/lib/labels";
import { errorMessage, cn } from "@/lib/utils";

const empty = {
  customer_id: "", customer_name: "", customer_phone: "", lead_id: "",
  vehicle_id: "", vehicle_make: "", vehicle_model: "", vehicle_year: "", vehicle_version: "", vehicle_engine: "", vehicle_start_stop: false, technical_notes: "",
  cep: "", street: "", address_number: "", complement: "", neighborhood: "", city: "Salvador", state: "BA", reference: "", lat: "", lng: "",
  battery_id: "", quantity: 1, payment_method: "pix", service_mode: "entrega_instalacao", requested_deadline: "", priority: "normal", notes: "",
};

function Commercial() {
  const toast = useToast();
  const params = useSearchParams();
  const [f, setF] = React.useState({ ...empty, lead_id: params.get("lead") ?? "" });
  const set = (p: Partial<typeof empty>) => setF((s) => ({ ...s, ...p }));
  const [phoneSearch, setPhoneSearch] = React.useState("");
  const [battQ, setBattQ] = React.useState("");
  const [avail, setAvail] = React.useState<any | null>(null);
  const [sale, setSale] = React.useState("");
  const [checking, setChecking] = React.useState(false);
  const [quote, setQuote] = React.useState<{ id: string; number: number } | null>(null);
  const [approved, setApproved] = React.useState(false);
  const [result, setResult] = React.useState<any | null>(null);
  const [creating, setCreating] = React.useState(false);

  // Lead pré-selecionado (vindo do CRM)
  React.useEffect(() => {
    if (!f.lead_id) return;
    supabase().from("leads").select("*").eq("id", f.lead_id).single().then(({ data }) => {
      if (data) set({ customer_name: data.name, customer_phone: maskPhone(data.phone ?? ""), neighborhood: data.neighborhood ?? "", technical_notes: data.vehicle_text ?? "" });
    });
  }, [f.lead_id]);

  const customers = useData(async () => onlyDigits(phoneSearch).length >= 4 || phoneSearch.length >= 3
    ? must(await supabase().from("customers").select("*, customer_addresses(*)").or(`phone.ilike.%${onlyDigits(phoneSearch) || "x"}%,name.ilike.%${phoneSearch}%`).is("anonymized_at", null).limit(6)) as any[] : [], [phoneSearch]);
  const vehicles = useData(async () => f.vehicle_make.length >= 2 ? must(await supabase().from("vehicles").select("*").ilike("make", `%${f.vehicle_make}%`).ilike("model", `%${f.vehicle_model}%`).limit(8)) as any[] : [], [f.vehicle_make, f.vehicle_model]);
  const compatible = useData(async () => f.vehicle_id ? must(await supabase().from("vehicle_battery_applications").select("verified, source, is_primary, batteries(*, brands(name))").eq("vehicle_id", f.vehicle_id)) as any[] : [], [f.vehicle_id]);
  const batteries = useData(async () => {
    let q = supabase().from("batteries").select("*, brands(name)").eq("active", true).order("ampere_hours").limit(20);
    if (battQ.trim()) q = q.or(`model.ilike.%${battQ.trim()}%,sku.ilike.%${battQ.trim()}%`);
    return must(await q) as any[];
  }, [battQ]);
  const selectedBattery = [...(batteries.data ?? []), ...(compatible.data ?? []).map((c) => c.batteries)].find((b) => b?.id === f.battery_id);

  async function lookupCep(v: string) {
    const d = onlyDigits(v); if (d.length !== 8) return;
    try { const j = await (await fetch(`https://viacep.com.br/ws/${d}/json/`)).json(); if (!j.erro) set({ street: j.logradouro, neighborhood: j.bairro, city: j.localidade, state: j.uf }); } catch { /* opcional */ }
  }
  async function check(salePrice?: number | null) {
    if (!f.battery_id) return toast.error("Selecione a bateria");
    if (!f.neighborhood && !f.cep && !f.lat) return toast.error("Informe a localização (bairro ou CEP)");
    setChecking(true);
    const { data, error } = await supabase().rpc("check_availability", { p_battery: f.battery_id, p_qty: f.quantity, p_lat: f.lat ? Number(f.lat) : null, p_lng: f.lng ? Number(f.lng) : null,
      p_cep: onlyDigits(f.cep) || null, p_neighborhood: f.neighborhood || null, p_city: f.city || null, p_sale_cents: salePrice ?? null });
    setChecking(false);
    if (error) return toast.error("Erro na consulta", errorMessage(error));
    setAvail(data);
    if (salePrice == null && (data as any).sale_price_cents) setSale(centsToInput((data as any).sale_price_cents));
  }
  const saleCents = parseMoney(sale);
  const waText = selectedBattery && saleCents ? [
    `Olá${f.customer_name ? ` ${f.customer_name.split(" ")[0]}` : ""}! Segue seu orçamento FlyBaterias ${quote ? `#${quote.number}` : ""}:`,
    `🚗 ${[f.vehicle_make, f.vehicle_model, f.vehicle_year].filter(Boolean).join(" ")}`,
    `🔋 ${selectedBattery.brands?.name} ${selectedBattery.model} — ${selectedBattery.ampere_hours}Ah ${TECHNOLOGY[selectedBattery.technology] ?? ""}`,
    `🛠️ ${SERVICE_MODE[f.service_mode]}${f.neighborhood ? ` em ${f.neighborhood}` : ""}`,
    `💰 Total: ${money(saleCents)}${f.quantity > 1 ? ` (${f.quantity} unidades)` : ""}`,
    selectedBattery.warranty_months ? `✅ Garantia de ${selectedBattery.warranty_months} meses` : "",
    "Posso confirmar seu pedido?",
  ].filter(Boolean).join("\n") : "";

  async function saveQuote() {
    if (!saleCents) return toast.error("Informe o preço de venda");
    const { data, error } = await supabase().from("quotes").insert({
      lead_id: f.lead_id || null, customer_id: f.customer_id || null, vehicle_id: f.vehicle_id || null, battery_id: f.battery_id, quantity: f.quantity,
      sale_price_cents: saleCents, reference_cost_cents: avail?.reference_cost_cents ?? null, status: "sent", message: waText,
      vehicle: { make: f.vehicle_make, model: f.vehicle_model, year: f.vehicle_year, version: f.vehicle_version, engine: f.vehicle_engine },
      valid_until: new Date(Date.now() + 24 * 3600e3).toISOString(),
    }).select("id, number").single();
    if (error) return toast.error("Erro ao gerar orçamento", errorMessage(error));
    setQuote(data);
    if (f.lead_id) await supabase().from("leads").update({ stage: "orcamento_enviado" }).eq("id", f.lead_id);
    toast.success(`Orçamento #${data.number} gerado`);
  }
  async function confirm() {
    if (!saleCents) return;
    setCreating(true);
    const payload = {
      ...f, customer_id: f.customer_id || undefined, lead_id: f.lead_id || undefined, vehicle_id: f.vehicle_id || undefined, quote_id: quote?.id,
      customer_phone: onlyDigits(f.customer_phone), cep: onlyDigits(f.cep), vehicle_year: f.vehicle_year ? Number(f.vehicle_year) : undefined,
      lat: f.lat ? Number(f.lat) : undefined, lng: f.lng ? Number(f.lng) : undefined, sale_price_cents: saleCents,
      idempotency_key: `manual:${quote?.id ?? crypto.randomUUID()}`,
    };
    const { data, error } = await supabase().rpc("create_order", { p: payload });
    setCreating(false);
    if (error) return toast.error("Não foi possível confirmar a venda", errorMessage(error));
    setResult(data);
    toast.success(`Pedido #${(data as any).number} criado`, (data as any).distribution?.result === "offered" ? "Oferta enviada ao parceiro." : "Encaminhado para intervenção manual.");
  }

  if (result) return (
    <Card className="mx-auto max-w-xl p-8 text-center">
      <CheckCircle2 className="mx-auto size-12 text-success" />
      <h1 className="mt-3 text-xl font-bold">Venda confirmada — pedido #{result.number}</h1>
      <p className="mt-2 text-muted">{result.distribution?.result === "offered" ? "O motor enviou a oferta para o parceiro de menor custo elegível. Acompanhe em tempo real." : "Nenhuma loja elegível no momento: o pedido está na fila de intervenção manual."}</p>
      <div className="mt-6 flex justify-center gap-2"><Link href={`/admin/pedidos?id=${result.order_id}`} className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-fg">Acompanhar pedido</Link><Button variant="secondary" onClick={() => { setF(empty); setAvail(null); setSale(""); setQuote(null); setApproved(false); setResult(null); }}>Novo atendimento</Button></div>
    </Card>
  );

  const eligible = (avail?.stores ?? []).filter((s: any) => s.eligible || s.cooldown_only);
  const margin = avail?.with_sale_price;
  return (
    <>
      <PageHeader title="Central comercial" description="Atendimento → orçamento → venda confirmada → distribuição automática. Um clique no WhatsApp NÃO cria pedido nem reserva estoque." />
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><User className="size-4 text-primary" /> 1. Cliente</span>} />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field className="sm:col-span-2" label="Localizar cliente existente (telefone ou nome)">
                <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={phoneSearch} onChange={(e) => setPhoneSearch(e.target.value)} className="pl-9" /></div>
              </Field>
              {!!customers.data?.length && <ul className="space-y-1 sm:col-span-2">{customers.data.map((c) => (
                <li key={c.id}><button className={cn("w-full rounded-lg border px-3 py-2 text-left text-sm", f.customer_id === c.id ? "border-primary bg-info-soft" : "border-line hover:bg-surface-2")} onClick={() => {
                  const a = c.customer_addresses?.[0] ?? {};
                  set({ customer_id: c.id, customer_name: c.name, customer_phone: maskPhone(c.phone), cep: a.cep ? maskCep(a.cep) : "", street: a.street ?? "", address_number: a.number ?? "", complement: a.complement ?? "", neighborhood: a.neighborhood ?? "", city: a.city ?? "Salvador", reference: a.reference ?? "" });
                }}>{c.name} · {maskPhone(c.phone)}</button></li>))}</ul>}
              <Field label="Nome"><Input value={f.customer_name} onChange={(e) => set({ customer_name: e.target.value, customer_id: "" })} /></Field>
              <Field label="Telefone / WhatsApp"><Input value={f.customer_phone} onChange={(e) => set({ customer_phone: maskPhone(e.target.value), customer_id: "" })} inputMode="tel" /></Field>
            </div>
          </Card>

          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Car className="size-4 text-primary" /> 2. Veículo</span>} />
            <div className="grid gap-4 p-5 sm:grid-cols-6">
              <Field className="sm:col-span-2" label="Marca"><Input value={f.vehicle_make} onChange={(e) => set({ vehicle_make: e.target.value, vehicle_id: "" })} /></Field>
              <Field className="sm:col-span-2" label="Modelo"><Input value={f.vehicle_model} onChange={(e) => set({ vehicle_model: e.target.value, vehicle_id: "" })} /></Field>
              <Field className="sm:col-span-2" label="Ano"><Input value={f.vehicle_year} onChange={(e) => set({ vehicle_year: e.target.value.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" /></Field>
              <Field className="sm:col-span-2" label="Versão"><Input value={f.vehicle_version} onChange={(e) => set({ vehicle_version: e.target.value })} /></Field>
              <Field className="sm:col-span-2" label="Motorização"><Input value={f.vehicle_engine} onChange={(e) => set({ vehicle_engine: e.target.value })} placeholder="1.0, 1.6…" /></Field>
              <label className="flex items-end gap-2 pb-2 text-sm sm:col-span-2"><Switch checked={f.vehicle_start_stop} onCheckedChange={(c) => set({ vehicle_start_stop: c })} label="Start-Stop" /> Sistema Start-Stop</label>
              {!!vehicles.data?.length && <div className="sm:col-span-6"><p className="mb-1.5 text-xs font-semibold text-muted">Veículos na base de aplicações:</p><div className="flex flex-wrap gap-2">{vehicles.data.map((v) => (
                <button key={v.id} onClick={() => set({ vehicle_id: v.id, vehicle_make: v.make, vehicle_model: v.model, vehicle_version: v.version ?? "", vehicle_engine: v.engine ?? "", vehicle_start_stop: v.start_stop })} className={cn("rounded-full border px-3 py-1 text-xs", f.vehicle_id === v.id ? "border-primary bg-primary text-primary-fg" : "border-line")}>{v.make} {v.model} {v.year_start}–{v.year_end ?? "atual"} {v.engine}</button>
              ))}</div></div>}
              <Field className="sm:col-span-6" label="Observações técnicas"><Input value={f.technical_notes} onChange={(e) => set({ technical_notes: e.target.value })} /></Field>
            </div>
          </Card>

          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><MapPin className="size-4 text-primary" /> 3. Localização do atendimento</span>} />
            <div className="grid gap-4 p-5 sm:grid-cols-6">
              <Field className="sm:col-span-2" label="CEP"><Input value={f.cep} onChange={(e) => { const m = maskCep(e.target.value); set({ cep: m }); lookupCep(m); }} inputMode="numeric" /></Field>
              <Field className="sm:col-span-3" label="Rua"><Input value={f.street} onChange={(e) => set({ street: e.target.value })} /></Field>
              <Field className="sm:col-span-1" label="Nº"><Input value={f.address_number} onChange={(e) => set({ address_number: e.target.value })} /></Field>
              <Field className="sm:col-span-2" label="Complemento"><Input value={f.complement} onChange={(e) => set({ complement: e.target.value })} /></Field>
              <Field className="sm:col-span-2" label="Bairro"><Input value={f.neighborhood} onChange={(e) => set({ neighborhood: e.target.value })} /></Field>
              <Field className="sm:col-span-2" label="Cidade"><Input value={f.city} onChange={(e) => set({ city: e.target.value })} /></Field>
              <Field className="sm:col-span-4" label="Ponto de referência"><Input value={f.reference} onChange={(e) => set({ reference: e.target.value })} /></Field>
              <Field className="sm:col-span-1" label="Latitude" hint="Opcional"><Input value={f.lat} onChange={(e) => set({ lat: e.target.value })} /></Field>
              <Field className="sm:col-span-1" label="Longitude"><Input value={f.lng} onChange={(e) => set({ lng: e.target.value })} /></Field>
            </div>
          </Card>

          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Battery className="size-4 text-primary" /> 4. Bateria compatível</span>} />
            <div className="space-y-4 p-5">
              {f.vehicle_id && <div>
                <p className="mb-2 text-sm font-semibold">Aplicações cadastradas para o veículo</p>
                {!compatible.data?.length ? <Alert tone="warning">Sem aplicação cadastrada para este veículo. Confirme a compatibilidade com fonte confiável antes de vender.</Alert> : (
                  <div className="grid gap-2 sm:grid-cols-2">{compatible.data.map((c) => <BatteryOption key={c.batteries.id} b={c.batteries} selected={f.battery_id === c.batteries.id} onPick={() => { set({ battery_id: c.batteries.id }); setAvail(null); }} extra={c.verified ? <Badge tone="success">Verificada</Badge> : <Badge tone="warning">Não verificada</Badge>} />)}</div>
                )}
              </div>}
              <Field label="Buscar no catálogo universal"><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={battQ} onChange={(e) => setBattQ(e.target.value)} className="pl-9" placeholder="Modelo ou SKU" /></div></Field>
              <div className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">{batteries.data?.map((b) => <BatteryOption key={b.id} b={b} selected={f.battery_id === b.id} onPick={() => { set({ battery_id: b.id }); setAvail(null); }} />)}</div>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Quantidade"><Input type="number" min={1} max={10} value={f.quantity} onChange={(e) => set({ quantity: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })} className="w-24" /></Field>
                <Button onClick={() => check()} loading={checking} disabled={!f.battery_id}><Calculator className="size-4" /> 5. Consultar fornecedores e preço</Button>
              </div>
            </div>
          </Card>

          {avail && (
            <Card>
              <CardHeader title="Fornecedores analisados" description={`${eligible.length} elegível(is) de ${avail.stores.length} que vendem este produto. Visível só para a equipe FlyBaterias.`} />
              <Table>
                <thead><tr><th>Loja</th><th>Repasse</th><th>Desloc.</th><th>Custo total</th><th>Margem est.</th><th>Situação</th></tr></thead>
                <tbody>{avail.stores.map((s: any) => (
                  <tr key={s.store_id}><td className="font-medium">{s.store_name}{s.distance_km != null && <div className="text-xs text-muted">{String(s.distance_km).replace(".", ",")} km · ~{s.eta_minutes} min</div>}</td><td className="tabular">{money(s.payout_cents)}</td><td className="tabular">{money(s.travel_fee_cents)}</td><td className="tabular font-semibold">{money(s.total_cost_cents)}</td>
                    <td className={cn("tabular", s.estimated_margin_cents < s.min_margin_cents ? "text-danger" : "text-success")}>{money(s.estimated_margin_cents)}</td>
                    <td>{s.eligible ? <Badge tone="success">Elegível</Badge> : <div className="flex flex-wrap gap-1">{s.reasons.map((r: string) => <Badge key={r} tone={r === "em_intervalo" ? "warning" : "danger"}>{REASONS[r] ?? r}</Badge>)}</div>}</td></tr>
                ))}</tbody>
              </Table>
              {!avail.stores.length && <p className="p-5 text-sm text-muted">Nenhum parceiro vende este produto ainda.</p>}
            </Card>
          )}
        </div>

        <div className="space-y-6 xl:sticky xl:top-24 xl:self-start">
          <Card>
            <CardHeader title="6. Orçamento" />
            <div className="space-y-4 p-5">
              {!avail ? <p className="text-sm text-muted">Selecione a bateria e consulte os fornecedores para calcular o preço sugerido.</p> : !avail.reference_cost_cents ? (
                <Alert tone="danger" title="Sem fornecedor disponível">Nenhuma loja pode atender agora. Você ainda pode confirmar a venda: o pedido irá para intervenção manual.</Alert>
              ) : (
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <dt className="text-muted">Menor custo</dt><dd className="tabular text-right font-semibold">{money(avail.reference_cost_cents)}</dd>
                  <dt className="text-muted">Regra de margem</dt><dd className="text-right">{avail.suggested?.rule_name}</dd>
                  <dt className="text-muted">Preço sugerido</dt><dd className="tabular text-right font-bold text-primary">{money(avail.suggested?.sale_price_cents)}</dd>
                </dl>
              )}
              <Field label="Preço de venda ao consumidor" hint="O preço confirmado com o cliente fica travado no pedido."><Input value={sale} onChange={(e) => setSale(e.target.value)} onBlur={() => saleCents && avail && check(saleCents)} inputMode="decimal" placeholder="R$ 0,00" className="text-lg font-bold" /></Field>
              {margin && <div className={cn("rounded-xl p-3 text-sm", margin.margin_ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
                <p className="font-semibold">{margin.margin_ok ? "Margem dentro da regra" : <span className="flex items-center gap-1.5"><AlertTriangle className="size-4" /> Margem abaixo do mínimo</span>}</p>
                <p>Bruta {money(margin.gross_margin_cents)} · contribuição {money(margin.contribution_margin_cents)} (mín. {money(margin.min_margin_cents)})</p>
                {margin.payment_fee_cents > 0 && <p className="text-xs opacity-80">Taxa de pagamento {money(margin.payment_fee_cents)} · tributos est. {money(margin.tax_cents)}</p>}
              </div>}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={saveQuote} disabled={!saleCents || !f.battery_id}>Gerar orçamento</Button>
                {waText && <Button variant="secondary" onClick={() => { navigator.clipboard.writeText(waText); toast.success("Mensagem copiada"); }}><Copy className="size-4" /> Copiar</Button>}
                {waText && f.customer_phone && <a href={`https://wa.me/55${onlyDigits(f.customer_phone)}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#25d366] px-4 text-sm font-semibold text-[#06142f]"><MessageCircle className="size-4" /> WhatsApp</a>}
              </div>
              {waText && <Textarea readOnly value={waText} className="min-h-40 text-xs" />}
            </div>
          </Card>
          <Card>
            <CardHeader title="7. Aprovação e venda" />
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <Field label="Pagamento"><Select value={f.payment_method} onChange={(e) => set({ payment_method: e.target.value })}>{Object.entries(PAYMENT_METHOD).filter(([k]) => k !== "outro").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Atendimento"><Select value={f.service_mode} onChange={(e) => set({ service_mode: e.target.value })}>{Object.entries(SERVICE_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Prazo solicitado"><Input value={f.requested_deadline} onChange={(e) => set({ requested_deadline: e.target.value })} placeholder="Ex.: até 1h" /></Field>
              <Field label="Prioridade"><Select value={f.priority} onChange={(e) => set({ priority: e.target.value })}><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option></Select></Field>
              <Field className="sm:col-span-2" label="Observações para a loja"><Textarea value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
              <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-0.5 size-4" checked={approved} onChange={(e) => setApproved(e.target.checked)} /> O cliente aprovou o orçamento e confirmou a compra.</label>
              <Button className="sm:col-span-2" size="lg" variant="volt" disabled={!approved || !saleCents || !f.battery_id || !f.customer_name || onlyDigits(f.customer_phone).length < 10} loading={creating} onClick={confirm}><Send className="size-4" /> Confirmar venda e distribuir</Button>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function BatteryOption({ b, selected, onPick, extra }: { b: any; selected: boolean; onPick: () => void; extra?: React.ReactNode }) {
  return (
    <button onClick={onPick} className={cn("rounded-xl border p-3 text-left text-sm transition", selected ? "border-primary bg-info-soft ring-2 ring-primary/20" : "border-line hover:bg-surface-2")}>
      <p className="font-semibold">{b.brands?.name} {b.model}</p>
      <p className="text-xs text-muted">{b.sku} · {b.ampere_hours}Ah · {TECHNOLOGY[b.technology]}{b.polarity ? ` · polo ${b.polarity}` : ""}</p>
      <div className="mt-1.5 flex flex-wrap gap-1">{extra}{b.review_status !== "reviewed" && <Badge tone="warning">Ficha em revisão</Badge>}{b.is_demo && <Badge tone="warning">Demo</Badge>}</div>
    </button>
  );
}

export default function Page() { return <React.Suspense><Commercial /></React.Suspense>; }
