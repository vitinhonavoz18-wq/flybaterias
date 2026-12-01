"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard, Radio, Headset, KanbanSquare, Cpu, AlertOctagon, Map, Store, Hourglass, BadgeCheck, Ban, Activity,
  Battery, Tag, Layers, Car, Percent, Wallet, HandCoins, ArrowUpDown, Scale, Receipt, TrendingUp, FileBarChart,
  Users, Megaphone, Target, Coins, Settings, Timer, UserCog, Plug, ScrollText, FlaskConical, Trophy,
} from "lucide-react";
import { AppShell, type NavGroup } from "@/components/shell/app-shell";
import { useAccess, can } from "@/hooks/use-access";
import { Skeleton, Badge } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/labels";
import { env } from "@/lib/env";

function nav(role: string | null): NavGroup[] {
  const ops = can.ops(role), sales = can.sales(role), fin = can.finance(role), sup = can.superAdmin(role);
  const g: NavGroup[] = [{ title: "Operação", items: [
    { href: "/admin", label: "Dashboard global", icon: LayoutDashboard, exact: true },
    ...(sales ? [{ href: "/admin/pedidos", label: "Pedidos em tempo real", icon: Radio }, { href: "/admin/comercial", label: "Central comercial", icon: Headset }, { href: "/admin/crm", label: "CRM", icon: KanbanSquare }] : []),
    ...(ops ? [{ href: "/admin/distribuicao", label: "Motor de distribuição", icon: Cpu }] : []),
    ...(sales ? [{ href: "/admin/ocorrencias", label: "Ocorrências", icon: AlertOctagon }] : []),
    ...(ops ? [{ href: "/admin/cobertura", label: "Mapa de cobertura", icon: Map }] : []),
  ] }];
  if (ops) g.push({ title: "Parceiros", items: [
    { href: "/admin/lojas", label: "Lojas cadastradas", icon: Store, exact: true },
    { href: "/admin/lojas/aguardando", label: "Aguardando aprovação", icon: Hourglass },
    { href: "/admin/lojas/ativas", label: "Lojas ativas", icon: BadgeCheck },
    { href: "/admin/lojas/suspensas", label: "Lojas suspensas", icon: Ban },
    { href: "/admin/desempenho", label: "Desempenho dos parceiros", icon: Activity },
    { href: "/admin/ranking", label: "Ranking de competitividade", icon: Trophy },
  ] });
  if (ops) g.push({ title: "Catálogo", items: [
    { href: "/admin/catalogo/produtos", label: "Produtos", icon: Battery },
    { href: "/admin/catalogo/marcas", label: "Marcas", icon: Tag },
    { href: "/admin/catalogo/categorias", label: "Categorias", icon: Layers },
    { href: "/admin/catalogo/aplicacoes", label: "Aplicações veiculares", icon: Car },
    { href: "/admin/margens", label: "Gestão de preços e margens", icon: Percent },
  ] });
  if (fin) g.push({ title: "Financeiro", items: [
    { href: "/admin/financeiro/dashboard", label: "Dashboard financeiro", icon: Wallet },
    { href: "/admin/financeiro/recebimentos", label: "Recebimentos", icon: HandCoins },
    { href: "/admin/financeiro/repasses", label: "Repasses", icon: ArrowUpDown },
    { href: "/admin/financeiro/conciliacao", label: "Conciliação", icon: Scale },
    { href: "/admin/financeiro/despesas", label: "Despesas", icon: Receipt },
    { href: "/admin/financeiro/rentabilidade", label: "Rentabilidade", icon: TrendingUp },
    { href: "/admin/financeiro/relatorios", label: "Relatórios", icon: FileBarChart },
  ] });
  if (sales || fin) g.push({ title: "Marketing", items: [
    { href: "/admin/marketing/leads", label: "Leads", icon: Users },
    { href: "/admin/marketing/conversoes", label: "Conversões", icon: Target },
    { href: "/admin/marketing/campanhas", label: "Campanhas e CAC", icon: Megaphone },
    { href: "/admin/marketing/origem", label: "Origem das vendas", icon: Coins },
  ] });
  if (ops) g.push({ title: "Configurações", items: [
    { href: "/admin/configuracoes/regras", label: "Regras de distribuição", icon: Settings },
    { href: "/admin/configuracoes/tempos", label: "Intervalo e aceitação", icon: Timer },
    ...(sup ? [{ href: "/admin/configuracoes/usuarios", label: "Usuários e permissões", icon: UserCog }, { href: "/admin/configuracoes/integracoes", label: "Integrações e API", icon: Plug }] : []),
    { href: "/admin/configuracoes/auditoria", label: "Logs de auditoria", icon: ScrollText },
    { href: "/admin/configuracoes/simulador", label: "Simulador", icon: FlaskConical },
  ] });
  return g;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { access, loading, user } = useAccess();
  const router = useRouter();
  React.useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/entrar?next=/admin");
    else if (!access?.staff_role) router.replace("/painel");
  }, [loading, user, access, router]);
  if (loading || !access?.staff_role) return <div className="grid min-h-dvh place-items-center"><Skeleton className="h-10 w-48" /></div>;
  return (
    <AppShell groups={nav(access.staff_role)} title="FlyBaterias — Administração" headerSlot={<span className="hidden items-center gap-2 sm:flex">{env.appEnv !== "production" && <Badge tone="warning">{env.appEnv}</Badge>}<Badge tone="brand">{ROLE_LABEL[access.staff_role]}</Badge></span>}>
      {children}
    </AppShell>
  );
}
