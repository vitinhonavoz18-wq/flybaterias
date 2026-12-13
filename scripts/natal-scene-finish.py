"""
Segunda etapa do cenário de Natal (depois de scripts/natal-scene.py):
  1. tira o "véu" embaçado que sobrou onde os fogos estáticos foram apagados
     (subtrai só a luz de baixa frequência, mantendo prédios e estrelas);
  2. devolve grão e estrelas às áreas lisas retocadas do céu;
  3. suaviza a emenda vertical onde o skyline começa;
  4. estende a cena para baixo com um reflexo de asfalto molhado
     (assim carros, bateria e presentes não ficam "cortados" na borda),
     terminando no azul-marinho da marca;
  5. aplica nitidez leve.

Uso:
  python3 scripts/natal-scene.py  assets-src/hero/natal/referencia-natal.webp /tmp/plate.png
  python3 scripts/natal-scene-finish.py /tmp/plate.png public/hero/natal
Gera cena-desktop (recorte x 380-1672, 1292x762) e cena-mobile
(recorte x 690-1590 / y 40-700, 900x660) em AVIF e WebP.
"""
import sys, os, numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import gaussian_filter

SRC, OUTDIR = sys.argv[1], sys.argv[2]
a = np.asarray(Image.open(SRC).convert('RGB').crop((0, 0, 1672, 562))).astype(np.float32)
H, W, _ = a.shape
yy, xx = np.mgrid[0:H, 0:W]

# 1) véu dos fogos apagados
for cx, cy, r in [(1000, 148, 135), (1322, 136, 140)]:
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / r
    soft = np.clip((1.15 - d) / 0.35, 0, 1)
    L = np.stack([gaussian_filter(a[..., c], 18) for c in range(3)], -1)
    w = (d >= 1).astype(np.float32)
    num = np.stack([gaussian_filter(a[..., c] * w, 55) for c in range(3)], -1)
    E = num / (gaussian_filter(w, 55)[..., None] + 1e-6)
    a = np.clip(a - np.clip(L - E, 0, None) * soft[..., None], 0, 255)

# 2) grão + estrelas nas áreas lisas do céu
rng = np.random.default_rng(7)
g = a.mean(-1)
loc = gaussian_filter(g, 3)
var = gaussian_filter((g - loc) ** 2, 4)
smooth = gaussian_filter(((var < 6) * (yy < 330) * (g < 120)).astype(np.float32), 4)
a += (rng.normal(0, 3.2, (H, W)).astype(np.float32) * smooth)[..., None]
stars = gaussian_filter((rng.random((H, W)) > 0.9975).astype(np.float32), 0.6) * rng.uniform(120, 320, (H, W))
a += (stars * smooth)[..., None] * np.array([0.9, 0.95, 1.0])
a = np.clip(a, 0, 255)

# 3) emenda do skyline (x≈895)
x0, x1, y0, y1 = 870, 1010, 170, 420
ref = a[y0:y1, 820:868].mean(axis=1)
ramp = np.clip((np.arange(x0, x1) - x0) / (x1 - x0), 0, 1) ** 1.3
t = np.arange(y1 - y0)
vy = np.clip(np.minimum(t / 25, (y1 - y0 - t) / 40), 0, 1)
for i, y in enumerate(range(y0, y1)):
    k = (1 - ramp) * vy[i]
    a[y, x0:x1] = a[y, x0:x1] * (1 - k[:, None]) + (ref[i][None, :] * 0.85 + a[y, x0:x1] * 0.15) * k[:, None]

# 4) reflexo no chão molhado
R = 200
navy = np.array([6, 20, 47], np.float32)
band = Image.fromarray(a[H - R:H][::-1].astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6))
refl = np.asarray(band).astype(np.float32)
streak = np.asarray(band.resize((W, R // 6), Image.BILINEAR).resize((W, R), Image.BICUBIC)).astype(np.float32)
refl = refl * 0.5 + streak * 0.5
tt = np.linspace(0, 1, R)[:, None, None]
k = 0.42 * (1 - tt) ** 1.6
refl = refl * k + navy * (1 - k)
full = np.concatenate([a, refl], axis=0)
for i in range(6):
    w = (6 - i) / 6 * 0.5
    full[H - 3 + i] = full[H - 3 + i] * (1 - w) + full[H - 8] * w * 0.6 + navy * w * 0.4
img = Image.fromarray(np.clip(full, 0, 255).astype(np.uint8))
img = img.filter(ImageFilter.UnsharpMask(radius=1.4, percent=55, threshold=2))

# 5) exporta
os.makedirs(OUTDIR, exist_ok=True)
# Recortes SEM corte da bateria: a borda direita fica nos presentes (margem
# natural à direita da bateria) e a imagem é exibida inteira no site (sem
# object-fit: cover), só com as bordas esquerda/superior esfumadas no fundo.
for name, box in [("cena-desktop", (380, 0, 1672, 762)), ("cena-mobile", (690, 40, 1590, 700))]:
    c = img.crop(box)
    c.save(os.path.join(OUTDIR, name + ".webp"), "WEBP", quality=76, method=6)
    c.save(os.path.join(OUTDIR, name + ".avif"), "AVIF", quality=60)
print("ok")
