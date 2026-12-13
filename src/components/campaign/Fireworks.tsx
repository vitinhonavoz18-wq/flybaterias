"use client";

import { useEffect, useRef } from "react";

type Props = {
  className?: string;
  /** Faixa horizontal (0–1) onde os fogos podem explodir. */
  xRange?: [number, number];
  /** Faixa vertical (0–1, a partir do topo) das explosões. */
  yRange?: [number, number];
  /** Intervalo médio entre lançamentos (ms). */
  every?: number;
};

type Spark = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; decay: number; color: string; size: number; glitter: boolean };
type Rocket = { x: number; y: number; px: number; py: number; vy: number; ty: number; color: string; scale: number };

// Paleta: amarelo e azul da marca + vermelho/branco natalinos
const COLORS = ["#ffd000", "#ffe25a", "#fff4c2", "#5b9bff", "#8ec0ff", "#ff4d5e", "#ffffff", "#ffb347"];
const MAX_SPARKS = 520;

/**
 * Fogos de artifício em Canvas 2D, em loop infinito.
 *  - Explosões em pontos, tamanhos e intervalos aleatórios (não se repetem).
 *  - Leve: um único canvas, limite de partículas, resolução limitada e
 *    pausa automática fora da tela ou com a aba em segundo plano.
 *  - Começa só depois do carregamento da página (não atrasa o topo).
 *  - Com "reduzir movimento" ativado no aparelho, não anima.
 */
export default function Fireworks({ className = "", xRange = [0.1, 0.9], yRange = [0.08, 0.4], every = 900 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [x0, x1] = xRange;
  const [y0, y1] = yRange;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let running = false;
    let visible = true;
    let last = 0;
    let nextLaunch = 0;
    const sparks: Spark[] = [];
    const rockets: Rocket[] = [];
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const pick = <T,>(a: T[]) => a[(Math.random() * a.length) | 0];

    function resize() {
      const r = canvas!.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, w > 900 ? 1.5 : 1.25);
      w = r.width;
      h = r.height;
      canvas!.width = Math.max(1, Math.round(w * dpr));
      canvas!.height = Math.max(1, Math.round(h * dpr));
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function launch() {
      const scale = rand(0.55, 1.15) * Math.min(1, Math.max(0.55, w / 1200));
      const x = rand(x0, x1) * w;
      rockets.push({ x, y: h * rand(0.55, 0.75), px: x, py: h * 0.7, vy: -rand(5.5, 7.5) * (h / 600), ty: rand(y0, y1) * h, color: pick(COLORS), scale });
    }

    function explode(r: Rocket) {
      const count = Math.round(rand(46, 78) * r.scale);
      const second = Math.random() < 0.45 ? pick(COLORS) : r.color;
      const speed = rand(2.2, 3.6) * r.scale * Math.max(0.7, h / 520);
      const ring = Math.random() < 0.25; // às vezes um anel perfeito
      for (let i = 0; i < count && sparks.length < MAX_SPARKS; i++) {
        const a = (i / count) * Math.PI * 2 + rand(-0.06, 0.06);
        const s = ring ? speed : speed * Math.pow(Math.random(), 0.45);
        sparks.push({
          x: r.x,
          y: r.y,
          px: r.x,
          py: r.y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: 1,
          decay: rand(0.011, 0.02),
          color: i % 3 === 0 ? second : r.color,
          size: rand(1, 1.9) * Math.max(0.8, r.scale),
          glitter: Math.random() < 0.35,
        });
      }
    }

    function frame(t: number) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(2.2, last ? (t - last) / 16.67 : 1);
      last = t;
      if (t >= nextLaunch) {
        launch();
        if (Math.random() < 0.22) window.setTimeout(launch, rand(120, 380)); // rajada dupla ocasional
        nextLaunch = t + every * rand(0.55, 1.6);
      }

      ctx!.clearRect(0, 0, w, h);
      ctx!.globalCompositeOperation = "lighter";
      ctx!.lineCap = "round";

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.px = r.x;
        r.py = r.y;
        r.y += r.vy * dt;
        r.vy *= 0.985;
        ctx!.strokeStyle = "rgba(255,226,150,0.55)";
        ctx!.lineWidth = 1.4;
        ctx!.beginPath();
        ctx!.moveTo(r.x, r.py + 10);
        ctx!.lineTo(r.x, r.y);
        ctx!.stroke();
        if (r.y <= r.ty || r.vy > -1) {
          explode(r);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.px = p.x;
        p.py = p.y;
        p.vx *= 0.965;
        p.vy = p.vy * 0.965 + 0.045 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= p.decay * dt;
        if (p.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        const flicker = p.glitter && p.life < 0.55 ? (Math.random() < 0.5 ? 0.25 : 1) : 1;
        ctx!.globalAlpha = Math.min(1, p.life * 1.3) * flicker;
        ctx!.strokeStyle = p.color;
        ctx!.lineWidth = p.size;
        ctx!.beginPath();
        ctx!.moveTo(p.px - p.vx * 1.6, p.py - p.vy * 1.6);
        ctx!.lineTo(p.x, p.y);
        ctx!.stroke();
      }
      ctx!.globalAlpha = 1;
    }

    function setRunning(on: boolean) {
      if (on === running) return;
      running = on;
      if (on) {
        last = 0;
        raf = requestAnimationFrame(frame);
      } else cancelAnimationFrame(raf);
    }
    const update = () => setRunning(visible && !document.hidden);

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      update();
    });
    document.addEventListener("visibilitychange", update);

    // começa depois do carregamento (o topo pinta primeiro)
    let idle = 0;
    const start = () => {
      resize();
      io.observe(canvas);
      nextLaunch = performance.now() + 250;
    };
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const boot = () => (ric ? (idle = ric(start, { timeout: 1500 })) : (idle = window.setTimeout(start, 300)));
    if (document.readyState === "complete") boot();
    else window.addEventListener("load", boot, { once: true });

    return () => {
      setRunning(false);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("load", boot);
      window.clearTimeout(idle);
      (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(idle);
    };
  }, [x0, x1, y0, y1, every]);

  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
