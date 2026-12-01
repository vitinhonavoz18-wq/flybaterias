"use client";

import * as React from "react";
import { ACTIVITY_DOTS, ARRIVE_AT, DRAIN_UNTIL, HUB, ROUTES, VIEWBOX, approxLength, dashTimeline, toPath, type Route } from "./network-config";
import "./partner-network.css";

/** Camadas do pulso: comprimento do traço em px (na imagem original) e classe visual */
const PULSE_LAYERS = [
  { cls: "apn-trail", px: 110 },
  { cls: "apn-core", px: 55 },
  { cls: "apn-head", px: 0.5 },
] as const;
const MAX_DASH = 110;
const EASE = `0.42 0 0.2 1; 0 0 1 1; 0 0 1 1`;

function Pulse({ route, d, length, pathId }: { route: Route; d: string; length: number; pathId: string }) {
  const common = { dur: `${route.cycle}s`, begin: `${route.delay}s`, repeatCount: "indefinite" } as const;
  const keyTimes = `0;${ARRIVE_AT};${DRAIN_UNTIL};1`;
  return (
    <g className="apn-pulse">
      {PULSE_LAYERS.map((layer) => {
        const t = dashTimeline(length, layer.px, MAX_DASH);
        return (
          <path key={layer.cls} d={d} pathLength={1} className={layer.cls} strokeDasharray={t.dash} strokeDashoffset={t.from}>
            <animate attributeName="stroke-dashoffset" values={`${t.from};${t.arrive};${t.to};${t.to}`} keyTimes={keyTimes}
              calcMode="spline" keySplines={EASE} {...common} />
          </path>
        );
      })}
      {/* brilho radial que acompanha a cabeça do pulso (mesma curva de tempo) */}
      <circle r={36} fill="url(#apn-head-glow)" opacity={0}>
        <animateMotion keyPoints="0;1;1;1" keyTimes={keyTimes} calcMode="spline" keySplines={EASE} {...common}>
          <mpath href={`#${pathId}`} />
        </animateMotion>
        <animate attributeName="opacity" values="1;1;0;0" keyTimes={`0;${ARRIVE_AT};${+(ARRIVE_AT + 0.03).toFixed(3)};1`} {...common} />
      </circle>
    </g>
  );
}

function Emission({ route }: { route: Route }) {
  const [x, y] = route.points[0];
  const common = { dur: `${route.cycle}s`, begin: `${route.delay}s`, repeatCount: "indefinite" } as const;
  return (
    <circle cx={x} cy={y} r={6} className="apn-emit" opacity={0}>
      <animate attributeName="r" values="6;26;26" keyTimes="0;0.12;1" {...common} />
      <animate attributeName="opacity" values="0.95;0;0" keyTimes="0;0.12;1" {...common} />
    </circle>
  );
}

function Arrival({ route }: { route: Route }) {
  const [x, y] = route.marker;
  const common = { dur: `${route.cycle}s`, begin: `${route.delay}s`, repeatCount: "indefinite" } as const;
  const a = ARRIVE_AT, b = +(ARRIVE_AT + 0.01).toFixed(3);
  const ring = +(ARRIVE_AT + 0.7 / route.cycle).toFixed(3); // ~0,7 s
  const flash = +(ARRIVE_AT + 0.45 / route.cycle).toFixed(3); // ~0,45 s
  return (
    <g>
      {/* brilho no marcador */}
      <ellipse cx={x} cy={y - 26} rx={34} ry={44} fill="url(#apn-gold-glow)" opacity={0}>
        <animate attributeName="opacity" values="0;0;0.9;0;0" keyTimes={`0;${a};${b};${flash};1`} {...common} />
      </ellipse>
      {/* anel de impacto na base */}
      <ellipse cx={x} cy={y} rx={8} ry={3.4} className="apn-ring-strong" opacity={0}>
        <animate attributeName="rx" values="8;8;10;52;52" keyTimes={`0;${a};${b};${ring};1`} {...common} />
        <animate attributeName="ry" values="3.4;3.4;4.2;22;22" keyTimes={`0;${a};${b};${ring};1`} {...common} />
        <animate attributeName="opacity" values="0;0;1;0;0" keyTimes={`0;${a};${b};${ring};1`} {...common} />
      </ellipse>
    </g>
  );
}

/** Posição/tamanho em % do quadro da imagem (mantém o alinhamento em qualquer largura) */
const box = (cx: number, cy: number, rx: number, ry: number): React.CSSProperties => ({
  left: `${((cx - rx) / VIEWBOX.width) * 100}%`, top: `${((cy - ry) / VIEWBOX.height) * 100}%`,
  width: `${((2 * rx) / VIEWBOX.width) * 100}%`, height: `${((2 * ry) / VIEWBOX.height) * 100}%`,
});

