"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronsLeft, ChevronsRight, LogOut, Menu, X, CheckCheck } from "lucide-react";
import { LogoMark, Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Sheet, Tip } from "@/components/ui";
import { useAccess } from "@/hooks/use-access";
import { useRealtime } from "@/hooks/use-realtime";
import { supabase } from "@/lib/supabase/client";
import { dateTime, firstName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ROLE_LABEL } from "@/lib/labels";

export interface NavItem { href: string; label: string; icon: React.ElementType; exact?: boolean; badge?: number }
export interface NavGroup { title: string; items: NavItem[] }

function NavList({ groups, collapsed, onNavigate }: { groups: NavGroup[]; collapsed: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const isActive = (it: NavItem) => {
    const base = it.href.split("?")[0];
    return it.exact ? path === base : path === base || path.startsWith(base + "/");
  };
  return (
    <nav className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Menu principal">
      {groups.map((g) => (
        <div key={g.title}>
          {!collapsed && <p className="eyebrow mb-2 px-3 text-[0.62rem] text-muted/80">{g.title}</p>}
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = isActive(it);
              const link = (
                <Link href={it.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
                  className={cn("group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
                    active ? "bg-primary text-primary-fg shadow-sm" : "text-muted hover:bg-surface-2 hover:text-fg", collapsed && "justify-center px-0")}>
                  <it.icon className="size-[18px] shrink-0" aria-hidden />
                  {!collapsed && <span className="truncate">{it.label}</span>}
                  {!!it.badge && <span className={cn("ml-auto rounded-full bg-danger px-1.5 text-[11px] font-bold text-white", collapsed && "absolute -right-0.5 -top-0.5")}>{it.badge}</span>}
                </Link>
              );
              return <li key={it.href}>{collapsed ? <Tip content={it.label}>{link}</Tip> : link}</li>;
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Notifications() {
  const { user } = useAccess();
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState<any[]>([]);
  const load = React.useCallback(async () => {
    if (!user) return;
    const { data } = await supabase().from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(40);
    setItems(data ?? []);
  }, [user]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  React.useEffect(() => { load(); }, [load]);
  useRealtime("notif", [{ table: "notifications", filter: user ? `user_id=eq.${user.id}` : undefined }], load, !!user);
  const unread = items.filter((n) => !n.read_at).length;
  async function markAll() {
    if (!user) return;
    await supabase().from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
    load();
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className="relative grid size-10 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-fg" aria-label={`Notificações${unread ? ` (${unread} não lidas)` : ""}`}>
        <Bell className="size-5" />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Notificações" width="max-w-md">
        <div className="flex items-center justify-between border-b border-line px-5 py-2.5 text-sm">
          <span className="text-muted">{unread} não lida(s)</span>
          <button onClick={markAll} className="flex items-center gap-1.5 font-semibold text-primary disabled:opacity-50" disabled={!unread}><CheckCheck className="size-4" /> Marcar todas como lidas</button>
        </div>
        <ul className="divide-y divide-line">
          {!items.length && <li className="p-8 text-center text-sm text-muted">Nenhuma notificação por enquanto.</li>}
          {items.map((n) => (
            <li key={n.id} className={cn("px-5 py-3.5", !n.read_at && "bg-info-soft/50")}>
              <div className="flex items-start gap-3">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-line" : "bg-primary")} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-sm text-muted">{n.body}</p>}
                  <p className="mt-1 text-xs text-muted">{dateTime(n.created_at)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

export function AppShell({ groups, children, headerSlot, title }: { groups: NavGroup[]; children: React.ReactNode; headerSlot?: React.ReactNode; title: string }) {
  const { profile, access, signOut } = useAccess();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobile, setMobile] = React.useState(false);
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setCollapsed(localStorage.getItem("flyb.sidebar") === "1"); } catch { /* ignore */ }
  }, []);
  const toggle = () => { setCollapsed((c) => { try { localStorage.setItem("flyb.sidebar", c ? "0" : "1"); } catch { /* ignore */ } return !c; }); };
  const role = access?.staff_role ?? access?.stores[0]?.role;

  const sidebar = (isMobile: boolean) => (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-16 items-center border-b border-line px-4", collapsed && !isMobile ? "justify-center" : "justify-between")}>
        {collapsed && !isMobile ? <LogoMark /> : <Link href="/" className="flex items-center gap-2"><Logo className="h-9" /></Link>}
        {isMobile && <button onClick={() => setMobile(false)} className="rounded-lg p-2 text-muted" aria-label="Fechar menu"><X className="size-5" /></button>}
      </div>
      <NavList groups={groups} collapsed={collapsed && !isMobile} onNavigate={() => setMobile(false)} />
      <div className="border-t border-line p-3">
        {!(collapsed && !isMobile) && (
          <div className="mb-2 rounded-xl bg-surface-2 px-3 py-2.5">
            <p className="truncate text-sm font-semibold">{profile?.full_name || profile?.email}</p>
            <p className="truncate text-xs text-muted">{role ? ROLE_LABEL[role] : ""}</p>
          </div>
        )}
        <div className={cn("flex gap-1", collapsed && !isMobile ? "flex-col items-center" : "")}>
          <button onClick={signOut} className="flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm text-muted transition hover:bg-danger-soft hover:text-danger" aria-label="Sair"><LogOut className="size-4" />{!(collapsed && !isMobile) && "Sair"}</button>
          {!isMobile && <button onClick={toggle} className="grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2" aria-label={collapsed ? "Expandir menu" : "Recolher menu"}>{collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}</button>}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh">
      <aside className={cn("fixed inset-y-0 left-0 z-30 hidden border-r border-line bg-surface transition-[width] duration-300 lg:block", collapsed ? "w-[76px]" : "w-64")}>{sidebar(false)}</aside>
      {mobile && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-abyss/50 backdrop-blur-sm" onClick={() => setMobile(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-in bg-surface shadow-pop">{sidebar(true)}</aside>
        </div>
      )}
      <div className={cn("transition-[padding] duration-300", collapsed ? "lg:pl-[76px]" : "lg:pl-64")}>
        <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/85 px-3 backdrop-blur-md sm:px-6">
          <button onClick={() => setMobile(true)} className="grid size-10 place-items-center rounded-xl text-muted hover:bg-surface-2 lg:hidden" aria-label="Abrir menu"><Menu className="size-5" /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="hidden truncate text-xs text-muted sm:block">Olá, {firstName(profile?.full_name) || "parceiro"} 👋</p>
          </div>
          {headerSlot}
          <ThemeToggle />
          <Notifications />
        </header>
        <main className="mx-auto w-full max-w-[1500px] px-3 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
