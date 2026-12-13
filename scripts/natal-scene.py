"""
Gera o cenário do topo da campanha de Natal a partir da arte de referência
(assets-src/hero/natal/referencia-natal.webp): remove textos, selo, barras e o
painel desenhados na arte (que no site são HTML de verdade), apaga os fogos
estáticos (no site eles são animados) e reconstrói a lateral da bateria que
o painel cobria.

Uso:
  python3 scripts/natal-scene.py assets-src/hero/natal/referencia-natal.webp /tmp/cena.png
Depois rode a segunda etapa, que tira o embaçado, estende a cena com o reflexo
no chão e exporta os arquivos do site:
  python3 scripts/natal-scene-finish.py /tmp/cena.png public/hero/natal
"""
import sys, numpy as np
from PIL import Image, ImageFilter
SRC = sys.argv[1]; OUT = sys.argv[2]
im = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
H, W, _ = im.shape
mask = np.zeros((H, W), bool)   # True = remover/preencher
def box(x0,y0,x1,y1): mask[y0:y1, x0:x1] = True
box(0,0,1075,88)          # logo + menu
box(1355,6,1610,84)       # botão do cabeçalho
box(1290,0,1355,60)
yy,xx=np.mgrid[0:H,0:W]
for cx,cy,r in [(1000,148,104),(1322,136,108)]:
    mask[(xx-cx)**2+(yy-cy)**2<r*r]=True  # fogos estáticos da arte
box(60,100,560,380)      # textos da esquerda
box(60,380,425,475)
box(425,378,505,414)
box(505,75,900,408)      # selo 5%
box(585,395,800,412)
box(500,380,600,412)
box(60,560,W,H)          # faixas inferiores (descartadas no corte)
box(0,560,60,H)
box(0,0,90,470)
box(420,404,462,428)
reg = im[400:430, 590:700]
yel = (reg[...,0]>70)&(reg[...,0]>=reg[...,1])&(reg[...,1]>reg[...,2])&(reg[...,0]-reg[...,2]>35)
mask[400:430, 590:700] |= yel
# ---- reparo da zona do painel (x 1357-1672, y 388-562) por cópia de regiões vizinhas
out = im.copy()
y0, y1 = 386, 562
# face branca/amarela da bateria: estica a coluna 1348-1356
col = im[y0:y1, 1348:1356].mean(axis=1, keepdims=True)
out[y0:y1, 1356:1378] = col
# lateral preta: estica verticalmente a parte visível (1378-1456, 296-386)
side = Image.fromarray(im[296:386, 1378:1456].astype(np.uint8)).resize((78, y1-y0), Image.BICUBIC)
out[y0:y1, 1378:1456] = np.asarray(side).astype(np.float32) * 0.85
# presentes/galhos: copia (1456-1672, 214-386) espelhado, deslocado para baixo
blk = im[214:386, 1456:W][:, ::-1]
bh = blk.shape[0]
out[y0:y0+bh, 1456:W] = blk
rest = y1 - (y0+bh)
if rest > 0:
    out[y0+bh:y1, 1456:W] = im[386-rest:386, 1456:W]
# suaviza a costura horizontal em y0
for i in range(10):
    a = i/10
    out[y0+i, 1356:W] = im[y0-1, 1356:W]*(1-a) + out[y0+i, 1356:W]*a
# ---- preenchimento suave (push-pull) das áreas removidas
def fill(img, m):
    levels = [(img*(~m)[...,None], (~m).astype(np.float32))]
    while min(levels[-1][1].shape) > 4:
        c, w = levels[-1]
        h2, w2 = c.shape[0]//2*2, c.shape[1]//2*2
        c = c[:h2,:w2]; w = w[:h2,:w2]
        c = (c[0::2,0::2]+c[1::2,0::2]+c[0::2,1::2]+c[1::2,1::2])
        w = (w[0::2,0::2]+w[1::2,0::2]+w[0::2,1::2]+w[1::2,1::2])
        levels.append((c, w))
    c, w = levels[-1]
    est = c/np.maximum(w,1e-6)[...,None]
    for c, w in reversed(levels[:-1]):
        up = np.asarray(Image.fromarray(np.clip(est,0,255).astype(np.uint8)).resize((c.shape[1], c.shape[0]), Image.BILINEAR)).astype(np.float32)
        val = c/np.maximum(w,1e-6)[...,None]
        k = np.clip(w,0,1)[...,None]
        est = val*k + up*(1-k)
    return est
filled = fill(out, mask)
navy = np.zeros_like(filled)
gy = (yy/H)[...,None]
navy[...] = (np.array([10,22,60])*(1-gy) + np.array([8,18,48])*gy)
kx = np.clip((xx-700)/500,0,1)[...,None]*0.55
filled = filled*kx + (filled*0.35+navy*0.65)*(1-kx)
# leve granulação para não parecer "borrão"
rng = np.random.default_rng(7)
stars = (rng.random((H,W)) < 0.0016) & mask & (yy < 380)
filled[stars] += rng.uniform(40,150,(stars.sum(),1))
filled[mask] += rng.normal(0, 2.2, (mask.sum(), 3))
res = np.where(mask[...,None], filled, out)
# borda suave entre preenchido e original
soft = np.asarray(Image.fromarray((mask*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(26))).astype(np.float32)[...,None]/255
soft = np.clip(soft*1.6,0,1)
res = np.where(mask[...,None], filled, out*(1-soft) + filled*soft)
img = Image.fromarray(np.clip(res,0,255).astype(np.uint8))
img.crop((0,0,W,562)).save(OUT)
print('ok', img.size)
