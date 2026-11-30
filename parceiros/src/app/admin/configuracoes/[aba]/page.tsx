"use client";
import * as React from "react";
import { useParams } from "next/navigation";
import { Copy, FlaskConical, KeyRound, Plus, Trash2 } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Switch, Table } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { useAccess, can } from "@/hooks/use-access";
import { centsToInput, dateTime, money, parseMoney } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { env } from "@/lib/env";
import { errorMessage } from "@/lib/utils";

export default function Settings() {
  const { aba } = useParams<{ aba: string }>();
  if (aba === "usuarios") return <Users />;
  if (aba === "integracoes") return <Integrations />;
  if (aba === "auditoria") return <Audit />;
  if (aba === "simulador") return <Simulator />;
  return <Rules focus={aba === "tempos" ? "tempos" : "regras"} />;
}

function Rules({ focus }: { focus: "regras" | "tempos" }) {
  const toast = useToast();
  const { access } = useAccess();
  const editable = can.superAdmin(access?.staff_role);
  const s = useData(async () => must(await supabase().from("platform_settings").select("*").single()) as any, []);
  const [v, setV] = React.useState<any | null>(null);
  React.useEffect(() => { if (s.data) setV({ ...s.data, min: centsToInput(s.data.default_min_margin_cents), fixed: centsToInput(s.data.default_margin_fixed_cents) }); }, [s.data]);
  if (!v) return null;
  async function save() {
    const row = {
      cooldown_minutes: Number(v.cooldown_minutes), offer_timeout_seconds: Number(v.offer_timeout_seconds), allow_cooldown_bypass: v.allow_cooldown_bypass,
      max_distribution_attempts: Number(v.max_distribution_attempts), default_min_margin_cents: parseMoney(v.min) ?? 0, default_margin_fixed_cents: parseMoney(v.fixed) ?? 0,
      default_margin_percent_bps: Number(v.default_margin_percent_bps), payment_fee_bps: Number(v.payment_fee_bps), tax_bps: Number(v.tax_bps),
      quote_validity_hours: Number(v.quote_validity_hours), enable_simulator: env.appEnv === "production" ? false : v.enable_simulator, updated_at: new Date().toISOString(),
    };
    const { error } = await supabase().from("platform_settings").update(row).eq("id", true);
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success("Configurações salvas"); s.reload();
  }
  const num = (k: string, l: string, hint?: string) => <Field label={l} hint={hint}><Input type="number" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} disabled={!editable} /></Field>;
  return (
    <>
      <PageHeader title={focus === "tempos" ? "Intervalo e tempo de aceitação" : "Regras de distribuição"} description="Alterações valem para os próximos pedidos. Somente o Super Admin altera." actions={editable && <Button onClick={save}>Salvar</Button>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Tempos" /><div className="grid gap-4 p-5 sm:grid-cols-2">
          {num("cooldown_minutes", "Intervalo após aceite (minutos)", "Padrão: 20")}
          {num("offer_timeout_seconds", "Prazo para aceitar (segundos)", "Padrão: 60")}
          {num("max_distribution_attempts", "Máximo de tentativas por pedido", "Depois disso: intervenção manual")}
          {num("quote_validity_hours", "Validade do orçamento (horas)")}
          <label className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm sm:col-span-2"><span><strong className="block">Exceção quando todos estão em intervalo</strong><span className="text-muted">Oferece à loja de menor custo mesmo em intervalo, para o cliente não esperar. Nunca ignora estoque, capacidade, margem ou bloqueios.</span></span>
            <Switch checked={v.allow_cooldown_bypass} disabled={!editable} onCheckedChange={(c) => setV({ ...v, allow_cooldown_bypass: c })} label="Exceção" /></label>
        </div></Card>
        <Card><CardHeader title="Financeiro do motor" /><div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Margem fixa padrão (R$)"><Input value={v.fixed} onChange={(e) => setV({ ...v, fixed: e.target.value })} disabled={!editable} /></Field>
          {num("default_margin_percent_bps", "Margem % padrão (pontos-base)", "500 = 5%")}
          <Field label="Margem mínima por pedido (R$)"><Input value={v.min} onChange={(e) => setV({ ...v, min: e.target.value })} disabled={!editable} /></Field>
          {num("payment_fee_bps", "Taxa de pagamento (pontos-base)", "Ex.: 299 = 2,99%")}
          {num("tax_bps", "Tributos estimados (pontos-base)")}
          <p className="text-xs text-muted sm:col-span-2">Atual: margem mínima {money(s.data?.default_min_margin_cents)} · fuso {s.data?.timezone}</p>
        </div></Card>
        {focus === "regras" && <Card className="lg:col-span-2"><CardHeader title="Critérios de ordenação (fixos no servidor)" /><ol className="list-decimal space-y-1 p-5 pl-10 text-sm"><li>Menor custo total (repasse + deslocamento)</li><li>Menor tempo estimado de atendimento</li><li>Melhor taxa de aceitação (30 dias)</li><li>Há mais tempo sem aceitar pedido</li><li>Identificador da loja (desempate determinístico)</li></ol></Card>}
      </div>
    </>
  );
}

