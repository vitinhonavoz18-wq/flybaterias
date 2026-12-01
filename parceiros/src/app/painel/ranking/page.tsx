"use client";
import * as React from "react";
import { ArrowDown, ArrowUp, Award, Crown, Medal, Minus, PackageX, Pencil, Search, ShieldCheck, Sparkles, Target, TrendingUp, Trophy, Zap } from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Skeleton, Stat, Tabs } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase/client";
import { useStore, can } from "@/hooks/use-access";
import { useData } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { centsToInput, money, parseMoney, percent } from "@/lib/format";
import { TECHNOLOGY } from "@/lib/labels";
import { cn, errorMessage } from "@/lib/utils";

type Tier = "lider" | "competitivo" | "acima" | "unico";
interface Rank { eligible: boolean; rank?: number; total?: number; tier?: Tier; effective_cents?: number; band?: { min_cents: number; max_cents: number } | null }
interface Item {
  store_product_id: string; label: string; brand: string; sku: string; ampere_hours: number; technology: string; polarity: string | null;
  payout_cents: number; available: number; active: boolean; ranking: Rank; previous_rank: number | null;
  podium: { position: number; self: boolean; label: string; relation: "voce" | "mais_competitivo" | "acima" }[] | null;
}
interface Data { items: Item[]; summary: any; achievements: { key: string; label: string; earned: boolean; criteria: string }[]; note: string }

const TIER: Record<Tier, { label: string; tone: "success" | "info" | "warning" | "neutral"; message: string }> = {
  lider: { label: "1º lugar", tone: "success", message: "Seu estabelecimento ocupa a primeira posição entre os parceiros elegíveis." },
  competitivo: { label: "Competitivo", tone: "info", message: "Você está entre os parceiros mais competitivos." },
  acima: { label: "Acima da faixa", tone: "warning", message: "Seu preço está acima da faixa mais competitiva para este produto. Revise sua precificação para melhorar suas oportunidades." },
  unico: { label: "Sem concorrência", tone: "neutral", message: "Nenhum outro parceiro apto oferece este produto na sua região no momento." },
};
const ACH_ICON: Record<string, React.ElementType> = { lider: Crown, top3: Medal, rapido: Zap, conclusao: ShieldCheck, destaque: Sparkles };

