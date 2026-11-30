"use client";
/**
 * Formulários da loja reutilizados no cadastro (onboarding) e nas configurações do painel.
 * Toda gravação passa pelo banco, que valida permissões (RLS) e regras.
 */
import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LocateFixed, MapPin, Plus, Trash2, Upload, FileText, CheckCircle2 } from "lucide-react";
import { Alert, Badge, Button, Field, Input, Select, Switch } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { bankSchema, companySchema } from "@/lib/validation";
import { centsToInput, maskCep, maskCnpj, maskCpf, maskPhone, money, onlyDigits, parseMoney } from "@/lib/format";
import { WEEKDAYS } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";
import { useData, must } from "@/hooks/use-data";

export type StoreRow = Record<string, any> & { id: string; status: string };

/* ---------------------------------------------------------------- Empresa */
export function CompanyForm({ store, onSaved, submitLabel = "Salvar" }: { store?: StoreRow | null; onSaved: (id: string) => void; submitLabel?: string }) {
  const toast = useToast();
  const form = useForm({
    resolver: zodResolver(companySchema),
    defaultValues: {
      trade_name: store?.trade_name ?? "", legal_name: store?.legal_name ?? "", cnpj: maskCnpj(store?.cnpj ?? ""), state_registration: store?.state_registration ?? "",
      phone: maskPhone(store?.phone ?? store?.whatsapp ?? ""), cep: maskCep(store?.cep ?? ""), street: store?.street ?? "", number: store?.number ?? "",
      complement: store?.complement ?? "", neighborhood: store?.neighborhood ?? "", city: store?.city ?? "Salvador", state: store?.state ?? "BA",
      lat: store?.lat ?? null, lng: store?.lng ?? null,
    },
  });
  const { register, handleSubmit, setValue, watch, formState: { errors, isSubmitting } } = form;
  const [cepLoading, setCepLoading] = React.useState(false);
  const [logo, setLogo] = React.useState<File | null>(null);
  const lat = watch("lat"); const lng = watch("lng");

  async function lookupCep(v: string) {
    const d = onlyDigits(v);
    if (d.length !== 8) return;
    setCepLoading(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
      const j = await r.json();
      if (!j.erro) {
        setValue("street", j.logradouro || form.getValues("street"));
        setValue("neighborhood", j.bairro || form.getValues("neighborhood"));
        setValue("city", j.localidade || form.getValues("city"));
        setValue("state", j.uf || form.getValues("state"));
      }
    } catch { /* consulta opcional */ } finally { setCepLoading(false); }
  }
  function locate() {
    if (!navigator.geolocation) return toast.error("Seu navegador não permite obter a localização.");
    navigator.geolocation.getCurrentPosition(
      (p) => { setValue("lat", Number(p.coords.latitude.toFixed(6))); setValue("lng", Number(p.coords.longitude.toFixed(6))); toast.success("Localização registrada", "Use este recurso estando na loja."); },
      () => toast.error("Não foi possível obter a localização", "Autorize o acesso à localização no navegador."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const onSubmit = handleSubmit(async (v) => {
    const sb = supabase();
    const payload = { ...v, cnpj: onlyDigits(v.cnpj), cep: onlyDigits(v.cep), phone: v.phone, whatsapp: v.phone, state: v.state.toUpperCase() };
    try {
      let id = store?.id;
      if (!id) {
        id = must(await sb.rpc("create_store", { p: payload })) as string;
      } else {
        must(await sb.from("stores").update({
          trade_name: payload.trade_name, legal_name: payload.legal_name, cnpj: payload.cnpj, state_registration: payload.state_registration || null,
          phone: payload.phone, whatsapp: payload.whatsapp, cep: payload.cep, street: payload.street, number: payload.number,
          complement: payload.complement || null, neighborhood: payload.neighborhood, city: payload.city, state: payload.state, lat: payload.lat ?? null, lng: payload.lng ?? null,
        }).eq("id", id));
      }
      if (logo && id) {
        const ext = logo.name.split(".").pop()?.toLowerCase() || "png";
        const path = `${id}/logo-${Date.now()}.${ext}`;
        const up = await sb.storage.from("store-logos").upload(path, logo, { upsert: true, contentType: logo.type });
        if (!up.error) await sb.from("stores").update({ logo_path: path }).eq("id", id);
      }
      toast.success("Dados da empresa salvos");
      onSaved(id!);
    } catch (e) {
      const msg = errorMessage(e);
      toast.error("Não foi possível salvar", /stores_cnpj_key|já existe/.test(msg) ? "Este CNPJ já está cadastrado na plataforma." : msg);
    }
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-6">
      <Field className="sm:col-span-3" label="Nome fantasia" error={errors.trade_name?.message}><Input {...register("trade_name")} placeholder="Ex.: Baterias Bahia" /></Field>
      <Field className="sm:col-span-3" label="Razão social" error={errors.legal_name?.message}><Input {...register("legal_name")} /></Field>
      <Field className="sm:col-span-2" label="CNPJ" error={errors.cnpj?.message}><Input {...register("cnpj", { onChange: (e) => setValue("cnpj", maskCnpj(e.target.value)) })} inputMode="numeric" placeholder="00.000.000/0000-00" /></Field>
      <Field className="sm:col-span-2" label="Inscrição estadual" hint="Quando aplicável"><Input {...register("state_registration")} /></Field>
      <Field className="sm:col-span-2" label="Telefone / WhatsApp comercial" error={errors.phone?.message}><Input {...register("phone", { onChange: (e) => setValue("phone", maskPhone(e.target.value)) })} inputMode="tel" placeholder="(71) 99999-9999" /></Field>
      <Field className="sm:col-span-2" label="CEP" error={errors.cep?.message} hint={cepLoading ? "Buscando endereço…" : "Preenche o endereço automaticamente"}>
        <Input {...register("cep", { onChange: (e) => { const m = maskCep(e.target.value); setValue("cep", m); lookupCep(m); } })} inputMode="numeric" placeholder="00000-000" />
      </Field>
      <Field className="sm:col-span-3" label="Rua" error={errors.street?.message}><Input {...register("street")} /></Field>
      <Field className="sm:col-span-1" label="Número" error={errors.number?.message}><Input {...register("number")} /></Field>
      <Field className="sm:col-span-2" label="Complemento"><Input {...register("complement")} /></Field>
      <Field className="sm:col-span-2" label="Bairro" error={errors.neighborhood?.message}><Input {...register("neighborhood")} /></Field>
      <Field className="sm:col-span-1" label="Cidade" error={errors.city?.message}><Input {...register("city")} /></Field>
      <Field className="sm:col-span-1" label="UF" error={errors.state?.message}><Input {...register("state")} maxLength={2} className="uppercase" /></Field>
      <div className="sm:col-span-3">
        <p className="mb-1.5 text-sm font-medium">Localização geográfica</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={locate}><LocateFixed className="size-4" /> Usar minha localização</Button>
          {lat != null && lng != null ? <Badge tone="success" dot>{Number(lat).toFixed(4)}, {Number(lng).toFixed(4)}</Badge> : <span className="text-xs text-muted">Necessária para atendimento por raio (km)</span>}
        </div>
      </div>
      <Field className="sm:col-span-3" label="Logomarca (opcional)" hint="PNG, JPG ou WebP até 2 MB">
        <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          if (f && f.size > 2 * 1024 * 1024) { toast.error("Arquivo muito grande", "Máximo de 2 MB."); e.target.value = ""; return; }
          setLogo(f);
        }} className="h-auto py-2" />
      </Field>
      <div className="flex justify-end sm:col-span-6"><Button type="submit" size="lg" loading={isSubmitting}>{submitLabel}</Button></div>
    </form>
  );
}

/* ---------------------------------------------------------------- Operação + horários */
export function OperationForm({ store, onSaved, submitLabel = "Salvar" }: { store: StoreRow; onSaved?: () => void; submitLabel?: string }) {
  const toast = useToast();
  const [v, setV] = React.useState({
    open_24h: !!store.open_24h, has_own_delivery: store.has_own_delivery ?? true, does_installation: store.does_installation ?? true,
    collects_used_battery: store.collects_used_battery ?? true, drivers_count: store.drivers_count ?? 1,
    max_concurrent_orders: store.max_concurrent_orders ?? 3, avg_service_minutes: store.avg_service_minutes ?? 60,
  });
  const hours = useData(async () => must(await supabase().from("store_operating_hours").select("*").eq("store_id", store.id).order("weekday")) as any[], [store.id]);
  const [rows, setRows] = React.useState<{ weekday: number; enabled: boolean; opens_at: string; closes_at: string }[]>([]);
  React.useEffect(() => {
    if (!hours.data) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRows(WEEKDAYS.map((_, i) => {
      const h = hours.data!.find((x) => x.weekday === i);
      return { weekday: i, enabled: !!h || (hours.data!.length === 0 && i >= 1 && i <= 6), opens_at: h?.opens_at?.slice(0, 5) ?? "08:00", closes_at: h?.closes_at?.slice(0, 5) ?? (i === 6 ? "13:00" : "18:00") };
    }));
  }, [hours.data]);
  const [saving, setSaving] = React.useState(false);

  async function save() {
    const bad = rows.find((r) => r.enabled && r.closes_at <= r.opens_at);
    if (!v.open_24h && bad) return toast.error("Horário inválido", `${WEEKDAYS[bad.weekday]}: o fechamento precisa ser depois da abertura.`);
    if (!v.open_24h && !rows.some((r) => r.enabled)) return toast.error("Informe ao menos um dia de funcionamento.");
    setSaving(true);
    try {
      const sb = supabase();
      must(await sb.from("stores").update(v).eq("id", store.id));
      must(await sb.from("store_operating_hours").delete().eq("store_id", store.id));
      const ins = rows.filter((r) => r.enabled).map((r) => ({ store_id: store.id, weekday: r.weekday, opens_at: r.opens_at, closes_at: r.closes_at }));
      if (ins.length) must(await sb.from("store_operating_hours").insert(ins));
      toast.success("Operação atualizada");
      onSaved?.();
    } catch (e) { toast.error("Não foi possível salvar", errorMessage(e)); } finally { setSaving(false); }
  }

  const toggle = (k: keyof typeof v, label: string, hint?: string) => (
    <label className="flex items-center justify-between gap-4 rounded-xl border border-line p-3.5">
      <span><span className="block text-sm font-medium">{label}</span>{hint && <span className="text-xs text-muted">{hint}</span>}</span>
      <Switch checked={Boolean(v[k])} onCheckedChange={(c) => setV({ ...v, [k]: c })} label={label} />
    </label>
  );
  const num = (k: "drivers_count" | "max_concurrent_orders" | "avg_service_minutes", label: string, hint: string, min = 0, max = 500) => (
    <Field label={label} hint={hint}><Input type="number" min={min} max={max} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} /></Field>
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2">
        {toggle("has_own_delivery", "Entrega própria", "A loja leva a bateria até o cliente")}
        {toggle("does_installation", "Instala baterias", "Instalação no local do cliente")}
        {toggle("collects_used_battery", "Recolhe a bateria usada", "Logística reversa (descarte correto)")}
        {toggle("open_24h", "Atendimento 24 horas", "Recebe pedidos a qualquer hora")}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {num("drivers_count", "Entregadores", "Quantidade disponível")}
        {num("max_concurrent_orders", "Pedidos simultâneos", "Capacidade máxima ao mesmo tempo", 1)}
        {num("avg_service_minutes", "Tempo médio (min)", "Do aceite à instalação", 5, 1440)}
      </div>
      {!v.open_24h && (
        <div>
          <p className="mb-2 text-sm font-semibold">Horário de funcionamento <span className="font-normal text-muted">(horário de Salvador)</span></p>
          <div className="divide-y divide-line rounded-xl border border-line">
            {rows.map((r, i) => (
              <div key={r.weekday} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
                <Switch checked={r.enabled} onCheckedChange={(c) => setRows(rows.map((x, j) => (j === i ? { ...x, enabled: c } : x)))} label={WEEKDAYS[r.weekday]} />
                <span className="w-20 text-sm font-medium">{WEEKDAYS[r.weekday]}</span>
                {r.enabled ? (
                  <div className="flex items-center gap-2 text-sm">
                    <Input type="time" value={r.opens_at} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, opens_at: e.target.value } : x)))} className="w-28" aria-label="Abre" />
                    <span className="text-muted">às</span>
                    <Input type="time" value={r.closes_at} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, closes_at: e.target.value } : x)))} className="w-28" aria-label="Fecha" />
                  </div>
                ) : <span className="text-sm text-muted">Fechado</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="flex justify-end"><Button size="lg" onClick={save} loading={saving}>{submitLabel}</Button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- Áreas de atendimento */
