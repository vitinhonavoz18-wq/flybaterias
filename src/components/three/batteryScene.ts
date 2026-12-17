/**
 * Cena 3D da bateria (Three.js puro — sem frameworks extras, para manter
 * o pacote leve). Modelada com proporções reais de uma bateria automotiva
 * 60Ah (242 x 175 x 175 mm), no padrão das baterias de linha (referência:
 * modelo aprovado pela FlyBaterias): caixa preta fosca, laterais curtas com
 * grade estrutural, tampa em dois níveis com rótulo na parte de cima, polos
 * em nichos nos cantos traseiros e alça de tecido. Usada:
 *  - no topo do site (rotação por mouse/toque);
 *  - no laboratório de renderização, para gerar as imagens estáticas (fallback).
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type BatteryVariant = "hero" | "car" | "efb" | "agm" | "heavy" | "moto";

type VariantSpec = {
  L: number; // comprimento (x)
  W: number; // largura (z)
  H: number; // altura (y)
  caseColor: string;
  lidColor: string;
  accent: string;
  label: string;
  tech: string;
};

const SPECS: Record<BatteryVariant, VariantSpec> = {
  hero: { L: 2.42, W: 1.75, H: 1.75, caseColor: "#121317", lidColor: "#0f1013", accent: "#FFD000", label: "12V", tech: "AUTOMOTIVA" },
  car: { L: 2.42, W: 1.75, H: 1.75, caseColor: "#121317", lidColor: "#0f1013", accent: "#FFD000", label: "12V", tech: "CONVENCIONAL" },
  efb: { L: 2.42, W: 1.75, H: 1.75, caseColor: "#e9edf3", lidColor: "#0b2a66", accent: "#FFD000", label: "12V", tech: "EFB · START-STOP" },
  agm: { L: 2.42, W: 1.75, H: 1.75, caseColor: "#0b0c0e", lidColor: "#0b0c0e", accent: "#FFD000", label: "12V", tech: "AGM · START-STOP" },
  heavy: { L: 3.3, W: 1.73, H: 2.2, caseColor: "#121317", lidColor: "#0f1013", accent: "#FFD000", label: "12V", tech: "HEAVY DUTY" },
  moto: { L: 1.5, W: 0.87, H: 1.45, caseColor: "#121317", lidColor: "#0f1013", accent: "#FFD000", label: "12V", tech: "MOTO" },
};

/** Logomarca aplicada no rótulo (versão para fundo claro). */
const LABEL_LOGO_SRC = "/brand/flybaterias-logo.webp";

export type HotspotDef = { id: string; pos: THREE.Vector3; normal: THREE.Vector3 };

export type SceneOptions = {
  variant?: BatteryVariant;
  interactive?: boolean;
  autoRotate?: boolean;
  /** Ângulo inicial (radianos) — usado nas imagens estáticas. */
  angle?: number;
  tilt?: number;
  entrance?: boolean;
  hotspotEls?: Map<string, HTMLElement>;
  onReady?: () => void;
  onFirstInteraction?: () => void;
  maxDpr?: number;
  /** Desktop: a bateria acompanha o cursor (leve inclinação) e a luz principal segue o mouse. */
  followPointer?: boolean;
};

/* ---------- rótulo superior (desenhado em canvas) ---------- */
const FONT = "'Archivo Variable', 'Arial Black', Arial, sans-serif";