/**
 * Efeitos contínuos em HTML animando apenas transform/opacity: rodam na GPU (compositor),
 * sem custo no processamento principal — importante em celulares modestos.
 */
function DecorLayer() {
  return (
    <div className="apn-deco" aria-hidden>
      <span className="apn-hub-glow" style={box(HUB.cx, HUB.cy, HUB.rx * 1.6, HUB.rx * 0.95)} />
      {[0, 1.2, 2.4].map((d) => (
        <span key={d} className="apn-wave" style={{ ...box(HUB.cx, HUB.cy + 20, HUB.rx * 2.3, HUB.rx * 1.1), animationDelay: `${d}s` }} />
      ))}
      {ROUTES.map((r, i) => (
        <span key={r.id} className="apn-ring" style={{ ...box(r.marker[0], r.marker[1], 34, 14.5), animationDelay: `${i * 0.55}s` }} />
      ))}
      {ACTIVITY_DOTS.map(([x, y], i) => (
        <span key={i} className="apn-dot" style={{ ...box(x, y, 13, 13), animationDuration: `${2.4 + i * 0.35}s`, animationDelay: `${i * 0.5}s` }} />
      ))}
    </div>
  );
}

export function AnimatedPartnerNetwork({ className = "" }: { className?: string }) {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const figRef = React.useRef<HTMLElement>(null);
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const routes = React.useMemo(() => ROUTES.map((r) => ({ route: r, d: toPath(r.points), length: approxLength(r.points) })), []);

  // Pausa as animações fora da área visível, em aba oculta ou com "reduzir movimento"
  React.useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof svg.pauseAnimations !== "function") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    const sync = () => {
      const pause = !visible || document.hidden || reduce.matches;
      if (pause) svg.pauseAnimations(); else svg.unpauseAnimations();
      figRef.current?.toggleAttribute("data-paused", pause);
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { rootMargin: "80px" });
    io.observe(svg);
    document.addEventListener("visibilitychange", sync);
    reduce.addEventListener("change", sync);
    sync();
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", sync); reduce.removeEventListener("change", sync); };
  }, []);

  return (
    <figure ref={figRef} className={`apn ${className}`} aria-label="Ilustração: a central FlyBaterias distribuindo oportunidades de venda para estabelecimentos parceiros da cidade">
      <div aria-hidden className="apn-ambient" />
      <div className="apn-stage">
        <div className="apn-layer">
        <picture>
          <source type="image/avif" srcSet="/brand/hero/partner-network-960.avif 960w, /brand/hero/partner-network-1672.avif 1672w" sizes="(min-width: 1024px) 62vw, 100vw" />
          <source type="image/webp" srcSet="/brand/hero/partner-network-960.webp 960w, /brand/hero/partner-network-1672.webp 1672w" sizes="(min-width: 1024px) 62vw, 100vw" />
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem estática do hero com <picture> AVIF/WebP e prioridade de carregamento */}
          <img src="/brand/hero/partner-network-1672.webp" width={VIEWBOX.width} height={VIEWBOX.height} alt="" fetchPriority="high" decoding="async" className="apn-img" />
        </picture>
        <DecorLayer />
        <svg ref={svgRef} className="apn-fx" viewBox={`0 0 ${VIEWBOX.width} ${VIEWBOX.height}`} preserveAspectRatio="xMidYMid meet" aria-hidden focusable="false">
          <defs>
            <radialGradient id="apn-gold-glow">
              <stop offset="0" stopColor="#fff6c2" stopOpacity="0.95" />
              <stop offset="0.35" stopColor="#ffd000" stopOpacity="0.55" />
              <stop offset="1" stopColor="#ffd000" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="apn-head-glow">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="0.22" stopColor="#fff2a8" stopOpacity="0.75" />
              <stop offset="0.55" stopColor="#ffd000" stopOpacity="0.22" />
              <stop offset="1" stopColor="#ffd000" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Trajetórias (invisíveis; usadas como guia dos pulsos) */}
          <g className="apn-routes">
            {routes.map(({ route, d }) => <path key={route.id} id={`apn-${uid}-${route.id}`} d={d} className="apn-route" data-route={route.id} />)}
          </g>

          {/* Pulsos de oportunidades: nascem na central e chegam aos estabelecimentos */}
          {routes.map(({ route, d, length }) => (
            <g key={route.id} data-pulse={route.id}>
              <Emission route={route} />
              <Pulse route={route} d={d} length={length} pathId={`apn-${uid}-${route.id}`} />
              <Arrival route={route} />
            </g>
          ))}
        </svg>
        </div>
      </div>
    </figure>
  );
}