const AREA_KINDS: Record<string, string> = { city: "Cidade inteira", neighborhood: "Bairro", cep_range: "Faixa de CEP", radius: "Raio em km" };
export function AreasEditor({ store, onChange }: { store: StoreRow; onChange?: (count: number) => void }) {
  const toast = useToast();
  const areas = useData(async () => must(await supabase().from("store_service_areas").select("*").eq("store_id", store.id).order("created_at")) as any[], [store.id]);
  const [f, setF] = React.useState({ kind: "neighborhood", city: store.city ?? "Salvador", neighborhoods: "", cep_start: "", cep_end: "", radius_km: "5", fee: "" });
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (areas.data) onChange?.(areas.data.length); }, [areas.data, onChange]);

  async function add() {
    const fee = f.fee ? parseMoney(f.fee) : 0;
    if (fee == null || fee < 0) return toast.error("Taxa de deslocamento inválida");
    const base = { store_id: store.id, kind: f.kind, travel_fee_cents: fee, state: store.state ?? "BA" };
    let rows: any[] = [];
    if (f.kind === "city") rows = [{ ...base, city: f.city.trim() }];
    if (f.kind === "neighborhood") rows = f.neighborhoods.split(/[,;\n]/).map((n) => n.trim()).filter(Boolean).map((n) => ({ ...base, city: f.city.trim(), neighborhood: n }));
    if (f.kind === "cep_range") rows = [{ ...base, cep_start: onlyDigits(f.cep_start), cep_end: onlyDigits(f.cep_end) }];
    if (f.kind === "radius") {
      if (store.lat == null) return toast.error("Localização da loja não informada", "Registre a localização em Minha empresa para usar raio.");
      rows = [{ ...base, radius_km: Number(f.radius_km.replace(",", ".")) }];
    }
    if (!rows.length) return toast.error("Preencha os dados da área");
    setBusy(true);
    const { error } = await supabase().from("store_service_areas").insert(rows);
    setBusy(false);
    if (error) return toast.error("Área inválida", errorMessage(error));
    toast.success(rows.length > 1 ? `${rows.length} bairros adicionados` : "Área adicionada");
    setF({ ...f, neighborhoods: "", cep_start: "", cep_end: "" });
    areas.reload();
  }
  async function remove(id: string) {
    const { error } = await supabase().from("store_service_areas").delete().eq("id", id);
    if (error) return toast.error("Erro ao remover", errorMessage(error));
    areas.reload();
  }
  async function toggle(a: any) {
    await supabase().from("store_service_areas").update({ active: !a.active }).eq("id", a.id);
    areas.reload();
  }
  const describe = (a: any) => a.kind === "city" ? a.city : a.kind === "neighborhood" ? `${a.neighborhood} — ${a.city}` : a.kind === "cep_range" ? `${maskCep(a.cep_start)} até ${maskCep(a.cep_end)}` : a.kind === "radius" ? `${String(a.radius_km).replace(".", ",")} km da loja` : "Área no mapa";

  return (
    <div className="space-y-5">
      <div className="grid gap-3 rounded-xl border border-line bg-surface-2/50 p-4 sm:grid-cols-6">
        <Field className="sm:col-span-2" label="Tipo de cobertura">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            {Object.entries(AREA_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        {(f.kind === "city" || f.kind === "neighborhood") && <Field className="sm:col-span-2" label="Cidade"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>}
        {f.kind === "neighborhood" && <Field className="sm:col-span-6" label="Bairros" hint="Separe por vírgula. Ex.: Pituba, Itaigara, Caminho das Árvores"><Input value={f.neighborhoods} onChange={(e) => setF({ ...f, neighborhoods: e.target.value })} /></Field>}
        {f.kind === "cep_range" && <>
          <Field className="sm:col-span-2" label="CEP inicial"><Input value={f.cep_start} onChange={(e) => setF({ ...f, cep_start: maskCep(e.target.value) })} inputMode="numeric" /></Field>
          <Field className="sm:col-span-2" label="CEP final"><Input value={f.cep_end} onChange={(e) => setF({ ...f, cep_end: maskCep(e.target.value) })} inputMode="numeric" /></Field>
        </>}
        {f.kind === "radius" && <Field className="sm:col-span-2" label="Raio (km)"><Input value={f.radius_km} onChange={(e) => setF({ ...f, radius_km: e.target.value })} inputMode="decimal" /></Field>}
        <Field className="sm:col-span-2" label="Taxa de deslocamento" hint="Somada ao seu repasse. Deixe em branco se incluída."><Input value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} placeholder="R$ 0,00" inputMode="decimal" /></Field>
        <div className="flex items-end sm:col-span-6 sm:justify-end"><Button onClick={add} loading={busy}><Plus className="size-4" /> Adicionar área</Button></div>
      </div>
      <p className="text-xs text-muted">A taxa de deslocamento entra no custo do pedido ANTES da confirmação da venda — o cliente nunca é cobrado depois. Áreas desenhadas no mapa (polígonos) já são aceitas pelo sistema e poderão ser configuradas pela equipe FlyBaterias.</p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {areas.loading && <li className="p-4"><div className="skeleton h-5 w-1/2" /></li>}
        {!areas.loading && !areas.data?.length && <li className="p-6 text-center text-sm text-muted">Nenhuma área cadastrada ainda. Sua loja só recebe pedidos das áreas que você cobrir.</li>}
        {areas.data?.map((a) => (
          <li key={a.id} className="flex items-center gap-3 px-4 py-3">
            <MapPin className="size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{describe(a)}</p>
              <p className="text-xs text-muted">{AREA_KINDS[a.kind] ?? a.kind} · {a.travel_fee_cents ? `Deslocamento ${money(a.travel_fee_cents)}` : "Sem taxa"}</p>
            </div>
            <Switch checked={a.active} onCheckedChange={() => toggle(a)} label="Área ativa" />
            <Button variant="ghost" size="icon" onClick={() => remove(a.id)} aria-label="Remover área"><Trash2 className="size-4 text-danger" /></Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- Dados bancários */
export function BankForm({ storeId, onSaved, submitLabel = "Salvar dados bancários" }: { storeId: string; onSaved?: () => void; submitLabel?: string }) {
  const toast = useToast();
  const existing = useData(async () => must(await supabase().from("store_bank_accounts").select("*").eq("store_id", storeId).maybeSingle()) as any, [storeId]);
  const form = useForm({ resolver: zodResolver(bankSchema), defaultValues: { holder_name: "", holder_document: "", bank_name: "", agency: "", account: "", account_type: "corrente" as const, pix_key: "", pix_key_type: "cnpj" as const } });
  const { register, handleSubmit, reset, setValue, formState: { errors, isSubmitting } } = form;
  React.useEffect(() => {
    const d = existing.data;
    if (d) reset({ ...d, holder_document: d.holder_document.length === 14 ? maskCnpj(d.holder_document) : maskCpf(d.holder_document), pix_key: d.pix_key ?? "", pix_key_type: d.pix_key_type ?? "cnpj" });
  }, [existing.data, reset]);
  const onSubmit = handleSubmit(async (v) => {
    const { error } = await supabase().from("store_bank_accounts").upsert({ ...v, store_id: storeId, holder_document: onlyDigits(v.holder_document), pix_key: v.pix_key || null });
    if (error) return toast.error("Não foi possível salvar", errorMessage(error));
    toast.success("Dados bancários salvos com segurança");
    onSaved?.();
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-6">
      <Alert tone="info" className="sm:col-span-6">Seus dados bancários ficam protegidos: apenas o proprietário da loja e o financeiro da FlyBaterias têm acesso. Toda alteração é registrada.</Alert>
      <Field className="sm:col-span-4" label="Titular da conta" error={errors.holder_name?.message}><Input {...register("holder_name")} /></Field>
      <Field className="sm:col-span-2" label="CPF ou CNPJ do titular" error={errors.holder_document?.message}>
        <Input {...register("holder_document", { onChange: (e) => { const d = onlyDigits(e.target.value); setValue("holder_document", d.length > 11 ? maskCnpj(d) : maskCpf(d)); } })} inputMode="numeric" />
      </Field>
      <Field className="sm:col-span-2" label="Banco" error={errors.bank_name?.message}><Input {...register("bank_name")} placeholder="Ex.: 260 - Nu Pagamentos" /></Field>
      <Field className="sm:col-span-1" label="Agência" error={errors.agency?.message}><Input {...register("agency")} inputMode="numeric" /></Field>
      <Field className="sm:col-span-2" label="Conta (com dígito)" error={errors.account?.message}><Input {...register("account")} /></Field>
      <Field className="sm:col-span-1" label="Tipo"><Select {...register("account_type")}><option value="corrente">Corrente</option><option value="poupanca">Poupança</option><option value="pagamento">Pagamento</option></Select></Field>
      <Field className="sm:col-span-2" label="Tipo da chave Pix"><Select {...register("pix_key_type")}><option value="cnpj">CNPJ</option><option value="cpf">CPF</option><option value="email">E-mail</option><option value="telefone">Telefone</option><option value="aleatoria">Aleatória</option></Select></Field>
      <Field className="sm:col-span-4" label="Chave Pix"><Input {...register("pix_key")} /></Field>
      <div className="flex justify-end sm:col-span-6"><Button type="submit" size="lg" loading={isSubmitting}>{submitLabel}</Button></div>
    </form>
  );
}

/* ---------------------------------------------------------------- Documentos */
const DOC_KINDS: Record<string, string> = { cnpj: "Cartão CNPJ", contrato_social: "Contrato social / MEI", documento_responsavel: "Documento do responsável (RG/CNH)", comprovante_endereco: "Comprovante de endereço", alvara: "Alvará de funcionamento", outro: "Outro documento" };
export function DocumentsForm({ storeId }: { storeId: string }) {
  const toast = useToast();
  const docs = useData(async () => must(await supabase().from("store_documents").select("*").eq("store_id", storeId).order("created_at")) as any[], [storeId]);
  const [kind, setKind] = React.useState("cnpj");
  const [busy, setBusy] = React.useState(false);
  async function upload(file: File) {
    const okType = ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type);
    if (!okType) return toast.error("Formato não aceito", "Envie PDF, JPG, PNG ou WebP.");
    if (file.size > 10 * 1024 * 1024) return toast.error("Arquivo muito grande", "Máximo de 10 MB.");
    setBusy(true);
    const sb = supabase();
    const safe = file.name.normalize("NFD").replace(/[^\w.-]/g, "_").slice(-80);
    const path = `${storeId}/${kind}-${Date.now()}-${safe}`;
    const up = await sb.storage.from("store-documents").upload(path, file, { contentType: file.type });
    if (up.error) { setBusy(false); return toast.error("Falha no envio", errorMessage(up.error)); }
    const { error } = await sb.from("store_documents").insert({ store_id: storeId, kind, storage_path: path, file_name: file.name, uploaded_by: (await sb.auth.getUser()).data.user?.id });
    setBusy(false);
    if (error) return toast.error("Falha ao registrar", errorMessage(error));
    toast.success("Documento enviado");
    docs.reload();
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-dashed border-line p-4 sm:flex-row sm:items-end">
        <Field className="flex-1" label="Tipo de documento"><Select value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(DOC_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <label className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-fg ${busy ? "opacity-60" : ""}`}>
          <Upload className="size-4" /> {busy ? "Enviando…" : "Escolher arquivo"}
          <input type="file" className="sr-only" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        </label>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {!docs.data?.length && <li className="p-5 text-center text-sm text-muted">Recomendado: cartão CNPJ, documento do responsável e comprovante de endereço.</li>}
        {docs.data?.map((d) => (
          <li key={d.id} className="flex items-center gap-3 px-4 py-3">
            <FileText className="size-4 text-primary" />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{DOC_KINDS[d.kind] ?? d.kind}</p><p className="truncate text-xs text-muted">{d.file_name}</p></div>
            <Badge tone={d.status === "approved" ? "success" : d.status === "rejected" ? "danger" : "warning"}>{d.status === "approved" ? <><CheckCircle2 className="size-3" /> Aprovado</> : d.status === "rejected" ? "Recusado" : "Em análise"}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { centsToInput };