/** Gerador pseudoaleatório com semente: o rótulo sai idêntico em toda renderização. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function drawLabel(c: HTMLCanvasElement, spec: VariantSpec, logo: HTMLImageElement | null) {
  const g = c.getContext("2d")!;
  const { width: w, height: h } = c;
  const band = h * 0.79; // início da faixa inferior
  g.clearRect(0, 0, w, h);

  // fundo azul com leve gradiente
  const blue = g.createLinearGradient(0, 0, w * 0.45, h);
  blue.addColorStop(0, "#1f7bff");
  blue.addColorStop(0.55, "#0a55d6");
  blue.addColorStop(1, "#0040b0");
  g.fillStyle = blue;
  g.fillRect(0, 0, w, h);

  // malha tecnológica (linhas finas e nós) sobre o azul
  const rnd = seeded(7);
  const pts = Array.from({ length: 26 }, () => [rnd() * w * 0.42, rnd() * band] as const);
  g.lineWidth = 1.5;
  g.strokeStyle = "rgba(190,225,255,0.22)";
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dx = pts[i][0] - pts[j][0];
      const dy = pts[i][1] - pts[j][1];
      if (dx * dx + dy * dy < (w * 0.11) ** 2) {
        g.beginPath();
        g.moveTo(pts[i][0], pts[i][1]);
        g.lineTo(pts[j][0], pts[j][1]);
        g.stroke();
      }
    }
  }
  g.fillStyle = "rgba(210,235,255,0.5)";
  for (const [x, y] of pts) {
    g.beginPath();
    g.arc(x, y, 3, 0, Math.PI * 2);
    g.fill();
  }

  // faixa inferior azul-marinho (lado esquerdo)
  g.fillStyle = "#06235f";
  g.fillRect(0, band, w * 0.4, h - band);

  // área clara em curva (onde fica a marca)
  const white = g.createRadialGradient(w * 0.72, h * 0.35, h * 0.05, w * 0.72, h * 0.35, w * 0.5);
  white.addColorStop(0, "#ffffff");
  white.addColorStop(1, "#ece9e0");
  g.fillStyle = white;
  g.beginPath();
  g.moveTo(w * 0.47, 0);
  g.bezierCurveTo(w * 0.34, h * 0.22, w * 0.33, h * 0.62, w * 0.39, band + 2);
  g.lineTo(w, band + 2);
  g.lineTo(w, 0);
  g.closePath();
  g.fill();

  // faixa amarela inferior
  const yel = g.createLinearGradient(0, band, 0, h);
  yel.addColorStop(0, spec.accent);
  yel.addColorStop(1, "#f2b600");
  g.fillStyle = yel;
  g.beginPath();
  g.moveTo(w * 0.39, band);
  g.lineTo(w, band);
  g.lineTo(w, h);
  g.lineTo(w * 0.375, h);
  g.quadraticCurveTo(w * 0.372, band + (h - band) * 0.4, w * 0.39, band);
  g.closePath();
  g.fill();

  // tipografia do lado azul
  const ls = (v: string) => {
    if ("letterSpacing" in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = v;
  };
  g.textBaseline = "alphabetic";
  g.fillStyle = "#ffffff";
  ls("0px");
  g.font = `900 ${Math.round(h * 0.2)}px ${FONT}`;
  g.fillText(spec.label, w * 0.04, h * 0.25);
  ls("3px");
  g.font = `800 ${Math.round(h * 0.052)}px ${FONT}`;
  g.fillText("BATERIA", w * 0.045, h * 0.34);
  g.fillStyle = spec.accent;
  g.fillText(spec.tech, w * 0.045, h * 0.41);
  ls("0px");

  // linhas de texto miúdo (como num rótulo real)
  const lines = (x: number, y: number, cols: number, rows: number, cw: number, color: string, seed: number) => {
    const r = seeded(seed);
    g.fillStyle = color;
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      for (let k = 0; k < rows; k++) {
        const len = cw * (0.55 + r() * 0.45);
        g.fillRect(x + cIdx * cw * 1.18, y + k * h * 0.028, len, h * 0.011);
      }
    }
  };
  lines(w * 0.045, h * 0.55, 1, 6, w * 0.2, "rgba(255,255,255,0.55)", 3);
  lines(w * 0.03, band + h * 0.045, 2, 5, w * 0.15, "rgba(255,255,255,0.45)", 11);
  lines(w * 0.43, band + h * 0.045, 4, 5, w * 0.12, "rgba(10,20,40,0.55)", 23);

  // pictogramas de segurança
  for (let i = 0; i < 5; i++) {
    const r = h * 0.026;
    const x = w * 0.045 + i * r * 2.7 + r;
    const y = h * 0.47;
    g.strokeStyle = "rgba(255,255,255,0.8)";
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.fillRect(x - 1.5, y - r * 0.55, 3, r * 1.1);
  }

  // marca FlyBaterias na área clara
  const cx = w * 0.69;
  const cy = h * 0.39;
  if (logo && logo.naturalWidth > 0) {
    const lw = w * 0.44;
    const lh = (lw * logo.naturalHeight) / logo.naturalWidth;
    g.drawImage(logo, cx - lw / 2, cy - lh / 2, lw, lh);
  } else {
    g.fillStyle = "#0a1f5c";
    g.textAlign = "center";
    g.font = `italic 900 ${Math.round(h * 0.17)}px ${FONT}`;
    g.fillText("FlyBaterias", cx, cy + h * 0.06);
    g.textAlign = "start";
  }

  // brilho de verniz (leve reflexo diagonal)
  const gloss = g.createLinearGradient(0, 0, w, h);
  gloss.addColorStop(0, "rgba(255,255,255,0)");
  gloss.addColorStop(0.48, "rgba(255,255,255,0)");
  gloss.addColorStop(0.5, "rgba(255,255,255,0.08)");
  gloss.addColorStop(0.56, "rgba(255,255,255,0)");
  g.fillStyle = gloss;
  g.fillRect(0, 0, w, h);
}

function makeLabelTexture(spec: VariantSpec, aspect: number) {
  const w = 1280;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = Math.round(w / aspect);
  drawLabel(c, spec, null);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const update = (logo: HTMLImageElement) => {
    drawLabel(c, spec, logo);
    tex.needsUpdate = true;
  };
  return { tex, update };
}

/** Trama da alça de tecido (listras diagonais). */
function makeStrapTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#15171b";
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = "#262a31";
  g.lineWidth = 3;
  for (let i = -64; i < 128; i += 8) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 64, 64);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 14);
  return t;
}

function makeShadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, "rgba(0,0,0,0.85)");
  grd.addColorStop(0.45, "rgba(0,0,0,0.45)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/* ---------- modelo ---------- */
function buildBattery(spec: VariantSpec) {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(o: T) => (disposables.push(o), o);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  /** Une várias peças iguais em uma só malha (menos chamadas de desenho = mais leve). */
  const merged = (parts: { geo: THREE.BufferGeometry; x: number; y: number; z: number }[]) => {
    const geos = parts.map((p) => p.geo.clone().translate(p.x, p.y, p.z));
    const out = mergeGeometries(geos)!;
    geos.forEach((g) => g.dispose());
    parts.forEach((p) => p.geo.dispose());
    return track(out);
  };

  const { L, W, H } = spec;
  const k = Math.min(1, L / 2.42) * 0.5 + 0.5; // escala dos detalhes
  const baseH = H * 0.06;
  const caseH = H * 0.82;
  const lipH = H * 0.026;
  const lidH = H * 0.07;
  const lidTop = caseH + lipH + lidH;
  const raiseH = H * 0.055;
  const topY = lidTop + raiseH;
  const r = Math.min(L, W) * 0.028;

  const caseMat = track(
    new THREE.MeshPhysicalMaterial({ color: spec.caseColor, roughness: 0.62, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.55 })
  );
  const lidMat = track(
    new THREE.MeshPhysicalMaterial({ color: spec.lidColor, roughness: 0.55, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.45 })
  );
  const leadMat = track(new THREE.MeshStandardMaterial({ color: "#c9ccd2", roughness: 0.38, metalness: 0.9 }));
  const plasticDark = track(new THREE.MeshStandardMaterial({ color: "#08090b", roughness: 0.6 }));
  const redMat = track(new THREE.MeshStandardMaterial({ color: "#d62828", roughness: 0.45 }));
  const blueMat = track(new THREE.MeshStandardMaterial({ color: "#1d4fd6", roughness: 0.45 }));
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({ color: spec.accent, roughness: 0.15, clearcoat: 1, emissive: spec.accent, emissiveIntensity: 0.25 })
  );

  // base com aba de fixação (mais larga nas laterais compridas)
  add(track(new RoundedBoxGeometry(L + 0.04, baseH, W + 0.14, 3, 0.025)), caseMat, 0, baseH / 2, 0);

  // reforços triangulares sobre a aba
  const gussets: { geo: THREE.BufferGeometry; x: number; y: number; z: number }[] = [];
  for (const sz of [-1, 1]) {
    for (const fx of [-0.33, 0, 0.33]) {
      gussets.push({ geo: new RoundedBoxGeometry(0.08 * k, H * 0.09, 0.06, 2, 0.015), x: fx * L, y: baseH + H * 0.04, z: sz * (W / 2 + 0.03) });
    }
  }
  add(merged(gussets), caseMat);

  // corpo
  add(track(new RoundedBoxGeometry(L, caseH - baseH * 0.5, W, 5, r)), caseMat, 0, baseH * 0.5 + (caseH - baseH * 0.5) / 2, 0);

  // laterais compridas: frisos horizontais (painel liso entre eles)
  const bands: { geo: THREE.BufferGeometry; x: number; y: number; z: number }[] = [];
  for (const sz of [-1, 1]) {
    bands.push({ geo: new RoundedBoxGeometry(L - 0.03, H * 0.035, 0.03, 2, 0.01), x: 0, y: caseH - H * 0.05, z: sz * (W / 2 + 0.01) });
    bands.push({ geo: new RoundedBoxGeometry(L - 0.03, H * 0.03, 0.03, 2, 0.01), x: 0, y: baseH + H * 0.15, z: sz * (W / 2 + 0.01) });
  }
  add(merged(bands), caseMat);

  // laterais curtas: grade estrutural (nervuras verticais e horizontais)
  const grid: { geo: THREE.BufferGeometry; x: number; y: number; z: number }[] = [];
  const gy0 = baseH + H * 0.05;
  const gy1 = caseH - H * 0.08;
  const gH = gy1 - gy0;
  const gW = W * 0.84;
  const vCount = Math.max(4, Math.round(W / 0.26));
  for (const sx of [-1, 1]) {
    const x = sx * (L / 2 + 0.016);
    for (let i = 0; i < vCount; i++) {
      const z = -gW / 2 + (gW * i) / (vCount - 1);
      grid.push({ geo: new RoundedBoxGeometry(0.035, gH, 0.03, 2, 0.01), x, y: gy0 + gH / 2, z });
    }
    for (let j = 0; j < 4; j++) {
      const y = gy0 + gH * (0.12 + (0.76 * j) / 3);
      grid.push({ geo: new RoundedBoxGeometry(0.04, 0.03, gW + 0.04, 2, 0.01), x, y, z: 0 });
    }
  }
  add(merged(grid), caseMat);

  // tampa: dupla borda saliente + corpo da tampa
  add(track(new RoundedBoxGeometry(L + 0.08, lipH, W + 0.08, 3, 0.012)), lidMat, 0, caseH + lipH / 2, 0);
  add(track(new RoundedBoxGeometry(L + 0.04, lidH, W + 0.04, 4, r)), lidMat, 0, caseH + lipH + lidH / 2, 0);
  add(track(new RoundedBoxGeometry(L + 0.065, H * 0.018, W + 0.065, 2, 0.008)), lidMat, 0, caseH + lipH + lidH * 0.55, 0);

  // nível superior da tampa, com nichos para os polos nos cantos traseiros
  const pocketL = L * 0.2;
  const pocketW = W * 0.34;
  const frontZ0 = -W / 2 + pocketW + 0.02;
  const frontD = W / 2 - 0.02 - frontZ0;
  const frontZ = frontZ0 + frontD / 2;
  add(track(new RoundedBoxGeometry(L - 0.04, raiseH, frontD, 4, 0.03)), lidMat, 0, lidTop + raiseH / 2, frontZ);
  const backL = L - 2 * pocketL - 0.1;
  const backD = frontZ0 - (-W / 2 + 0.02) + 0.04;
  const backZ = -W / 2 + 0.02 + backD / 2;
  add(track(new RoundedBoxGeometry(backL, raiseH, backD, 4, 0.03)), lidMat, 0, lidTop + raiseH / 2, backZ);

  // indicador de carga ("olho") e tampões de respiro
  add(track(new THREE.CylinderGeometry(0.055 * k, 0.055 * k, 0.02, 28)), eyeMat, 0, topY + 0.008, backZ - backD * 0.12);
  const ventGeo = track(new THREE.CylinderGeometry(0.04 * k, 0.04 * k, 0.03, 20));
  for (const sx of [-1, 1]) {
    const v = add(ventGeo, plasticDark, sx * ((L - 0.04) / 2 + 0.008), lidTop + raiseH / 2, frontZ - frontD * 0.25);
    v.rotation.z = Math.PI / 2;
  }

  // polos nos nichos
  const tx = L / 2 - pocketL / 2 - 0.03;
  const tz = -W / 2 + pocketW / 2 + 0.02;
  const collarGeo = track(new THREE.CylinderGeometry(0.13 * k, 0.14 * k, 0.04, 32));
  const postGeo = track(new THREE.CylinderGeometry(0.068 * k, 0.085 * k, 0.17 * k, 32));
  const ringGeo = track(new THREE.TorusGeometry(0.12 * k, 0.016 * k, 10, 40));
  const terminals: THREE.Vector3[] = [];
  for (const [i, sx] of [-1, 1].entries()) {
    add(collarGeo, plasticDark, sx * tx, lidTop + 0.02, tz);
    add(postGeo, leadMat, sx * tx, lidTop + 0.04 + 0.085 * k, tz);
    const ring = add(ringGeo, i === 1 ? redMat : blueMat, sx * tx, lidTop + 0.04, tz);
    ring.rotation.x = Math.PI / 2;
    terminals.push(new THREE.Vector3(sx * tx, lidTop + 0.04 + 0.17 * k, tz));
  }

  // símbolos + e − no piso dos nichos
  const barGeo = track(new THREE.BoxGeometry(0.11 * k, 0.01, 0.026 * k));
  const symX = tx - pocketL * 0.32;
  const symZ = tz + pocketW * 0.3;
  add(barGeo, redMat, symX, lidTop + 0.005, symZ);
  add(barGeo, redMat, symX, lidTop + 0.005, symZ).rotation.y = Math.PI / 2;
  add(barGeo, blueMat, -symX, lidTop + 0.005, symZ);

  // rótulo na parte de cima (lido de frente para a bateria)
  const labelW = L - 0.14;
  const labelD = frontD - 0.09;
  const label = makeLabelTexture(spec, labelW / labelD);
  track(label.tex);
  // leve emissão com a própria arte: cores vivas mesmo com a luz azulada da cena
  const labelMat = track(
    new THREE.MeshPhysicalMaterial({
      map: label.tex,
      emissive: "#ffffff",
      emissiveMap: label.tex,
      emissiveIntensity: 0.3,
      roughness: 0.55,
      clearcoat: 0.3,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.3,
    })
  );
  const labelMesh = add(track(new THREE.PlaneGeometry(labelW, labelD)), labelMat, 0, topY + 0.002, frontZ);
  labelMesh.rotation.x = -Math.PI / 2;

  // alça de tecido rebatida sobre a lateral curta esquerda
  const strapTex = track(makeStrapTexture());
  const strapMat = track(new THREE.MeshStandardMaterial({ map: strapTex, roughness: 0.85, side: THREE.DoubleSide }));
  const sxL = -L / 2;
  const off = 0.07;
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(sxL - 0.03, caseH + lipH * 0.5, -W * 0.4),
    new THREE.Vector3(sxL - off, caseH * 0.78, -W * 0.36),
    new THREE.Vector3(sxL - off, caseH * 0.58, -W * 0.16),
    new THREE.Vector3(sxL - off, caseH * 0.55, 0),
    new THREE.Vector3(sxL - off, caseH * 0.58, W * 0.16),
    new THREE.Vector3(sxL - off, caseH * 0.78, W * 0.36),
    new THREE.Vector3(sxL - 0.03, caseH + lipH * 0.5, W * 0.4),
  ]);
  const strapGeo = track(new THREE.TubeGeometry(path, 80, 1, 4, false));
  // achata o tubo de seção quadrada em uma fita (largo no plano da lateral, fino para fora)
  {
    const pos = strapGeo.attributes.position as THREE.BufferAttribute;
    const tmpP = new THREE.Vector3();
    const n = 80;
    for (let s = 0; s <= n; s++) {
      path.getPointAt(s / n, tmpP);
      for (let v = 0; v <= 4; v++) {
        const idx = s * 5 + v;
        // radial unitário → x (para fora da lateral) fino, resto no plano y/z largo
        const ang = (v / 4) * Math.PI * 2 + Math.PI / 4;
        const out = Math.cos(ang) * 0.012;
        const side = Math.sin(ang) * 0.085 * k;
        const tan = path.getTangentAt(s / n);
        const across = new THREE.Vector3(1, 0, 0).cross(tan).normalize();
        pos.setXYZ(idx, tmpP.x + out, tmpP.y + across.y * side, tmpP.z + across.z * side);
      }
    }
    pos.needsUpdate = true;
    strapGeo.computeVertexNormals();
  }
  add(strapGeo, strapMat);
  const pivotGeo = track(new THREE.CylinderGeometry(0.035 * k, 0.035 * k, 0.05, 20));
  for (const sz of [-1, 1]) {
    const p = add(pivotGeo, plasticDark, sxL - 0.03, caseH + lipH * 0.5, sz * W * 0.4);
    p.rotation.z = Math.PI / 2;
  }

  // centraliza o modelo
  group.position.y = -H / 2;

  const hotspots: HotspotDef[] = [
    { id: "polos", pos: terminals[1].clone(), normal: new THREE.Vector3(0, 1, 0.2) },
    { id: "tampa", pos: new THREE.Vector3(-L * 0.18, topY + 0.01, backZ), normal: new THREE.Vector3(0, 1, 0.3) },
    { id: "rotulo", pos: new THREE.Vector3(L * 0.1, topY + 0.01, frontZ), normal: new THREE.Vector3(0, 1, 0.2) },
    { id: "caixa", pos: new THREE.Vector3(L / 2 + 0.03, caseH * 0.45, 0), normal: new THREE.Vector3(1, 0, 0) },
  ];
  hotspots.forEach((h) => (h.pos.y -= H / 2));

  return {
    group,
    hotspots,
    size: { L, W, H },
    setLogo: label.update,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/* ---------- cena ---------- */
export function createBatteryScene(canvas: HTMLCanvasElement, opts: SceneOptions = {}) {
  const variant = opts.variant ?? "hero";
  const spec = SPECS[variant];
  const reduceMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  const maxDpr = opts.maxDpr ?? (window.innerWidth < 768 ? 1.5 : 1.75);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);

  // iluminação cinematográfica: chave branca, recorte azul, preenchimento amarelo
  const key = new THREE.DirectionalLight("#ffffff", 2.2);
  key.position.set(-4, 6, 6);
  const rim = new THREE.DirectionalLight("#2f74ff", 5.5);
  rim.position.set(5, 3, -5);
  const rim2 = new THREE.DirectionalLight("#4d8bff", 2.5);
  rim2.position.set(-6, 2, -4);
  const fill = new THREE.PointLight("#ffd000", 4, 12, 1.6);
  fill.position.set(-3.6, -1.2, 3.4);
  scene.add(key, rim, rim2, fill, new THREE.AmbientLight("#9fb6ff", 0.25));

  // luz de destaque que acompanha o cursor (iluminação dinâmica)
  const spot = new THREE.PointLight("#ffffff", 0, 14, 1.8);
  spot.position.set(0, 2.4, 4.2);
  scene.add(spot);

  const pivot = new THREE.Group();
  scene.add(pivot);
  const model = buildBattery(spec);
  pivot.add(model.group);

  // logomarca do rótulo: aplica quando carregar (o 1º quadro "pronto" já sai com ela)
  let labelReady = false;
  const logo = new Image();
  logo.decoding = "async";
  const labelTimer = window.setTimeout(() => (labelReady = true), 1500);
  logo.onload = () => {
    model.setLogo(logo);
    labelReady = true;
    window.clearTimeout(labelTimer);
  };
  logo.onerror = () => {
    labelReady = true;
    window.clearTimeout(labelTimer);
  };
  logo.src = LABEL_LOGO_SRC;

  // sombra de contato
  const shadowTex = makeShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.7 });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(spec.L * 1.7, spec.W * 2.0, 1);
  shadow.position.y = -spec.H / 2 - 0.005;
  scene.add(shadow);

  // enquadramento automático pela esfera envolvente
  const radius = Math.sqrt(spec.L ** 2 + spec.W ** 2 + spec.H ** 2) / 2;
  const target = new THREE.Vector3(0, 0, 0);
  function frame(width: number, height: number) {
    const aspect = width / Math.max(1, height);
    camera.aspect = aspect;
    const vFov = (camera.fov * Math.PI) / 180;
    const fitH = radius / Math.sin(vFov / 2);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitW = radius / Math.sin(hFov / 2);
    const dist = Math.max(fitH, fitW) * 1.04;
    camera.position.set(0, dist * 0.42, dist * 0.907); // mais alta: o rótulo fica na parte de cima
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }

  function resize() {
    const parent = canvas.parentElement;
    const w = parent?.clientWidth || canvas.clientWidth || 600;
    const h = parent?.clientHeight || canvas.clientHeight || 400;
    renderer.setSize(w, h, false);
    frame(w, h);
  }
  resize();

  // estado de rotação
  let rotY = opts.angle ?? -0.55;
  let tilt = opts.tilt ?? 0;
  let velY = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastInteraction = -10_000;
  let interacted = false;
  const autoRotate = (opts.autoRotate ?? true) && !reduceMotion;
  let autoSpeed = 0; // acelera suavemente ao retomar a rotação automática
  // cursor normalizado (-1..1) em relação ao centro do canvas e respostas suavizadas
  const follow = !!opts.followPointer && !reduceMotion;
  const ptr = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };
  let spotK = 0;
  const entranceStart = performance.now();
  const doEntrance = (opts.entrance ?? true) && !reduceMotion;

  let dragType = "mouse";
  const onDown = (e: PointerEvent) => {
    dragging = true;
    dragType = e.pointerType;
    lastX = e.clientX;
    lastY = e.clientY;
    velY = 0;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = "grabbing";
    if (!interacted) {
      interacted = true;
      opts.onFirstInteraction?.();
    }
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    velY = dx * 0.0085;
    rotY += velY;
    // no toque, o gesto vertical é da rolagem da página: só o mouse inclina
    if (dragType === "mouse") tilt = THREE.MathUtils.clamp(tilt + dy * 0.004, -0.35, 0.45);
    lastInteraction = performance.now();
  };
  const onUp = (e: PointerEvent) => {
    dragging = false;
    lastInteraction = performance.now();
    canvas.style.cursor = "grab";
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") rotY -= 0.25;
    else if (e.key === "ArrowRight") rotY += 0.25;
    else return;
    e.preventDefault();
    lastInteraction = performance.now();
  };
  const onHover = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const r = canvas.getBoundingClientRect();
    ptr.x = THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1.5, 1.5);
    ptr.y = THREE.MathUtils.clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1.5, 1.5);
  };
  const onLeave = () => {
    ptr.x = 0;
    ptr.y = 0;
  };
  if (follow) {
    window.addEventListener("pointermove", onHover, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
  }
  if (opts.interactive) {
    canvas.style.cursor = "grab";
    canvas.style.touchAction = "pan-y"; // rolagem vertical continua funcionando no celular
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("keydown", onKey);
  }

  const tmp = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  function updateHotspots() {
    const els = opts.hotspotEls;
    if (!els || els.size === 0) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    pivot.updateMatrixWorld();
    for (const hs of model.hotspots) {
      const el = els.get(hs.id);
      if (!el) continue;
      tmp.copy(hs.pos).applyMatrix4(pivot.matrixWorld);
      nrm.copy(hs.normal).normalize().transformDirection(pivot.matrixWorld);
      camDir.copy(camera.position).sub(tmp).normalize();
      const facing = nrm.dot(camDir);
      tmp.project(camera);
      const x = (tmp.x * 0.5 + 0.5) * w;
      const y = (-tmp.y * 0.5 + 0.5) * h;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.dataset.visible = facing > 0.12 && entranceDone ? "true" : "false";
    }
  }

  let entranceDone = !doEntrance;
  let raf = 0;
  let active = true;
  let last = performance.now();
  let readyCalled = false;

  function tick(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    let entranceK = 1;
    if (doEntrance && !entranceDone) {
      const t = Math.min(1, (now - entranceStart) / 1500);
      entranceK = 1 - Math.pow(1 - t, 3);
      if (t >= 1) entranceDone = true;
    }

    if (!dragging) {
      if (Math.abs(velY) > 0.0001) {
        rotY += velY;
        velY *= 0.92;
      }
      const idle = now - lastInteraction > 2600;
      autoSpeed += ((autoRotate && idle ? 0.3 : 0) - autoSpeed) * Math.min(1, dt * 1.5);
      rotY += dt * autoSpeed;
      tilt += (0.0 - tilt) * Math.min(1, dt * 1.2) * (now - lastInteraction > 2600 ? 1 : 0);
    }

    // inclinação e luz acompanham o cursor com amortecimento (sem saltos)
    if (follow) {
      const k = Math.min(1, dt * 3.2);
      lean.x += (ptr.x - lean.x) * k;
      lean.y += (ptr.y - lean.y) * k;
      spotK += ((ptr.x || ptr.y ? 1 : 0.35) - spotK) * Math.min(1, dt * 2);
      spot.position.set(lean.x * 4.5, 2.6 - lean.y * 2.2, 4.2);
      spot.intensity = 9 * spotK;
    }
    pivot.rotation.y = rotY - (1 - entranceK) * 1.6 + lean.x * 0.22;
    pivot.rotation.x = tilt + lean.y * 0.08;
    pivot.position.y = -(1 - entranceK) * 0.8;
    const s = 0.82 + 0.18 * entranceK;
    pivot.scale.setScalar(s);
    shadowMat.opacity = 0.7 * entranceK;

    renderer.render(scene, camera);
    updateHotspots();
    if (!readyCalled && labelReady) {
      readyCalled = true;
      opts.onReady?.();
    }
    if (active) raf = requestAnimationFrame(tick);
  }

  function start() {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }
  start();

  const ro = new ResizeObserver(() => resize());
  if (canvas.parentElement) ro.observe(canvas.parentElement);

  return {
    setActive(v: boolean) {
      active = v;
      if (v) start();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    renderOnce() {
      renderer.render(scene, camera);
    },
    dispose() {
      active = false;
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(labelTimer);
      logo.onload = logo.onerror = null;
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("keydown", onKey);
      window.removeEventListener("pointermove", onHover);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      model.dispose();
      shadowTex.dispose();
      shadowMat.dispose();
      shadow.geometry.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

export type BatteryScene = ReturnType<typeof createBatteryScene>;
