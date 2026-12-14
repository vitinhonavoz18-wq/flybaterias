import { MessageCircle, Search, ShieldCheck, Truck } from "lucide-react";
import HeroBattery3D from "@/components/three/HeroBattery3D";
import { WhatsAppIcon, Bolt } from "@/components/ui/icons";
import { whatsappUrl, messages } from "@/lib/whatsapp";
import { site } from "@/config/site";
import type { Campaign } from "@/config/campaigns";

const d = (ms: number) => ({ ["--delay" as string]: `${ms}ms` });

/** Partículas douradas natalinas: posições fixas (mesmo HTML no servidor e no navegador). */
const SPARKS = [
  [6, 0, 14], [13, 3.2, 17], [21, 7.5, 13], [29, 1.4, 19], [37, 9.8, 15], [46, 4.6, 18],
  [55, 11.2, 14], [63, 2.3, 16], [71, 6.9, 20], [79, 0.8, 15], [87, 8.4, 17], [94, 5.1, 13],
] as const;

/**
 * TOPO DO SITE — a bateria é a protagonista.
 *  - Texto, oferta e produto são camadas independentes (nada "queimado" numa
 *    imagem de fundo): nítido em qualquer tela, sem cortes nem distorção.
 *  - Com campanha ativa (ex.: Natal), mostra a oferta e efeitos natalinos discretos;
 *    sem campanha, a mensagem institucional.
 *  - A bateria 3D gira 360° (mouse/toque) e começa como imagem estática (LCP rápido).
 */
export default function Hero({ campaign: c = null }: { campaign?: Campaign | null }) {
  const festive = c?.theme === "natal";
  const trust = [
    { icon: ShieldCheck, text: "Garantia de fábrica" },
    { icon: Truck, text: `Entrega e instalação em ${site.region.short}` },
    { icon: MessageCircle, text: "Atendimento especializado" },
  ];
  const [num, unit] = (c?.texts.headline ?? "").split(" "); // "5%" | "OFF"

  return (
    <section id="inicio" aria-labelledby="hero-title" className="hero relative isolate overflow-hidden pt-[var(--header-h)]" data-festive={festive || undefined}>
      {/* ----- cenário: luz de estúdio, sem fotografia de fundo ----- */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="hero-ambient absolute inset-0" />
        <div className="hero-beam absolute left-1/2 top-0 h-[92%] w-[min(760px,120vw)] -translate-x-1/2 lg:left-[72%]" />
        <div className="grid-lines absolute inset-0 opacity-40 [mask-image:radial-gradient(55%_50%_at_70%_55%,#000_10%,transparent_75%)]" />
        {festive && (
          <div className="hero-sparks">
            {SPARKS.map(([x, delay, dur], i) => (
              <i key={x} style={{ left: `${x}%`, animationDelay: `-${delay}s`, animationDuration: `${dur}s` }} data-i={i} />
            ))}
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-abyss" />
      </div>

      {/* celular: título → bateria → chamadas | desktop: textos à esquerda, bateria à direita */}
      <div className="container-fly grid min-h-[calc(100svh-var(--header-h))] content-center gap-x-8 pb-12 pt-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.2fr)] lg:grid-rows-[1fr_1fr] lg:pb-16">
        {/* ----- mensagem ----- */}
        <div className="hero-copy relative z-10 min-w-0 max-w-xl lg:self-end">
          <h1 id="hero-title" className="m-0">
            <span className="fade-up inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] py-1.5 pl-2 pr-4 text-[0.8rem] text-white/85" style={d(60)}>
              <span className="grid size-6 place-items-center rounded-full bg-volt text-ink">
                <Bolt className="size-3" />
              </span>
              {c ? (
                <>
                  {c.texts.eyebrow} · <strong className="font-semibold text-white">{festive ? "Natal e Ano Novo" : c.name}</strong>
                </>
              ) : (
                <>
                  Baterias automotivas em <strong className="font-semibold text-white">{site.region.label}</strong>
                </>
              )}
            </span>{" "}
            {c ? (
              <span className="mt-5 block">
                <span className="hero-offer line-mask">
                  <span style={d(140)}>
                    <span className="hero-offer-num">{num}</span> <span className="hero-offer-unit">{unit}</span>
                  </span>
                </span>{" "}
                <span className="line-mask">
                  <span style={d(260)} className="display block text-[clamp(1.7rem,6.4vw,2.4rem)] sm:text-[clamp(2rem,3.4vw,2.7rem)]">
                    {c.texts.subheadline}
                  </span>
                </span>
              </span>
            ) : (
              <span className="display mt-6 block text-[clamp(2.5rem,9.6vw,3.6rem)] sm:text-[clamp(3.1rem,5.2vw,4.1rem)]">
                <span className="line-mask">
                  <span style={d(120)}>Seu carro não pode parar.</span>
                </span>{" "}
                <span className="line-mask">
                  <span style={d(240)} className="text-volt">
                    Sua energia também não.
                  </span>
                </span>
              </span>
            )}
          </h1>
        </div>

        {/* ----- palco: a bateria ----- */}
        <div className="hero-stage-wrap relative mx-auto -my-1 w-full min-w-0 max-w-[560px] scale-[1.1] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:my-0 lg:max-w-none lg:scale-[1.14] lg:self-center" aria-hidden="true">
          <div data-hero-stage className="relative aspect-[16/11] w-full lg:aspect-[5/4]">
            <div className="absolute inset-x-[-10%] bottom-[11%] h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
            <div className="hero-floor-glow absolute bottom-[3%] left-1/2 h-[24%] w-[72%] -translate-x-1/2 rounded-[50%] blur-xl" />
            <HeroBattery3D />
          </div>
        </div>

        <div className="hero-copy relative z-10 min-w-0 max-w-xl lg:col-start-1 lg:row-start-2 lg:self-start">
          <p className="lead fade-up mt-4 max-w-md md:mt-6 lg:mt-5 text-[1.05rem] md:text-[1.12rem]" style={d(380)}>
            {c ? `${c.texts.lead} ` : ""}
            <span className={c ? "max-sm:hidden" : undefined}>Encontre a bateria ideal com entrega e instalação em {site.region.short}.</span>
          </p>

          <div className="fade-up mt-7 flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row" style={d(480)}>
            <a
              href={whatsappUrl(messages.specialist)}
              target="_blank"
              rel="noopener"
              data-track="whatsapp_click"
              data-track-location="hero"
              data-track-label="especialista"
              data-magnetic
              className="btn btn-whatsapp w-full sm:w-auto lg:w-full xl:w-auto"
            >
              <WhatsAppIcon className="size-5" />
              Falar com um especialista
            </a>
            <a href="#seletor" data-lead-open="find" data-track-location="hero" data-magnetic className="btn btn-ghost w-full sm:w-auto lg:w-full xl:w-auto">
              <Search className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
              Encontrar minha bateria
            </a>
          </div>

          <ul className="fade-up mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[0.85rem] text-white/70" style={d(580)}>
            {trust.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2">
                <Icon className="size-4 shrink-0 text-volt" strokeWidth={2} aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {c && <p className="container-fly relative -mt-4 pb-8 text-[0.72rem] leading-relaxed text-white/45 lg:-mt-8">{c.texts.terms}</p>}
    </section>
  );
}
