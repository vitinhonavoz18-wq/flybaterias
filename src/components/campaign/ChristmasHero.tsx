import { Gift, MapPin, MessageCircle, Search, ShieldCheck, CarFront } from "lucide-react";
import type { Campaign } from "@/config/campaigns";
import { WhatsAppIcon } from "@/components/ui/icons";
import { whatsappUrl, messages } from "@/lib/whatsapp";
import { site } from "@/config/site";

const ART = "/hero/natal";

/**
 * TOPO DA CAMPANHA DE NATAL E ANO NOVO.
 *  - ≥ 768 px: a arte oficial inteira (banner 2:1), largura total, sem corte
 *    nem distorção. Os textos da arte também existem em HTML (oculto
 *    visualmente) para leitores de tela e buscadores.
 *  - < 768 px: composição própria do celular — textos em HTML + arte do selo
 *    dos 5% e da bateria Moura (scripts/natal-banner.py).
 *  - Sem animações: a arte é estática (bateria e carros parados).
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
        {/* ----- texto (visível no celular; nos demais, só para leitores de tela) ----- */}
        <div className="xmas-copy">
          <h1 id="hero-title" className="m-0">
            <span className="xmas-eyebrow">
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
            com mais <strong className="text-volt">energia</strong>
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
          <p className="sr-only">
            {c.discountPercent}% de desconto em todas as baterias.
          </p>
        </div>

        {/* ----- arte oficial ----- */}
        <div className="xmas-stage">
          <picture>
            <source
              media="(min-width: 768px)"
              type="image/avif"
              srcSet={`${ART}/banner-1200.avif 1200w, ${ART}/banner-1774.avif 1774w`}
              sizes="min(100vw, 1920px)"
              width={1774}
              height={887}
            />
            <source
              media="(min-width: 768px)"
              type="image/webp"
              srcSet={`${ART}/banner-1200.webp 1200w, ${ART}/banner-1774.webp 1774w`}
              sizes="min(100vw, 1920px)"
              width={1774}
              height={887}
            />
            <source
              type="image/avif"
              srcSet={`${ART}/mobile-800.avif 800w, ${ART}/mobile-1226.avif 1212w`}
              sizes="100vw"
              width={1226}
              height={792}
            />
            <img
              src={`${ART}/mobile-1226.webp`}
              srcSet={`${ART}/mobile-800.webp 800w, ${ART}/mobile-1226.webp 1212w`}
              sizes="100vw"
              width={1226}
              height={792}
              alt={`Selo de ${c.discountPercent}% de desconto em todas as baterias ao lado de uma bateria Moura com laço de presente, árvore de Natal iluminada e fogos de artifício sobre a cidade à noite`}
              fetchPriority="high"
              decoding="async"
              className="xmas-scene-img"
            />
          </picture>
        </div>

        {/* ----- selos de confiança ----- */}
        <ul className="xmas-trust">
          {trust.map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <Icon className="size-6 shrink-0 text-volt sm:size-7" strokeWidth={1.8} aria-hidden="true" />
              <span className="leading-tight">
                <strong className="block font-semibold text-white">{title}</strong>
                <span className="text-white/75">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* ----- chamadas ----- */}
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
