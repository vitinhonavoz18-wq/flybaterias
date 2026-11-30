"use client";
import * as React from "react";
import { Battery, Car, LogOut, MapPin, Navigation, Phone, RefreshCcw, Camera, Wallet } from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert, Badge, Button, Card, EmptyState, Skeleton, Tabs } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { useAccess } from "@/hooks/use-access";
import { useData, must } from "@/hooks/use-data";
import { useRealtime } from "@/hooks/use-realtime";
import { supabase } from "@/lib/supabase/client";
import { dateTime, firstName, maskPhone, money } from "@/lib/format";
import { ORDER_STATUS, SERVICE_MODE, TECHNOLOGY, type OrderStatus } from "@/lib/labels";
import { StepButton, mapsLink, wazeLink } from "@/components/painel/order-detail";
import { errorMessage } from "@/lib/utils";

/** Área do entregador: mobile-first, somente pedidos atribuídos a ele e sem valores administrativos. */
export default function DriverArea() {
  const { profile, access, loading, signOut } = useAccess();
  const toast = useToast();
  const [tab, setTab] = React.useState<"ativos" | "historico">("ativos");
  const q = useData(async () => must(await supabase().rpc("driver_deliveries", { p_history: tab === "historico" })) as any[], [tab], { refreshMs: 30000 });
  useRealtime("driver", [{ table: "orders", filter: access?.driver ? `driver_id=eq.${access.driver.driver_id}` : undefined }], q.reload, !!access?.driver);

  async function photo(o: any, file: File) {
    if (!access?.driver) return;
    const sb = supabase();
    const path = `${access.driver.store_id}/${o.order_id}/${Date.now()}.${file.type.split("/")[1] ?? "jpg"}`;
    const up = await sb.storage.from("order-photos").upload(path, file, { contentType: file.type });
    if (up.error) return toast.error("Falha no envio da foto", errorMessage(up.error));
    const { error } = await sb.from("order_photos").insert({ order_id: o.order_id, store_id: access.driver.store_id, storage_path: path, kind: "instalacao" });
    if (error) return toast.error("Falha ao registrar a foto", errorMessage(error));
    toast.success("Foto registrada");
  }

  if (!loading && !access?.driver) return (
    <div className="grid min-h-dvh place-items-center p-6"><Alert tone="warning" title="Acesso de entregador não encontrado">Peça ao responsável da loja um convite de entregador.</Alert></div>
  );
  return (
    <div className="min-h-dvh pb-10">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface/90 px-3 backdrop-blur">
        <Logo className="h-8" />
        <span className="ml-1 truncate text-sm font-semibold">Olá, {firstName(profile?.full_name)}</span>
        <div className="ml-auto flex items-center"><ThemeToggle /><button onClick={signOut} className="grid size-10 place-items-center text-muted" aria-label="Sair"><LogOut className="size-5" /></button></div>
      </header>
      <main className="mx-auto max-w-lg space-y-4 px-3 pt-4">
        <div className="flex items-center gap-2">
          <Tabs value={tab} onChange={setTab} items={[{ id: "ativos", label: "Minhas entregas" }, { id: "historico", label: "Histórico" }]} className="flex-1" />
          <Button variant="secondary" size="icon" onClick={q.reload} aria-label="Atualizar"><RefreshCcw className="size-4" /></Button>
        </div>
        {q.loading && !q.data && <><Skeleton className="h-56" /><Skeleton className="h-56" /></>}
        {q.data && !q.data.length && <Card><EmptyState title={tab === "ativos" ? "Nenhuma entrega atribuída" : "Sem entregas recentes"} description="Quando a loja atribuir um pedido a você, ele aparece aqui." /></Card>}
        {q.data?.map((o) => {
          const a = o.address;
          return (
            <Card key={o.order_id} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <span className="text-lg font-bold">#{o.number}</span>
                <Badge tone={ORDER_STATUS[o.status as OrderStatus]?.tone}>{ORDER_STATUS[o.status as OrderStatus]?.label}</Badge>
              </div>
              <div className="space-y-3 p-4 text-sm">
                <div className="flex gap-3"><MapPin className="mt-0.5 size-5 shrink-0 text-primary" /><div><p className="font-semibold">{o.customer_name}</p><p>{[a.street, a.number].filter(Boolean).join(", ")}{a.complement ? ` — ${a.complement}` : ""}</p><p className="text-muted">{[a.neighborhood, a.city].filter(Boolean).join(" · ")}</p>{a.reference && <p className="text-muted">Ref.: {a.reference}</p>}</div></div>
                <div className="flex gap-3"><Car className="size-5 shrink-0 text-primary" /><p>{[o.vehicle.make, o.vehicle.model, o.vehicle.year].filter(Boolean).join(" ")}{o.vehicle.engine ? ` · ${o.vehicle.engine}` : ""}{o.vehicle.start_stop ? " · Start-Stop" : ""}</p></div>
                <div className="flex gap-3"><Battery className="size-5 shrink-0 text-primary" /><p>{o.product.brand} {o.product.model} x{o.quantity}<span className="block text-xs text-muted">{o.product.sku} · {o.product.ampere_hours}Ah · {TECHNOLOGY[o.product.technology]} · polo {o.product.polarity ?? "—"}</span></p></div>
                <p className="text-xs text-muted">{SERVICE_MODE[o.service_mode]}{o.eta_at ? ` · previsão ${dateTime(o.eta_at)}` : ""}</p>
                {o.amount_to_collect_cents != null && <Alert tone="warning"><span className="flex items-center gap-2"><Wallet className="size-4" /> Cobrar do cliente: <strong>{money(o.amount_to_collect_cents)}</strong></span></Alert>}
                {(o.notes || o.technical_notes) && <p className="rounded-lg bg-surface-2 p-2.5 text-xs">{[o.notes, o.technical_notes].filter(Boolean).join(" · ")}</p>}
              </div>
              {tab === "ativos" && (
                <div className="space-y-2 border-t border-line p-3">
                  <div className="grid grid-cols-3 gap-2">
                    <a href={mapsLink({ ...a, address_number: a.number })} target="_blank" rel="noopener" className="flex flex-col items-center gap-1 rounded-xl bg-surface-2 py-2.5 text-xs font-semibold"><Navigation className="size-5 text-primary" />Maps</a>
                    <a href={wazeLink({ ...a, address_number: a.number })} target="_blank" rel="noopener" className="flex flex-col items-center gap-1 rounded-xl bg-surface-2 py-2.5 text-xs font-semibold"><Navigation className="size-5 text-sky" />Waze</a>
                    <a href={`tel:${o.customer_phone}`} className="flex flex-col items-center gap-1 rounded-xl bg-surface-2 py-2.5 text-xs font-semibold"><Phone className="size-5 text-success" />{maskPhone(o.customer_phone).slice(-9)}</a>
                  </div>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line py-2.5 text-sm font-medium"><Camera className="size-4" /> Registrar foto
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) photo(o, f); e.target.value = ""; }} />
                  </label>
                  <StepButton order={{ id: o.order_id, number: o.number, status: o.status, service_mode: o.service_mode }} onDone={q.reload} full driverMode />
                </div>
              )}
            </Card>
          );
        })}
      </main>
    </div>
  );
}
