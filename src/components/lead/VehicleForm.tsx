"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, CalendarDays, Car, CarFront, Check, Fuel, Loader2, Pencil, Search, ShieldCheck } from "lucide-react";
import { vehicleMakes, yearOptions } from "@/config/vehicles";
import { findCompatibleBatteries } from "@/lib/applications";
import { FUEL_OPTIONS, NOT_SURE, leadStore, leadWhatsappUrl, leadMessage, validateLead, type LeadErrors, type LeadMode } from "@/lib/lead";
import { track } from "@/lib/analytics";
import { WhatsAppIcon } from "@/components/ui/icons";
import { activeCampaign } from "@/config/campaigns";

const OTHER_MAKE = "__outra";
const OTHER_MODEL = "__outro";
const KNOWN_MAKES = vehicleMakes.map((m) => m.name);

type Props = {
  mode: LeadMode;
  /** "dialog" = popup central (tema escuro); "panel" = assistente lateral (cartão branco). */
  variant: "dialog" | "panel";
  location?: string;
  context?: string;
  /** Chamado depois que o cliente segue para o WhatsApp. */
  onSent?: () => void;
};

/**
 * Formulário do veículo (marca, modelo, ano e combustível) + conferência dos dados.
 * Mesmo componente no popup universal e no Assistente Automotivo: os dados
 * ficam num estado compartilhado (lib/lead.ts).
 */