function Users() {
  const toast = useToast();
  const list = useData(async () => must(await supabase().from("platform_staff").select("*, profiles!platform_staff_user_id_fkey(full_name, email)").order("created_at")) as any[], []);
  const [email, setEmail] = React.useState(""); const [role, setRole] = React.useState("ATENDENTE_FLY");
  async function add() {
    const { data: p } = await supabase().from("profiles").select("id").ilike("email", email.trim()).maybeSingle();
    if (!p) return toast.error("Usuário não encontrado", "A pessoa precisa criar uma conta antes (tela de cadastro).");
    const { error } = await supabase().from("platform_staff").upsert({ user_id: p.id, role, active: true });
    if (error) return toast.error("Erro", errorMessage(error));
    toast.success("Acesso concedido"); setEmail(""); list.reload();
  }
  async function toggle(u: any) { const { error } = await supabase().from("platform_staff").update({ active: !u.active }).eq("user_id", u.user_id); if (error) toast.error("Erro", errorMessage(error)); list.reload(); }
  return (
    <>
      <PageHeader title="Usuários e permissões" description="Equipe interna FlyBaterias. Permissões ficam no banco — nunca em dados editáveis pelo usuário." />
      <Card className="mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <Field className="flex-1" label="E-mail da conta"><Input value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Papel"><Select value={role} onChange={(e) => setRole(e.target.value)}>{["SUPER_ADMIN", "ADMIN_OPERACIONAL", "ATENDENTE_FLY", "FINANCEIRO_FLY"].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
        <Button onClick={add}><Plus className="size-4" /> Conceder acesso</Button>
      </Card>
      <Card><Table><thead><tr><th>Pessoa</th><th>Papel</th><th>Desde</th><th>Ativo</th></tr></thead>
        <tbody>{list.data?.map((u) => <tr key={u.user_id}><td>{u.profiles?.full_name}<div className="text-xs text-muted">{u.profiles?.email}</div></td><td><Badge tone="brand">{ROLE_LABEL[u.role]}</Badge></td><td>{dateTime(u.created_at)}</td><td><Switch checked={u.active} onCheckedChange={() => toggle(u)} label="Ativo" /></td></tr>)}</tbody></Table></Card>
    </>
  );
}

const SCOPES = ["catalog:read", "availability:check", "leads:write", "quotes:write", "orders:write", "orders:read", "payments:write", "system:tick"];
function Integrations() {
  const toast = useToast();
  const list = useData(async () => must(await supabase().from("api_clients").select("*").order("created_at", { ascending: false })) as any[], []);
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState(""); const [scopes, setScopes] = React.useState<string[]>(["catalog:read", "availability:check", "leads:write", "quotes:write"]); const [rate, setRate] = React.useState("60");
  const [key, setKey] = React.useState<string | null>(null);
  async function create() {
    const { data, error } = await supabase().rpc("create_api_client", { p_name: name, p_scopes: scopes, p_rate: Number(rate) });
    if (error) return toast.error("Erro", errorMessage(error));
    setKey((data as any).api_key); list.reload();
  }
  async function revoke(id: string) { const { error } = await supabase().rpc("revoke_api_client", { p_id: id }); if (error) return toast.error("Erro", errorMessage(error)); list.reload(); }
  return (
    <>
      <PageHeader title="Integrações e API" description="Chaves para o site comercial, n8n, gateway de pagamento e agendador. A chave aparece uma única vez." actions={<Button onClick={() => { setOpen(true); setKey(null); setName(""); }}><KeyRound className="size-4" /> Nova chave</Button>} />
      <Alert tone="info" className="mb-4">Documentação da API: <a className="font-semibold underline" href="/api/v1/openapi.json" target="_blank">/api/v1/openapi.json</a>. WhatsApp, Google Ads (conversões offline) e gateway de pagamento estão preparados como contratos; ativação depende das credenciais oficiais.</Alert>
      <Card><Table><thead><tr><th>Nome</th><th>Prefixo</th><th>Escopos</th><th>Limite/min</th><th>Último uso</th><th></th></tr></thead>
        <tbody>{list.data?.map((c) => <tr key={c.id}><td className="font-semibold">{c.name}</td><td className="tabular">{c.key_prefix}…</td><td><div className="flex flex-wrap gap-1">{c.scopes.map((s: string) => <Badge key={s}>{s}</Badge>)}</div></td><td>{c.rate_limit_per_minute}</td><td>{dateTime(c.last_used_at)}</td>
          <td>{c.active ? <Button size="sm" variant="ghost" className="text-danger" onClick={() => revoke(c.id)}><Trash2 className="size-4" /> Revogar</Button> : <Badge tone="danger">Revogada</Badge>}</td></tr>)}</tbody></Table></Card>
      <Modal open={open} onOpenChange={setOpen} title="Nova chave de API" footer={!key && <Button onClick={create} disabled={!name || !scopes.length}>Gerar chave</Button>}>
        {key ? <div className="space-y-3"><Alert tone="warning" title="Copie agora">Esta chave não será exibida novamente. Guarde em local seguro (variável de ambiente do sistema integrado).</Alert>
          <div className="flex gap-2"><Input readOnly value={key} className="tabular" /><Button variant="secondary" onClick={() => { navigator.clipboard.writeText(key); toast.success("Copiada"); }}><Copy className="size-4" /></Button></div></div> : (
          <div className="space-y-4"><Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Site flybaterias.conectfly.com.br" /></Field>
            <Field label="Limite de requisições por minuto"><Input value={rate} onChange={(e) => setRate(e.target.value.replace(/\D/g, ""))} /></Field>
            <div><p className="mb-2 text-sm font-medium">Escopos (princípio do menor privilégio)</p><div className="grid grid-cols-2 gap-2">{SCOPES.map((s) => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} />{s}</label>)}</div></div></div>
        )}
      </Modal>
    </>
  );
}