export default function RankingPage() {
  const { store } = useStore();
  const id = store!.store_id;
  const manager = can.manageStore(store?.role);
  const [filter, setFilter] = React.useState<"todos" | Tier>("todos");
  const [q, setQ] = React.useState("");
  const [editing, setEditing] = React.useState<Item | null>(null);
  const data = useData(async () => {
    const { data, error } = await supabase().rpc("store_competitiveness", { p_store: id });
    if (error) throw error;
    return data as Data;
  }, [id]);
  // Mudanças no próprio catálogo atualizam na hora; posições de terceiros são reavaliadas a cada minuto
  useRealtime("ranking", [{ table: "store_products", filter: `store_id=eq.${id}` }], data.reload);
  React.useEffect(() => { const t = setInterval(() => document.visibilityState === "visible" && data.reload(), 60_000); return () => clearInterval(t); }, [data]);

  const s = data.data?.summary;
  const items = (data.data?.items ?? []).filter((i) => (filter === "todos" || i.ranking.tier === filter) && (!q || `${i.label} ${i.sku} ${i.ampere_hours}ah`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHeader title="Ranking de competitividade" description="Sua posição entre parceiros aptos a atender o mesmo produto na sua região. Concorrentes são sempre anônimos." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-7">
        <Stat loading={!s} label="Posição média" value={s?.avg_position ? `${String(s.avg_position).replace(".", ",")}º` : "—"} icon={Trophy} tone="brand" />
        <Stat loading={!s} label="Produtos competitivos" value={s ? `${s.competitive}/${s.products}` : "—"} icon={Target} tone="info" />
        <Stat loading={!s} label="Em 1º lugar" value={s?.first_place} icon={Crown} tone="success" />
        <Stat loading={!s} label="Acima da faixa" value={s?.above} icon={TrendingUp} tone="warning" />
        <Stat loading={!s} label="Evolução (vs. última foto)" value={s ? <span className="flex items-center gap-2"><span className="text-success">▲{s.improved}</span><span className="text-danger">▼{s.worsened}</span></span> : "—"} icon={TrendingUp} />
        <Stat loading={!s} label="Oportunidades (30 dias)" value={s?.offers_30d} icon={Zap} />
        <Stat loading={!s} label="Taxa de aceitação" value={percent(s?.acceptance_rate)} icon={ShieldCheck} tone="success" />
      </div>

      {!!data.data?.achievements?.length && (
        <Card className="mt-4 p-4">
          <p className="mb-3 text-sm font-bold">Conquistas</p>
          <div className="flex flex-wrap gap-2">
            {data.data.achievements.map((a) => {
              const Icon = ACH_ICON[a.key] ?? Award;
              return (
                <span key={a.key} title={a.criteria} className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold transition",
                  a.earned ? "animate-in border-volt/60 bg-volt/15 text-fg shadow-[0_0_0_3px_rgb(255_208_0/0.12)]" : "border-line text-muted opacity-70")}>
                  <Icon className={cn("size-4", a.earned ? "text-volt-ink dark:text-volt" : "")} />{a.label}{!a.earned && <span className="text-xs font-normal">· {a.criteria}</span>}
                </span>
              );
            })}
          </div>
        </Card>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={filter} onChange={setFilter} items={[
          { id: "todos", label: "Todos" }, { id: "lider", label: "1º lugar" }, { id: "competitivo", label: "Competitivos" }, { id: "acima", label: "Acima da faixa" }, { id: "unico", label: "Sem concorrência" },
        ]} />
        <div className="relative sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto ou SKU" className="pl-9" /></div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {data.loading && !data.data && [1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-64" />)}
        {data.data && !items.length && <Card className="lg:col-span-2"><EmptyState icon={Trophy} title="Nenhum produto neste filtro" description="Adicione baterias ao catálogo para entrar no ranking." /></Card>}
        {items.map((i) => <ProductRank key={i.store_product_id} item={i} canEdit={manager} onEdit={() => setEditing(i)} />)}
      </div>
      <p className="mt-6 text-xs text-muted">{data.data?.note} Comparamos somente ofertas equivalentes: mesma bateria (marca, modelo, amperagem, tecnologia, polaridade e garantia), mesmas condições de instalação e recolhimento da usada, mesma região e com estoque. O valor considerado é o final aplicável (repasse + deslocamento).</p>
      {editing && <PriceEditor item={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); data.reload(); }} />}
    </>
  );
}

function Movement({ now, prev }: { now?: number; prev: number | null }) {
  if (!now || prev == null || prev === now) return <span className="flex items-center gap-0.5 text-xs text-muted"><Minus className="size-3" />estável</span>;
  return now < prev
    ? <span className="flex items-center gap-0.5 text-xs font-semibold text-success"><ArrowUp className="size-3" />subiu {prev - now}</span>
    : <span className="flex items-center gap-0.5 text-xs font-semibold text-danger"><ArrowDown className="size-3" />caiu {now - prev}</span>;
}

function ProductRank({ item, canEdit, onEdit }: { item: Item; canEdit: boolean; onEdit: () => void }) {
  const r = item.ranking;
  const t = r.tier ? TIER[r.tier] : null;
  return (
    <Card className="overflow-hidden" data-testid="rank-card">
      <div className="flex items-start justify-between gap-3 border-b border-line p-4">
        <div className="min-w-0">
          <p className="truncate font-bold">{item.label}</p>
          <p className="text-xs text-muted">{item.sku} · {item.ampere_hours}Ah · {TECHNOLOGY[item.technology] ?? item.technology}{item.polarity ? ` · polo ${item.polarity}` : ""}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {r.eligible && t ? <Badge tone={t.tone}>{t.label}</Badge> : <Badge>{item.available <= 0 ? "Sem estoque" : "Fora do ranking"}</Badge>}
          {r.eligible && <Movement now={r.rank} prev={item.previous_rank} />}
        </div>
      </div>
      <div className="grid gap-4 p-4 sm:grid-cols-[1fr_auto]">
        <div>
          {r.eligible && item.podium ? (
            <ol className="space-y-1.5" aria-label="Classificação anônima">
              {item.podium.map((p) => (
                <li key={p.position} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-all duration-500",
                  p.self ? "bg-primary text-primary-fg shadow-pop ring-2 ring-volt" : "bg-surface-2")}>
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-extrabold",
                    p.position === 1 ? "bg-volt text-volt-ink" : p.position === 2 ? "bg-[#c9d3e3] text-[#1d2a44]" : p.position === 3 ? "bg-[#e3b48a] text-[#3a2310]" : "bg-line text-muted",
                    p.self && p.position > 3 && "bg-white/20 text-white")}>{p.position}º</span>
                  <span className="font-semibold">{p.label}</span>
                  <span className={cn("ml-auto text-xs", p.self ? "text-primary-fg/80" : "text-muted")}>
                    {p.relation === "voce" ? "Seu preço" : p.relation === "mais_competitivo" ? "Preço mais competitivo" : "Preço acima do seu"}
                  </span>
                </li>
              ))}
              {(r.total ?? 0) > item.podium.length && <li className="px-3 text-xs text-muted">+ {(r.total ?? 0) - item.podium.length} parceiro(s)</li>}
            </ol>
          ) : <EmptyState icon={PackageX} title="Fora do ranking" description={item.available <= 0 ? "Sem estoque disponível: atualize o estoque para voltar a concorrer." : "Produto inativo ou loja indisponível."} />}
          {t && <p className={cn("mt-3 text-sm", r.tier === "acima" ? "text-warning" : r.tier === "lider" ? "text-success" : "text-muted")}>{t.message}</p>}
        </div>
        <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3 text-sm sm:w-48">
          <div><p className="text-xs text-muted">Seu repasse</p><p className="tabular text-lg font-bold">{money(item.payout_cents)}</p></div>
          {r.effective_cents != null && <div><p className="text-xs text-muted">Valor final considerado</p><p className="tabular font-semibold">{money(r.effective_cents)}</p></div>}
          <div><p className="text-xs text-muted">Faixa mais competitiva</p><p className="tabular font-semibold">{r.band ? `${money(r.band.min_cents)} – ${money(r.band.max_cents)}` : <span className="text-xs font-normal text-muted">Exibida com 5+ parceiros (privacidade)</span>}</p></div>
          <div><p className="text-xs text-muted">Estoque</p><p className={cn("font-semibold", item.available <= 0 && "text-danger")}>{item.available} un.</p></div>
          {canEdit && <Button size="sm" variant="secondary" onClick={onEdit}><Pencil className="size-3.5" /> Editar preço</Button>}
        </div>
      </div>
    </Card>
  );
}

