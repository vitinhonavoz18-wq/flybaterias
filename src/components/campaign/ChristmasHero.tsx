import { Gift, MapPin, MessageCircle, Search, ShieldCheck, CarFront } from "lucide-react";
import type { Campaign } from "@/config/campaigns";
import { WhatsAppIcon } from "@/components/ui/icons";
import { whatsappUrl, messages } from "@/lib/whatsapp";
import { site } from "@/config/site";
import Fireworks from "./Fireworks";

/** Brilhos ao redor do selo: posições fixas (sem diferença servidor/navegador). */
const SPARKS = [
  [6, 18, 0, 1], [88, 10, 1.2, 0.8], [96, 46, 2.1, 1.1], [3, 58, 0.6, 0.7], [74, 2, 2.8, 0.9],
  [22, 0, 1.7, 0.6], [92, 78, 0.9, 0.75], [12, 86, 2.4, 0.95], [58, 96, 1.4, 0.65], [40, 6, 3.3, 0.55],
] as const;

/** Gorro de Natal sobre o número (SVG leve, sem imagem). */
function SantaHat({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 100" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="hat-red" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff4a4f" />
          <stop offset="0.55" stopColor="#d4141f" />
          <stop offset="1" stopColor="#8e0a12" />
        </linearGradient>
        <radialGradient id="hat-fur" cx="0.4" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dfe6f2" />
        </radialGradient>
      </defs>
      <path d="M16 74 C 22 40 50 10 90 14 C 104 16 113 28 109 44 C 99 35 85 37 79 49 C 73 60 73 68 76 76 Z" fill="url(#hat-red)" />
      <path d="M8 70 C 32 60 62 61 86 70 C 89 76 89 82 86 88 C 62 79 33 79 10 89 C 6 83 6 76 8 70 Z" fill="url(#hat-fur)" />
      <circle cx="109" cy="47" r="11" fill="url(#hat-fur)" />
    </svg>
  );
}

