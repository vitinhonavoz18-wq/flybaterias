"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import VehicleForm from "./VehicleForm";
import { LEAD_OPEN_EVENT, type LeadMode, type LeadRequest } from "@/lib/lead";
import { track } from "@/lib/analytics";
import { activeCampaign } from "@/config/campaigns";

/**
 * POPUP UNIVERSAL DO WHATSAPP — um único componente para o site inteiro.
 *
 * Como os botões chegam aqui (sem precisar mexer em cada um):
 *  - Qualquer link para wa.me é interceptado: em vez de ir direto ao WhatsApp,
 *    abre este popup para identificar o veículo. Exceção: links com
 *    `data-wa-direct` (o botão final do próprio popup e o seletor completo,
 *    que já tem os dados do veículo).
 *  - Elementos com `data-lead-open="find"` abrem o fluxo "Encontrar minha bateria".
 *  - `data-wa-context="..."` informa um interesse específico (ex.: um produto),
 *    que entra na mensagem.
 *  - Sem JavaScript, os links continuam funcionando normalmente (vão direto ao WhatsApp).
 */
export default function LeadDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [req, setReq] = useState<LeadRequest | null>(null);
  const [session, setSession] = useState(0);

  const open = useCallback((r: LeadRequest, from?: HTMLElement | null) => {
    opener.current = from ?? (document.activeElement as HTMLElement | null);
    setReq(r);
    setSession((n) => n + 1);
    const dlg = ref.current;
    if (dlg && !dlg.open) {
      dlg.showModal();
      document.documentElement.classList.add("lead-open");
    }
    track("lead_popup_open", { lead_mode: r.mode, cta_location: r.location });
  }, []);

  const close = useCallback(() => ref.current?.open && ref.current.close(), []);

  useEffect(() => {
    // Captura antes de qualquer outro tratamento: decide se o clique abre o popup
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const trigger = el?.closest<HTMLElement>("[data-lead-open]");
      if (trigger) {
        e.preventDefault();
        const mode = (trigger.dataset.leadOpen as LeadMode) || "find";
        open({ mode, location: trigger.dataset.trackLocation, context: trigger.dataset.waContext }, trigger);
        return;
      }
      const a = el?.closest<HTMLAnchorElement>('a[href*="wa.me/"]');
      if (!a || a.hasAttribute("data-wa-direct")) return;
      e.preventDefault();
      // fecha o menu mobile, se estiver aberto (ele escuta este evento)
      window.dispatchEvent(new Event("fly:close-menu"));
      open({ mode: "whatsapp", location: a.dataset.trackLocation, context: a.dataset.waContext }, a);
    };
    const onOpen = (e: Event) => open((e as CustomEvent<LeadRequest>).detail);
    document.addEventListener("click", onClick, true);
    window.addEventListener(LEAD_OPEN_EVENT, onOpen);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(LEAD_OPEN_EVENT, onOpen);
    };
  }, [open]);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    const onClose = () => {
      document.documentElement.classList.remove("lead-open");
      opener.current?.focus?.({ preventScroll: true });
    };
    // clique no fundo escurecido fecha
    const onBackdrop = (e: MouseEvent) => {
      if (e.target === dlg) dlg.close();
    };
    dlg.addEventListener("close", onClose);
    dlg.addEventListener("click", onBackdrop);
    return () => {
      dlg.removeEventListener("close", onClose);
      dlg.removeEventListener("click", onBackdrop);
    };
  }, []);

  const find = req?.mode === "find";
  return (
    <dialog ref={ref} className="lead-dialog" aria-labelledby="lead-title" aria-describedby="lead-desc">
      <div className="lead-card">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-royal/40 blur-3xl" />
        <div className="relative flex items-start justify-between gap-4">
          <div>
            {activeCampaign && (
              <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-volt px-2.5 py-1 text-[0.7rem] font-extrabold uppercase tracking-[0.12em] text-ink">
                {activeCampaign.discountPercent}% OFF · {activeCampaign.texts.badge}
              </p>
            )}
            <h2 id="lead-title" className="display text-[1.45rem] leading-[1.05] sm:text-[1.7rem]">
              {find ? "Encontre a bateria ideal para seu veículo" : "Vamos encontrar a bateria ideal para seu veículo"}
            </h2>
            <p id="lead-desc" className="mt-2 text-[0.92rem] leading-relaxed text-steel">
              {find
                ? "Informe os dados do veículo. Se a compatibilidade não estiver cadastrada, um especialista confirma pelo WhatsApp."
                : "Informe os dados do veículo para o especialista já iniciar o atendimento com a bateria certa."}
            </p>
          </div>
          <button type="button" onClick={close} className="lead-close" aria-label="Fechar">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="relative mt-5">
          {req && <VehicleForm key={session} mode={req.mode} variant="dialog" location={req.location ?? "site"} context={req.context} onSent={close} />}
        </div>
      </div>
    </dialog>
  );
}