function Audit() {
  const [entity, setEntity] = React.useState("");
  const list = useData(async () => {
    let q = supabase().from("audit_logs").select("*").order("created_at", { ascending: false }).limit(300);
    if (entity) q = q.eq("entity", entity);
    return must(await q) as any[];
  }, [entity]);
  return (
    <>
      <PageHeader title="Logs de auditoria" description="Registro imutável de operações sensíveis (aprovações, distribuição, financeiro, dados bancários, API)." actions={<Select value={entity} onChange={(e) => setEntity(e.target.value)} className="w-48"><option value="">Todas as entidades</option>{["orders", "order_offers", "stores", "payouts", "payments", "financial_transactions", "store_bank_accounts", "api_clients", "customers"].map((x) => <option key={x}>{x}</option>)}</Select>} />
      <Card><Table><thead><tr><th>Quando</th><th>Ação</th><th>Entidade</th><th>Dados</th></tr></thead>
        <tbody>{list.data?.map((l) => <tr key={l.id}><td className="whitespace-nowrap">{dateTime(l.created_at)}</td><td><Badge>{l.action}</Badge></td><td className="text-xs">{l.entity}<div className="text-muted">{l.entity_id?.slice(0, 8)}</div></td><td className="max-w-md truncate text-xs text-muted">{JSON.stringify(l.data)}</td></tr>)}</tbody></Table></Card>
    </>
  );
}

