"""
Gera as imagens do topo de Natal a partir da ARTE OFICIAL
(assets-src/hero/natal/banner-natal.webp, 1774x887):

  banner-1774 / banner-1200   -> desktop e tablet (arte inteira, sem recorte)
  mobile-1226 / mobile-800    -> celular: só o selo dos 5% + árvore + bateria
                                 (os textos da esquerda viram HTML de verdade
                                 no celular, nítidos em qualquer tela)

Para o recorte do celular, apaga as pontas do "Novo" e do "longe!" que
encostam no selo (preenchimento suave com o fundo ao redor).

Uso: python3 scripts/natal-banner.py assets-src/hero/natal/banner-natal.webp public/hero/natal
"""
import sys, os, numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
art = Image.open(SRC).convert("RGB")
assert art.size == (1774, 887), art.size


def save(img, name):
    img.save(os.path.join(OUT, name + ".avif"), "AVIF", quality=72)
    img.save(os.path.join(OUT, name + ".webp"), "WEBP", quality=84, method=6)


# ---- desktop/tablet: a arte inteira
save(art, "banner-1774")
save(art.resize((1200, 600), Image.LANCZOS), "banner-1200")

# ---- celular: selo + bateria (x 548..1774, y 95..887)
a = np.asarray(art).astype(np.float32)
H, W, _ = a.shape
yy, xx = np.mgrid[0:H, 0:W]
lum = a.max(-1)
sat_y = (a[..., 0] > 150) & (a[..., 1] > 120) & (a[..., 2] < 120)      # amarelo do "Novo"
white = (a.min(-1) > 150)                                               # branco do "!"
mask = np.zeros((H, W), bool)
mask |= ((xx >= 548) & (xx <= 636) & (yy >= 384) & (yy <= 470)) & (sat_y | white | (lum > 90))
mask |= ((xx >= 548) & (xx <= 586) & (yy >= 506) & (yy <= 568)) & (white | (lum > 120))
# ponta da faixa amarela "Especial de Fim de Ano" (só tons amarelos: o gorro vermelho/branco fica)
yellowish = (a[..., 0] > 90) & (a[..., 1] > 70) & (a[..., 2] < a[..., 1] * 0.75)
mask |= ((xx >= 540) & (xx <= 600) & (yy >= 110) & (yy <= 262)) & yellowish
mask = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0


def fill(img, m):
    levels = [(img * (~m)[..., None], (~m).astype(np.float32))]
    while min(levels[-1][1].shape) > 4:
        c, w = levels[-1]
        h2, w2 = c.shape[0] // 2 * 2, c.shape[1] // 2 * 2
        c = c[:h2, :w2]; w = w[:h2, :w2]
        c = c[0::2, 0::2] + c[1::2, 0::2] + c[0::2, 1::2] + c[1::2, 1::2]
        w = w[0::2, 0::2] + w[1::2, 0::2] + w[0::2, 1::2] + w[1::2, 1::2]
        levels.append((c, w))
    c, w = levels[-1]
    est = c / np.maximum(w, 1e-6)[..., None]
    for c, w in reversed(levels[:-1]):
        up = np.asarray(Image.fromarray(np.clip(est, 0, 255).astype(np.uint8)).resize((c.shape[1], c.shape[0]), Image.BILINEAR)).astype(np.float32)
        val = c / np.maximum(w, 1e-6)[..., None]
        k = np.clip(w, 0, 1)[..., None]
        est = val * k + up * (1 - k)
    return est


box = (500, 90, 680, 620)   # trabalha só na região (mais rápido)
sub = a[box[1]:box[3], box[0]:box[2]]
m = mask[box[1]:box[3], box[0]:box[2]]
f = fill(sub, m)
f = f * 0.85  # o fundo ali é escuro (céu/cidade)
rng = np.random.default_rng(3)
f += rng.normal(0, 2.0, f.shape)
soft = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))).astype(np.float32)[..., None] / 255
soft = np.maximum(soft, m[..., None].astype(np.float32))
a[box[1]:box[3], box[0]:box[2]] = sub * (1 - soft) + f * soft
mob = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).crop((548, 95, 1774, 887))  # 1226x792
save(mob, "mobile-1226")
save(mob.resize((800, 517), Image.LANCZOS), "mobile-800")
print("ok", mob.size)
