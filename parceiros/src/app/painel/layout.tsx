"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard, ClipboardList, History, PackageSearch, PackagePlus, Tags, Boxes, Power, MapPinned, Bike, Users, Activity,
  Wallet, ArrowDownUp, ReceiptText, FileBarChart, Building2, Clock, Landmark, BellRing, ShieldCheck, LifeBuoy, Trophy, Volume2,
} from "lucide-react";
import { AppShell, type NavGroup } from "@/components/shell/app-shell";
import { StoreProvider, useAccess, useStore, can } from "@/hooks/use-access";
import { StoreStatusProvider, OnlineToggle, CooldownCountdown, useStorePanel } from "@/components/painel/store-status";
import { OfferWatcher } from "@/components/painel/offer-watcher";
import { Alert, buttonClass, Skeleton } from "@/components/ui";
import { STORE_STATUS } from "@/lib/labels";
import { supabase } from "@/lib/supabase/client";
import { useRealtime } from "@/hooks/use-realtime";

function nav(role: string | undefined, badges: { orders: number; unread: number }): NavGroup[] {
  const manager = can.manageStore(role);
  const owner = can.owner(role);
  const groups: NavGroup[] = [
    { title: "Operação", items: [
      { href: "/painel", label: "Visão geral", icon: LayoutDashboard, exact: true },
      { href: "/painel/pedidos", label: "Pedidos em tempo real", icon: ClipboardList, badge: badges.orders },
      ...(role !== "ENTREGADOR" ? [{ href: "/painel/ranking", label: "Ranking de competitividade", icon: Trophy }] : []),
      { href: "/painel/historico", label: "Histórico de pedidos", icon: History },
      { href: "/painel/desempenho", label: "Desempenho da loja", icon: Activity },
      { href: "/painel/notificacoes", label: "Notificações", icon: BellRing, badge: badges.unread },
    ] },
    { title: "Produtos e preços", items: [
      { href: "/painel/catalogo", label: "Meu catálogo", icon: PackageSearch, exact: true },
      ...(manager ? [
        { href: "/painel/catalogo/precos", label: "Gestão de preços", icon: Tags },
        { href: "/painel/catalogo/estoque", label: "Controle de estoque", icon: Boxes },
        { href: "/painel/catalogo/adicionar", label: "Adicionar baterias", icon: PackagePlus },
      ] : []),
    ] },
  ];
  if (manager) groups.push({ title: "Financeiro", items: [
    { href: "/painel/financeiro", label: "Visão financeira", icon: Wallet, exact: true },
    { href: "/painel/financeiro/repasses", label: "Meus repasses", icon: ArrowDownUp },
    { href: "/painel/financeiro/extrato", label: "Extrato financeiro", icon: ReceiptText },
    { href: "/painel/financeiro/relatorios", label: "Relatórios", icon: FileBarChart },
  ] });
  groups.push({ title: "Configurações", items: [
    { href: "/painel/disponibilidade", label: "Disponibilidade", icon: Power },
    ...(manager ? [
      { href: "/painel/areas", label: "Áreas de atendimento", icon: MapPinned },
      { href: "/painel/entregadores", label: "Instaladores e entregadores", icon: Bike },
      { href: "/painel/equipe", label: "Equipe e permissões", icon: Users },
      { href: "/painel/configuracoes/empresa", label: "Minha empresa", icon: Building2 },
      { href: "/painel/configuracoes/horarios", label: "Horários de atendimento", icon: Clock },
    ] : []),
    ...(owner ? [{ href: "/painel/configuracoes/banco", label: "Dados bancários", icon: Landmark }] : []),
    { href: "/painel/configuracoes/notificacoes", label: "Alertas e som", icon: Volume2 },
    { href: "/painel/configuracoes/seguranca", label: "Segurança", icon: ShieldCheck },
  ] });
  groups.push({ title: "Suporte", items: [{ href: "/painel/ajuda", label: "Central de ajuda", icon: LifeBuoy }] });
  return groups;
}

/** Contadores do menu: pedidos em andamento (servidor) e notificações não lidas (tempo real) */
function useBadges() {
  const { panel } = useStorePanel();
  const { user } = useAccess();
  const [unread, setUnread] = React.useState(0);
  const load = React.useCallback(async () => {
    if (!user) return;
    const { count } = await supabase().from("notifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("read_at", null);
    setUnread(count ?? 0);
  }, [user]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { load(); const h = () => load(); window.addEventListener("flyb:notifications-changed", h); return () => window.removeEventListener("flyb:notifications-changed", h); }, [load]);
  useRealtime("nav-badges", [{ table: "notifications", filter: user ? `user_id=eq.${user.id}` : undefined }], load, !!user);
  return { orders: panel?.active_orders ?? 0, unread };
}

function StatusBanner() {
  const { panel } = useStorePanel();
  const { store } = useStore();
  if (!panel || panel.status === "approved") return null;
  const st = STORE_STATUS[panel.status];
  return (
    <Alert tone={st?.tone ?? "warning"} className="mb-6" title={`Situação da loja: ${st?.label ?? panel.status}`}>
      {panel.status === "pending_approval" && "Sua loja está em análise. Você já pode montar o catálogo, mas só receberá pedidos após a aprovação."}
      {panel.status === "changes_requested" && <>A FlyBaterias pediu correções: {panel.status_reason}. {store?.role === "LOJISTA_OWNER" && <Link href="/cadastro/loja" className="font-semibold underline">Corrigir cadastro</Link>}</>}
      {panel.status === "onboarding" && <>Termine o cadastro para enviar sua loja para análise. <Link href="/cadastro/loja" className="font-semibold underline">Continuar cadastro</Link></>}
      {["suspended", "blocked", "rejected"].includes(panel.status) && (panel.status_reason ?? "Fale com a FlyBaterias.")}
    </Alert>
  );
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const { store } = useStore();
  const badges = useBadges();
  return (
    <>
      <AppShell groups={nav(store?.role, badges)} title={store?.name ?? "Minha loja"} headerSlot={<div className="flex items-center gap-2"><span className="hidden md:block"><CooldownCountdown compact /></span><OnlineToggle /></div>}>
        <StatusBanner />
        {children}
      </AppShell>
      <OfferWatcher />
    </>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <StoreStatusProvider><ShellInner>{children}</ShellInner></StoreStatusProvider>;
}

export default function PainelLayout({ children }: { children: React.ReactNode }) {
  const { access, loading, user } = useAccess();
  const router = useRouter();
  const stores = access?.stores.filter((s) => s.role !== "ENTREGADOR") ?? [];
  React.useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/entrar?next=/painel");
    else if (!stores.length && access?.staff_role) router.replace("/admin");
    else if (!stores.length && access?.driver) router.replace("/entregador");
  }, [loading, user, stores.length, access, router]);
  if (loading || !user) return <div className="grid min-h-dvh place-items-center"><Skeleton className="h-10 w-48" /></div>;
  if (!stores.length) return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="card max-w-md p-6 text-center">
        <p className="font-semibold">Você ainda não possui uma loja cadastrada.</p>
        <Link href="/cadastro/loja" className={buttonClass("primary", "lg", "mt-4 w-full")}>Cadastrar minha loja</Link>
      </div>
    </div>
  );
  return <StoreProvider><Shell>{children}</Shell></StoreProvider>;
}