function PriceEditor({ item, onClose, onSaved }: { item: Item; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [value, setValue] = React.useState(centsToInput(item.payout_cents));
  const [sim, setSim] = React.useState<(Rank & { remaining_today?: number }) | null>(null);
  const [busy, setBusy] = React.useState<"sim" | "save" | null>(null);
  const cents = parseMoney(value);
  async function simulate() {
    if (!cents) return;
    setBusy("sim");
    const { data, error } = await supabase().rpc("simulate_price", { p_store_product: item.store_product_id, p_payout_cents: cents });
    setBusy(null);
    if (error) return toast.error("Não foi possível simular", errorMessage(error));
    setSim(data as any);
  }
  async function save() {
    if (!cents || cents < 100) return toast.error("Informe um valor válido");
    setBusy("save");
    const { error } = await supabase().from("store_products").update({ payout_cents: cents }).eq("id", item.store_product_id);
    setBusy(null);
    if (error) return toast.error("Não foi possível salvar", errorMessage(error));
    toast.success("Preço atualizado", "O ranking foi recalculado. Pedidos já aceitos não mudam.");
    onSaved();
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Preço: ${item.label}`} description="Você define quanto quer receber. A decisão é sempre sua."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="secondary" onClick={simulate} loading={busy === "sim"} disabled={!cents}>Simular posição</Button><Button onClick={save} loading={busy === "save"} disabled={!cents || cents === item.payout_cents}>Confirmar novo preço</Button></>}>
      <div className="space-y-4">
        <Field label="Valor de repasse por unidade" hint={`Atual: ${money(item.payout_cents)} · posição ${item.ranking.rank ?? "—"}º de ${item.ranking.total ?? "—"}`}>
          <Input value={value} onChange={(e) => { setValue(e.target.value); setSim(null); }} inputMode="decimal" autoFocus />
        </Field>
        {sim && sim.eligible && (
          <Alert tone={sim.tier === "acima" ? "warning" : "success"} title={`Com ${money(cents)}: ${sim.rank}º de ${sim.total}`}>
            {TIER[sim.tier as Tier]?.message} <span className="text-xs">(simulação aproximada a R$ 5; restam {sim.remaining_today} hoje)</span>
          </Alert>
        )}
        <p className="text-xs text-muted">A simulação não altera nada. Alterações valem só para oportunidades futuras; pedidos aceitos e valores já confirmados com clientes não mudam.</p>
      </div>
    </Modal>
  );
}