/** Selo "5% DE DESCONTO EM TODAS AS BATERIAS" com raios, brilho pulsante e partículas. */
function PromoBurst({ percent }: { percent: number }) {
  return (
    <div className="xmas-promo">
      <span aria-hidden="true" className="xp-rays" />
      <span aria-hidden="true" className="xp-glow" />
      <span aria-hidden="true" className="xp-sparks">
        {SPARKS.map(([x, y, delay, s], i) => (
          <i key={i} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${delay}s`, ["--s" as string]: s }} />
        ))}
      </span>
      <p className="xp-offer">
        <span className="xp-num">
          <SantaHat className="xp-hat" />
          <span className="xp-digits" data-text={`${percent}%`}>
            {percent}
            <span className="xp-pct">%</span>
          </span>
        </span>{" "}
        <span className="xp-ribbon">de desconto</span>{" "}
        <span className="xp-pill">
          em todas <br />
          as baterias
        </span>
      </p>
    </div>
  );
}

/**
 * TOPO DA CAMPANHA DE NATAL E ANO NOVO.
 *  - Cenário (cidade, carros, bateria Moura, árvore e presentes) em imagem
 *    otimizada AVIF/WebP, com versão própria para celular. Carros e bateria
 *    são ESTÁTICOS.
 *  - Animações decorativas apenas nos fogos (canvas) e no selo dos 5%.
 *  - Duas chamadas: WhatsApp (abre o popup universal) e "Encontrar minha bateria".
 */
export default function ChristmasHero({ campaign: c }: { campaign: Campaign }) {
  const trust = [
    { icon: ShieldCheck, title: "Garantia", text: "conforme o fabricante" },
    { icon: MapPin, title: "Atendimento", text: `em ${site.region.label}` },
    { icon: MessageCircle, title: "Atendimento rápido", text: "pelo WhatsApp" },
  ];

  return (
    <section id="inicio" aria-labelledby="hero-title" className="xmas-hero relative isolate overflow-hidden">
      <div className="xmas-top">
        {/* ----- texto ----- */}
        <div className="xmas-copy">
          <h1 id="hero-title" className="m-0">
            <span className="xmas-eyebrow fade-up" style={{ ["--delay" as string]: "60ms" }}>
              <Gift className="xmas-eyebrow-icon" aria-hidden="true" />
              {c.texts.eyebrow}
            </span>{" "}
            <span className="xmas-title">
              <span className="xmas-title-1">
                Natal <span className="xmas-title-e">e</span>
              </span>{" "}
              <span className="xmas-title-2">Ano Novo</span>
            </span>
          </h1>
          <p className="xmas-sub">
            com mais <span className="text-volt">energia</span>
            <br /> para ir ainda mais longe!
            <svg viewBox="0 0 300 18" className="xmas-swoosh" aria-hidden="true">
              <path d="M2 14 C 80 4 190 2 298 6" stroke="url(#swoosh)" strokeWidth="5" strokeLinecap="round" fill="none" />
              <defs>
                <linearGradient id="swoosh" x1="0" x2="1">
                  <stop offset="0" stopColor="#ffd000" />
                  <stop offset="1" stopColor="#ffd000" stopOpacity="0" />
                </linearGradient>
              </defs>
            </svg>
          </p>
        </div>

        {/* ----- cenário + fogos + selo ----- */}
        <div className="xmas-stage">
          <picture>
            <source media="(min-width: 1024px)" type="image/avif" srcSet="/hero/natal/cena-desktop.avif" width={1372} height={762} />
            <source media="(min-width: 1024px)" type="image/webp" srcSet="/hero/natal/cena-desktop.webp" width={1372} height={762} />
            <source type="image/avif" srcSet="/hero/natal/cena-mobile.avif" width={1060} height={762} />
            <img
              src="/hero/natal/cena-mobile.webp"
              width={1060}
              height={762}
              alt="Carros e bateria Moura com laço de presente em frente à árvore de Natal iluminada, com a cidade ao fundo"
              fetchPriority="high"
              decoding="async"
              className="xmas-scene-img"
            />
          </picture>
          <Fireworks className="xmas-fireworks" xRange={[0.06, 0.96]} yRange={[0.05, 0.34]} every={950} />
          <span aria-hidden="true" className="xmas-shade" />
          <PromoBurst percent={c.discountPercent} />
        </div>

        {/* ----- selos de confiança (rodapé da primeira tela) ----- */}
        <ul className="xmas-trust">
          {trust.map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <Icon className="size-6 shrink-0 text-volt sm:size-7 lg:size-8" strokeWidth={1.8} aria-hidden="true" />
              <span className="leading-tight">
                <strong className="block font-semibold text-white">{title}</strong>
                <span className="text-white/75">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* ----- chamadas: logo abaixo da primeira tela ----- */}
      <div className="xmas-band">

        <div className="xmas-bar">
          <div className="hidden items-center gap-4 xl:flex">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-volt/10 text-volt">
              <CarFront className="size-7" aria-hidden="true" />
            </span>
            <span>
              <strong className="block text-[1.15rem] font-bold text-white">Qual é o seu veículo?</strong>
              <span className="text-[0.9rem] text-white/75">Descubra a bateria ideal em poucos cliques.</span>
            </span>
          </div>
          <div className="xmas-ctas">
            <a
              href={whatsappUrl(messages.specialist)}
              target="_blank"
              rel="noopener"
              data-track="whatsapp_click"
              data-track-location="xmas_hero"
              data-track-label="especialista"
              className="btn btn-wa-white xmas-cta"
            >
              <WhatsAppIcon className="size-[22px]" />
              Falar com um especialista
            </a>
            <a href="#seletor" data-lead-open="find" data-track-location="xmas_hero" className="btn btn-volt xmas-cta">
              <Search className="size-5" strokeWidth={2.5} aria-hidden="true" />
              Encontrar minha bateria
            </a>
          </div>
        </div>
        <p className="xmas-terms">{c.texts.terms}</p>
      </div>
    </section>
  );
}