function Simulator() {
  const toast = useToast();
  const s = useData(async () => must(await supabase().from("platform_settings").select("enable_simulator").single()) as any, []);
  const batteries = useData(async () => must(await supabase().from("batteries").select("id, model, sku, brands(name)").eq("active", true).order("sku")) as any[], []);
  const [f, setF] = React.useState({ battery_id: "", neighborhood: "Pituba", city: "Salvador", sale: "360,00", count: "1" });
  const [log, setLog] = React.useState<string[]>([]);
  async function run() {
    const n = Math.min(20, Math.max(1, Number(f.count) || 1));
    for (let i = 0; i < n; i++) {
      const { data, error } = await supabase().rpc("simulate_order", { p: { battery_id: f.battery_id, neighborhood: f.neighborhood, city: f.city, sale_price_cents: parseMoney(f.sale), customer_name: `Cliente ${i + 1}`, customer_phone: "71900000000", vehicle_make: "Simulação", vehicle_model: "Teste" } });
      if (error) { toast.error("Erro", errorMessage(error)); break; }
      const d = data as any;
      setLog((l) => [`#${d.number}: ${d.distribution.result}${d.distribution.cooldown_bypass ? " (exceção de intervalo)" : ""}`, ...l]);
    }
  }
  async function tick() { const { data, error } = await supabase().rpc("tick"); if (error) return toast.error("Erro", errorMessage(error)); setLog((l) => [`Processador: ${JSON.stringify(data)}`, ...l]); }
  if (env.appEnv === "production") return <><PageHeader title="Simulador" /><Alert tone="warning">O simulador é desativado em produção.</Alert></>;
  return (
    <>
      <PageHeader title="Simulador de distribuição" description="Gera pedidos fictícios (marcados como SIMULAÇÃO) para testar menor preço, intervalo, recusas, expiração e margem." />
      {!s.data?.enable_simulator && <Alert tone="warning" className="mb-4">Ative “enable_simulator” em platform_settings (somente fora de produção).</Alert>}
      <Card className="grid gap-4 p-5 sm:grid-cols-5">
        <Field className="sm:col-span-2" label="Bateria"><Select value={f.battery_id} onChange={(e) => setF({ ...f, battery_id: e.target.value })}><option value="">—</option>{batteries.data?.map((b) => <option key={b.id} value={b.id}>{b.brands?.name} {b.model} ({b.sku})</option>)}</Select></Field>
        <Field label="Bairro"><Input value={f.neighborhood} onChange={(e) => setF({ ...f, neighborhood: e.target.value })} /></Field>
        <Field label="Preço de venda"><Input value={f.sale} onChange={(e) => setF({ ...f, sale: e.target.value })} /></Field>
        <Field label="Quantidade de pedidos"><Input value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} /></Field>
        <div className="flex gap-2 sm:col-span-5"><Button onClick={run} disabled={!f.battery_id}><FlaskConical className="size-4" /> Gerar pedidos simulados</Button><Button variant="secondary" onClick={tick}>Rodar processador (expirar ofertas)</Button></div>
      </Card>
      <Card className="mt-4 p-5"><p className="mb-2 text-sm font-bold">Resultado</p><ul className="space-y-1 font-mono text-xs">{log.map((l, i) => <li key={i}>{l}</li>)}</ul></Card>
    </>
  );
}
