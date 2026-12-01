/**
 * Configuração da rede animada do hero.
 * Todas as coordenadas estão no sistema da imagem original (1672 × 941 px),
 * medidas sobre as linhas amarelas que ligam a central FlyBaterias aos estabelecimentos.
 * O SVG usa o mesmo viewBox, então tudo continua alinhado em qualquer tamanho de tela.
 */
export const VIEWBOX = { width: 1672, height: 941 } as const;

export type Point = readonly [number, number];

export interface Route {
  id: string;
  /** Pontos da linha amarela, da central até o estabelecimento */
  points: readonly Point[];
  /** Base do marcador de localização do estabelecimento */
  marker: Point;
  /** Ciclo completo (s): deslocamento do pulso + intervalo até o próximo */
  cycle: number;
  /** Atraso inicial (s): cada estabelecimento recebe em um momento diferente */
  delay: number;
}

export const ROUTES: readonly Route[] = [
  { id: "auto-center", marker: [347, 257], cycle: 3.9, delay: 0.2,
    points: [[682, 386], [666, 355], [643, 320], [602, 276], [556, 246], [505, 236], [450, 236], [392, 247], [352, 257]] },
  { id: "pecas", marker: [955, 170], cycle: 2.9, delay: 1.1,
    points: [[827, 372], [841, 336], [855, 309], [871, 292], [893, 279]] },
  { id: "baterias", marker: [1277, 325], cycle: 3.6, delay: 1.9,
    points: [[889, 474], [906, 450], [927, 430], [960, 407], [993, 390], [1016, 377], [1060, 363], [1127, 355], [1190, 358]] },
  { id: "borracharia", marker: [332, 607], cycle: 3.4, delay: 0.7,
    points: [[651, 495], [629, 483], [571, 494], [516, 519], [466, 554], [428, 595]] },
  { id: "posto", marker: [1172, 690], cycle: 3.7, delay: 2.6,
    points: [[901, 497], [950, 511], [1001, 545], [1049, 590], [1084, 648], [1106, 679], [1140, 688]] },
];

/** Centro da central (ondas de energia) */
export const HUB = { cx: 772, cy: 468, rx: 150 } as const;

/** Indicadores verdes "ativo" das etiquetas originais */
export const ACTIVITY_DOTS: readonly Point[] = [[360, 181], [351, 535], [970, 107], [1291, 247], [1202, 609]];

/** Momento da chegada do pulso dentro do ciclo (fração) e fim do rastro */
export const ARRIVE_AT = 0.62;
export const DRAIN_UNTIL = 0.72;

// ---------------------------------------------------------------------------
// Geometria: curva suave (Catmull-Rom → Bézier cúbica) e comprimento aproximado
// ---------------------------------------------------------------------------
export function toPath(points: readonly Point[]): string {
  const p = points;
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] ?? p2;
    const c1: Point = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Point = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

export function approxLength(points: readonly Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return len;
}

/**
 * Valores de stroke-dashoffset (com pathLength = 1) para um traço de comprimento `dashPx`
 * cuja ponta parte da central (0) e sai além do estabelecimento (1 + margem).
 */
export function dashTimeline(lengthPx: number, dashPx: number, maxDashPx: number) {
  const L = Math.min(dashPx / lengthPx, 0.6);
  const M = Math.min(maxDashPx / lengthPx, 0.6) + 0.02;
  return { dash: `${L.toFixed(4)} 3`, from: +(L + 0.01).toFixed(4), arrive: +(L - 1).toFixed(4), to: +(L - 1 - M).toFixed(4) };
}
