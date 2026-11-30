"use client";
import * as React from "react";
import { MapPin } from "lucide-react";
import { Badge, Card, CardHeader, Input, PageHeader, Table } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { useData, must } from "@/hooks/use-data";
import { maskCep, money } from "@/lib/format";

/** Cobertura por bairro/cidade/CEP/raio. Visualização em mapa interativo fica preparada para uma próxima etapa. */
export default function Coverage() {
  const [q, setQ] = React.useState("");
  const areas = useData(async () => must(await supabase().from("store_service_areas").select("*, stores(trade_name, status, is_online, lat, lng)").eq("active", true)) as any[], []);
  const grouped = React.useMemo(() => {
    const m = new Map<string, any[]>();
    for (const a of areas.data ?? []) {
      const key = a.kind === "neighborhood" ? `${a.neighborhood} — ${a.city}` : a.kind === "city" ? `${a.city} (cidade inteira)` : a.kind === "cep_range" ? `CEP ${maskCep(a.cep_start)}–${maskCep(a.cep_end)}` : a.kind === "radius" ? `Raio ${a.radius_km} km de ${a.stores?.trade_name}` : "Polígono";
      if (q && !key.toLowerCase().includes(q.toLowerCase())) continue;
      m.set(key, [...(m.get(key) ?? []), a]);
    }
    return [...m.entries()].sort((a, b) => a[1].length - b[1].length);
  }, [areas.data, q]);
  return (
    <>
      <PageHeader title="Mapa de cobertura" description="Quantas lojas aprovadas cobrem cada região. Regiões com 1 loja ou menos são pontos de atenção para expansão." />
      <Card>
        <CardHeader title={`${grouped.length} regiões cobertas`} action={<Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar bairro/cidade" className="w-56" />} />
        <Table><thead><tr><th>Região</th><th>Lojas</th><th>Aprovadas e online agora</th><th>Taxa de deslocamento</th></tr></thead>
          <tbody>{grouped.map(([k, list]) => {
            const ok = list.filter((a) => a.stores?.status === "approved");
            const online = ok.filter((a) => a.stores?.is_online);
            return <tr key={k}><td className="font-medium"><MapPin className="mr-1.5 inline size-4 text-primary" />{k}</td><td>{list.map((a) => a.stores?.trade_name).join(", ")}</td>
              <td><Badge tone={online.length ? "success" : ok.length ? "warning" : "danger"}>{online.length}/{ok.length}</Badge></td>
              <td className="tabular">{[...new Set(list.map((a) => money(a.travel_fee_cents)))].join(" / ")}</td></tr>;
          })}</tbody></Table>
      </Card>
    </>
  );
}
