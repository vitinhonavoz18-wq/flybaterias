"use client";

import { useEffect, useRef, useState } from "react";
import { CarFront, ChevronUp, X } from "lucide-react";
import VehicleForm from "./VehicleForm";
import { track } from "@/lib/analytics";

const KEY = "fly_assistant";

/**
 * ASSISTENTE AUTOMOTIVO — painel lateral flutuante, SOMENTE no desktop (≥ 1024 px).
 *  - No celular/tablet ele não é exibido (display: none): os botões de WhatsApp
 *    abrem o popup universal.
 *  - Começa aberto enquanto o topo da página está na tela. Ao rolar para baixo,
 *    recolhe sozinho (se o cliente ainda não começou a preencher), para não
 *    cobrir o conteúdo. Pode ser aberto e fechado a qualquer momento.
 *  - Usa o mesmo formulário e os mesmos dados do popup universal.
 */
export default function VehicleAssistant() {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const touched = useRef(false);
  const dismissed = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dismissed.current = sessionStorage.getItem(KEY) === "closed";
    // Começa recolhido (botão) para não cobrir a bateria da arte; só abre sozinho
    // em telas largas o bastante para o painel ficar ao lado do banner (máx. 1920 px)
    const roomy = window.innerWidth >= 2240 && window.innerHeight >= 900;
    const hero = document.getElementById("inicio");
    let heroVisible = true;
    const io = hero
      ? new IntersectionObserver(([e]) => {
          heroVisible = e.intersectionRatio > 0.35;
          if (!touched.current && !dismissed.current) setOpen(heroVisible && roomy);
        }, { threshold: [0, 0.35, 0.6] })
      : null;
    if (hero) io!.observe(hero);
    setOpen(!dismissed.current && roomy && heroVisible);
    // entra depois da primeira pintura (não disputa o carregamento do topo)
    const t = window.setTimeout(() => setReady(true), 600);
    return () => {
      io?.disconnect();
      window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    // a faixa de chamadas do topo abre espaço para o painel (CSS)
    if (open) document.documentElement.dataset.assistant = "open";
    else delete document.documentElement.dataset.assistant;
  }, [open]);

  function toggle(next: boolean) {
    setOpen(next);
    dismissed.current = !next;
    try {
      sessionStorage.setItem(KEY, next ? "open" : "closed");
    } catch {
      /* ignora */
    }
    track("assistant_toggle", { state: next ? "open" : "closed" });
  }

  return (
    <aside aria-label="Assistente Automotivo" className={`assistant hidden lg:block ${ready ? "assistant-ready" : ""}`}>
      {open ? (
        <div
          ref={panelRef}
          id="assistente-painel"
          className="assistant-panel"
          onInput={() => (touched.current = true)}
          onChange={() => (touched.current = true)}
        >
          <div className="flex items-start gap-2.5 border-b border-abyss/10 pb-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-royal/10 text-royal">
              <CarFront className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="whitespace-nowrap text-[0.98rem] font-bold leading-tight text-abyss">Assistente Automotivo</h2>
              <p className="mt-0.5 text-[0.72rem] leading-snug text-abyss/70">Encontre a bateria ideal para seu veículo</p>
            </div>
            <button
              type="button"
              onClick={() => toggle(false)}
              className="-mr-1 -mt-1 grid size-9 place-items-center rounded-full text-abyss/70 transition-colors hover:bg-abyss/5 hover:text-abyss"
              aria-label="Fechar o Assistente Automotivo"
              aria-controls="assistente-painel"
              aria-expanded="true"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="assistant-body mt-2.5">
            <VehicleForm mode="whatsapp" variant="panel" location="assistant" />
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => toggle(true)} className="assistant-launcher" aria-expanded="false">
          <span className="grid size-8 place-items-center rounded-full bg-royal text-white">
            <CarFront className="size-[18px]" aria-hidden="true" />
          </span>
          <span className="text-left leading-tight">
            <span className="block text-[0.86rem] font-bold text-abyss">Assistente Automotivo</span>
            <span className="block text-[0.72rem] text-abyss/65">Encontre sua bateria</span>
          </span>
          <ChevronUp className="size-4 text-abyss/60" aria-hidden="true" />
        </button>
      )}
    </aside>
  );
}
