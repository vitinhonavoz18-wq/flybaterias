"use client";
import * as React from "react";
import Link from "next/link";
import { BellRing, CheckCheck, ClipboardList, Package, Trophy, TriangleAlert, Wallet, Megaphone } from "lucide-react";
import { Button, Card, EmptyState, PageHeader, Skeleton, Tabs } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useAccess } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { elapsed } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Agrupa os tipos de aviso gerados pelo banco em categorias fáceis de filtrar */
const CATEGORY: Record<string, { label: string; icon: React.ElementType; kinds: RegExp }> = {
  pedidos: { label: "Pedidos", icon: ClipboardList, kinds: /pedido|oferta|offer|order/ },
  estoque: { label: "Estoque", icon: Package, kinds: /estoque|catalogo/ },
  ranking: { label: "Ranking e conquistas", icon: Trophy, kinds: /ranking|conquista|desempenho/ },
  financeiro: { label: "Financeiro", icon: Wallet, kinds: /repasse|financ|pagamento/ },
  avisos: { label: "Avisos", icon: Megaphone, kinds: /.*/ },
};
const categoryOf = (kind: string) => (Object.entries(CATEGORY).find(([, c]) => c.kinds.test(kind))?.[0] ?? "avisos") as keyof typeof CATEGORY;

export default function NotificationsPage() {
  const { user } = useAccess();
  const [tab, setTab] = React.useState<"todas" | keyof typeof CATEGORY>("todas");
  const list = useData(async () => must(await supabase().from("notifications").select("id, kind, title, body, data, read_at, created_at")
    .eq("user_id", user!.id).order("created_at", { ascending: false }).limit(150)) as any[], [user?.id]);
  useRealtime("notifications-page", [{ table: "notifications", filter: `user_id=eq.${user?.id}` }], list.reload, !!user);

  async function markAll() {
    await supabase().from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user!.id).is("read_at", null);
    window.dispatchEvent(new Event("flyb:notifications-changed"));
    list.reload();
  }
  const items = (list.data ?? []).filter((n) => tab === "todas" || categoryOf(n.kind) === tab);
  const unread = (list.data ?? []).filter((n) => !n.read_at).length;

  return (
    <>
      <PageHeader title="Notificações" description="Pedidos, estoque, ranking, financeiro e avisos da FlyBaterias em um só lugar."
        actions={<Button variant="secondary" onClick={markAll} disabled={!unread}><CheckCheck className="size-4" /> Marcar todas como lidas</Button>} />
      <Tabs className="mb-4 w-full sm:w-fit" value={tab} onChange={setTab} items={[
        { id: "todas", label: "Todas", count: unread || undefined },
        ...Object.entries(CATEGORY).map(([id, c]) => ({ id: id as keyof typeof CATEGORY, label: c.label })),
      ]} />
      <Card>
        {list.loading && !list.data ? <div className="space-y-3 p-5">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
          : !items.length ? <EmptyState icon={BellRing} title="Nenhuma notificação" description="Quando algo importante acontecer, aparece aqui." />
          : (
            <ul className="divide-y divide-line">
              {items.map((n) => {
                const Icon = CATEGORY[categoryOf(n.kind)].icon;
                const link = n.data?.link ?? (n.data?.order_id ? "/painel/pedidos" : null);
                const body = (
                  <div className={cn("flex gap-3 px-5 py-4 transition hover:bg-surface-2", !n.read_at && "bg-info-soft/40")}>
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", /atras|zerado|cancel/.test(n.kind) ? "bg-danger-soft text-danger" : "bg-info-soft text-primary")}>
                      {/atras|zerado/.test(n.kind) ? <TriangleAlert className="size-4" /> : <Icon className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-sm font-semibold">{n.title}{!n.read_at && <span className="size-2 rounded-full bg-primary" aria-label="não lida" />}</p>
                      {n.body && <p className="mt-0.5 text-sm text-muted">{n.body}</p>}
                      <p className="mt-1 text-xs text-muted">há {elapsed(n.created_at)}</p>
                    </div>
                  </div>
                );
                return <li key={n.id}>{link ? <Link href={link}>{body}</Link> : body}</li>;
              })}
            </ul>
          )}
      </Card>
    </>
  );
}