export default function VehicleForm({ mode, variant, location = "site", context, onSent }: Props) {
  const d = useSyncExternalStore(leadStore.subscribe, leadStore.get, leadStore.getServer);
  const uid = useId();
  const [step, setStep] = useState<"form" | "review">("form");
  const [errors, setErrors] = useState<LeadErrors>({});
  const [sending, setSending] = useState(false);
  // "Outra marca/outro modelo": escolhido no menu OU valor digitado fora da lista
  const [makeFlag, setOtherMake] = useState(false);
  const knownMake = KNOWN_MAKES.includes(d.make);
  const otherMake = makeFlag ? !knownMake : Boolean(d.make) && !knownMake;
  const models = useMemo(() => vehicleMakes.find((m) => m.name === d.make)?.models ?? [], [d.make]);
  const [modelFlag, setOtherModel] = useState(false);
  const knownModel = models.includes(d.model);
  const otherModel = models.length > 0 && (modelFlag ? !knownModel : Boolean(d.model) && !knownModel);
  const reviewRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const light = variant === "panel";

  useEffect(() => {
    if (step === "review") reviewRef.current?.focus({ preventScroll: true });
  }, [step]);

  const ids = {
    make: `${uid}-make`,
    makeText: `${uid}-make-text`,
    model: `${uid}-model`,
    year: `${uid}-year`,
    fuel: `${uid}-fuel`,
  };

  function clearError(k: keyof LeadErrors) {
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  }

  function review(e: React.FormEvent) {
    e.preventDefault();
    const found = validateLead(d);
    setErrors(found);
    const first = (Object.keys(found) as (keyof LeadErrors)[])[0];
    if (first) {
      const target = formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`);
      target?.focus();
      return;
    }
    track("lead_form_complete", { lead_mode: mode, cta_location: location, vehicle_make: d.make, vehicle_year: d.year });
    setStep("review");
  }

  function sent() {
    setSending(true);
    window.setTimeout(() => {
      setSending(false);
      onSent?.();
    }, 1600);
  }

  // ---------- estilos por variante ----------
  const label = light ? "text-[0.76rem] font-semibold text-abyss" : "text-[0.86rem] font-semibold text-white";
  const fieldCls = light ? "lead-field lead-field-light" : "lead-field";
  const errCls = light ? "text-[0.76rem] font-medium text-[#b42318]" : "text-[0.8rem] font-medium text-[#ffb4a8]";
  const iconCls = light ? "size-4 text-royal" : "size-4 text-volt";

  if (step === "review") {
    const vehicle = `${d.make} ${d.model}`.trim();
    const matches =
      mode === "find"
        ? findCompatibleBatteries({ make: d.make, model: d.model, year: d.year, engine: "", startStop: "", district: "" })
        : [];
    return (
      <div className="lead-step">
        <h3 ref={reviewRef} tabIndex={-1} className={`${light ? "text-[1rem] text-abyss" : "text-[1.2rem] text-white"} font-bold focus:outline-none`}>
          Confira os dados do veículo
        </h3>
        <dl className={`mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-2xl p-4 text-[0.92rem] ${light ? "bg-mist/70 text-abyss" : "bg-white/[0.06] text-white"}`}>
          <dt className={light ? "text-abyss/65" : "text-steel"}>Veículo</dt>
          <dd className="font-semibold">{vehicle}</dd>
          <dt className={light ? "text-abyss/65" : "text-steel"}>Ano</dt>
          <dd className="font-semibold">{d.year}</dd>
          <dt className={light ? "text-abyss/65" : "text-steel"}>Combustível</dt>
          <dd className="font-semibold">{d.fuel}</dd>
          {context && (
            <>
              <dt className={light ? "text-abyss/65" : "text-steel"}>Interesse</dt>
              <dd className="font-semibold">{context}</dd>
            </>
          )}
        </dl>

        {mode === "find" && (
          <div className={`mt-3 rounded-2xl border p-4 text-[0.88rem] leading-relaxed ${light ? "border-royal/20 bg-royal/5 text-abyss" : "border-volt/30 bg-volt/[0.07] text-white/90"}`} role="status">
            {matches.length > 0 ? (
              <>
                <p className="font-semibold">Baterias compatíveis cadastradas:</p>
                <ul className="mt-2 list-disc pl-5">
                  {matches.map((p) => (
                    <li key={p.slug}>
                      {p.brand} {p.model} · {p.amperage}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">Um especialista confirma a aplicação e o valor pelo WhatsApp.</p>
              </>
            ) : (
              <p>
                <strong className="font-semibold">Vamos confirmar com um especialista.</strong> A compatibilidade deste veículo ainda não está cadastrada no site, então
                a nossa equipe indica a bateria correta pelo WhatsApp, sem você precisar adivinhar.
              </p>
            )}
          </div>
        )}

        {activeCampaign && (
          <p className={`mt-3 flex items-start gap-2 text-[0.82rem] ${light ? "text-abyss/80" : "text-white/80"}`}>
            <Check className={`mt-0.5 size-4 shrink-0 ${light ? "text-royal" : "text-volt"}`} aria-hidden="true" />
            Sua mensagem já inclui a promoção de {activeCampaign.discountPercent}% de desconto.
          </p>
        )}

        <details className={`mt-3 text-[0.8rem] ${light ? "text-abyss/70" : "text-steel"}`}>
          <summary className="cursor-pointer select-none font-medium underline-offset-2 hover:underline">Ver a mensagem que será enviada</summary>
          <p className={`mt-2 whitespace-pre-line rounded-xl p-3 ${light ? "bg-mist/60" : "bg-black/25"}`}>{leadMessage(d, context)}</p>
        </details>

        <a
          href={leadWhatsappUrl(d, context)}
          target="_blank"
          rel="noopener"
          data-wa-direct=""
          data-track="whatsapp_click"
          data-track-location={`lead_${location}`}
          data-track-label={mode}
          onClick={sent}
          aria-busy={sending}
          className="btn btn-wa-white mt-4 w-full !min-h-[54px]"
        >
          {sending ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <WhatsAppIcon className="size-5" />}
          {sending ? "Abrindo o WhatsApp…" : "Continuar no WhatsApp"}
          {!sending && <ArrowRight className="size-4" aria-hidden="true" />}
        </a>
        <button
          type="button"
          onClick={() => setStep("form")}
          className={`mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full text-[0.88rem] font-semibold ${light ? "text-royal hover:bg-royal/5" : "text-white/85 hover:bg-white/5"}`}
        >
          <Pencil className="size-4" aria-hidden="true" /> Editar dados
        </button>
      </div>
    );
  }

  return (
    <form ref={formRef} noValidate onSubmit={review} className={`lead-step grid ${light ? "gap-2.5" : "gap-3.5"}`}>
      {/* Marca */}
      <div className="grid gap-1.5">
        <label htmlFor={ids.make} className={`flex items-center gap-2 ${label}`}>
          <CarFront className={iconCls} aria-hidden="true" /> Marca do veículo
        </label>
        <select
          id={ids.make}
          data-field={otherMake ? undefined : "make"}
          className={fieldCls}
          value={otherMake ? OTHER_MAKE : d.make}
          aria-invalid={!!errors.make && !otherMake}
          aria-describedby={errors.make ? `${ids.make}-err` : undefined}
          onChange={(e) => {
            const v = e.target.value;
            clearError("make");
            setOtherModel(false);
            if (v === OTHER_MAKE) {
              setOtherMake(true);
              leadStore.set({ make: "", model: "" });
            } else {
              setOtherMake(false);
              leadStore.set({ make: v, model: v === d.make ? d.model : "" });
            }
          }}
        >
          <option value="">Ex.: Toyota</option>
          {KNOWN_MAKES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
          <option value={OTHER_MAKE}>Outra marca</option>
        </select>
        {otherMake && (
          <input
            id={ids.makeText}
            data-field="make"
            className={fieldCls}
            placeholder="Digite a marca"
            aria-label="Digite a marca do veículo"
            autoComplete="off"
            maxLength={40}
            value={d.make}
            aria-invalid={!!errors.make}
            aria-describedby={errors.make ? `${ids.make}-err` : undefined}
            onChange={(e) => (clearError("make"), leadStore.set({ make: e.target.value }))}
          />
        )}
        {errors.make && (
          <p id={`${ids.make}-err`} className={errCls}>
            {errors.make}
          </p>
        )}
      </div>

      {/* Modelo */}
      <div className="grid gap-1.5">
        <label htmlFor={ids.model} className={`flex items-center gap-2 ${label}`}>
          <Car className={iconCls} aria-hidden="true" /> Modelo do veículo
        </label>
        {models.length > 0 && !otherModel ? (
          <select
            id={ids.model}
            data-field="model"
            className={fieldCls}
            value={d.model}
            aria-invalid={!!errors.model}
            aria-describedby={errors.model ? `${ids.model}-err` : undefined}
            onChange={(e) => {
              clearError("model");
              if (e.target.value === OTHER_MODEL) {
                setOtherModel(true);
                leadStore.set({ model: "" });
              } else leadStore.set({ model: e.target.value });
            }}
          >
            <option value="">Ex.: Corolla</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
            <option value={OTHER_MODEL}>Outro modelo</option>
          </select>
        ) : (
          <input
            id={ids.model}
            data-field="model"
            className={fieldCls}
            placeholder={d.make || otherMake ? "Digite o modelo" : "Escolha a marca primeiro"}
            autoComplete="off"
            maxLength={50}
            value={d.model}
            aria-invalid={!!errors.model}
            aria-describedby={errors.model ? `${ids.model}-err` : undefined}
            onChange={(e) => (clearError("model"), leadStore.set({ model: e.target.value }))}
          />
        )}
        {errors.model && (
          <p id={`${ids.model}-err`} className={errCls}>
            {errors.model}
          </p>
        )}
      </div>

      {/* Ano */}
      <div className="grid gap-1.5">
        <label htmlFor={ids.year} className={`flex items-center gap-2 ${label}`}>
          <CalendarDays className={iconCls} aria-hidden="true" /> Ano do veículo
        </label>
        <select
          id={ids.year}
          data-field="year"
          className={fieldCls}
          value={d.year}
          aria-invalid={!!errors.year}
          aria-describedby={errors.year ? `${ids.year}-err` : undefined}
          onChange={(e) => (clearError("year"), leadStore.set({ year: e.target.value }))}
        >
          <option value="">Ex.: 2020</option>
          {yearOptions.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
          <option value={NOT_SURE}>Não sei o ano</option>
        </select>
        {errors.year && (
          <p id={`${ids.year}-err`} className={errCls}>
            {errors.year}
          </p>
        )}
      </div>

      {/* Combustível */}
      <fieldset className="grid gap-1.5" aria-describedby={errors.fuel ? `${ids.fuel}-err` : undefined}>
        <legend className={`mb-1.5 flex items-center gap-2 ${label}`}>
          <Fuel className={iconCls} aria-hidden="true" /> Tipo de combustível
        </legend>
        <div className="grid grid-cols-3 gap-1.5">
          {FUEL_OPTIONS.map((f, i) => (
            <label key={f} className={`lead-chip ${light ? "lead-chip-light" : ""}`}>
              <input
                type="radio"
                name={ids.fuel}
                value={f}
                data-field={i === 0 ? "fuel" : undefined}
                checked={d.fuel === f}
                onChange={() => (clearError("fuel"), leadStore.set({ fuel: f }))}
                className="sr-only"
              />
              <span>{f}</span>
            </label>
          ))}
        </div>
        {errors.fuel && (
          <p id={`${ids.fuel}-err`} className={errCls}>
            {errors.fuel}
          </p>
        )}
      </fieldset>

      {Object.values(errors).some(Boolean) && (
        <p role="alert" className="sr-only">
          Confira os campos destacados antes de continuar.
        </p>
      )}

      <button type="submit" className={`btn mt-1 w-full ${light ? "!min-h-[46px] !text-[0.92rem]" : "!min-h-[52px]"} ${mode === "find" ? "btn-volt" : "btn-wa-white"}`}>
        {mode === "find" ? <Search className="size-[18px]" aria-hidden="true" /> : <WhatsAppIcon className="size-5" />}
        {mode === "find" ? "Encontrar minha bateria" : "Conferir e continuar"}
        <ArrowRight className="size-4" aria-hidden="true" />
      </button>
      <p className={`flex items-center justify-center gap-1.5 text-[0.74rem] ${light ? "text-abyss/60" : "text-steel"}`}>
        <ShieldCheck className="size-3.5" aria-hidden="true" /> Seus dados são usados só para o atendimento.
      </p>
    </form>
  );
}
