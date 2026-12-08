"""
Corrige a foto de fundo do topo no celular (versão publicada do Worker):
- antes: a foto 16:9 cobria o topo inteiro (~1500 px de altura no celular),
  ficava ampliada ~13x na horizontal e borrada;
- agora: no celular/tablet a foto ocupa só a área superior (125vw de altura),
  mostra cidade e carros atrás da bateria, desvanece suavemente para o fundo
  e o navegador baixa a versão de alta resolução (sizes corrigido).
Uso: python3 apply-hero-mobile.py <pasta patched (index.js + .bin)> <maps.pkl>
"""
import pickle, re, sys, os, hashlib

DIR, MAPS = sys.argv[1], sys.argv[2]
byPath, paths, imp = pickle.load(open(MAPS, "rb"))
CSS = ('<style id="fly-hero-mobile">@media (max-width:1023px){.hero-bg img{height:min(100%,125vw)!important;bottom:auto!important;'
       'object-position:55% 100%!important;filter:brightness(.82) saturate(1.05);'
       '-webkit-mask-image:linear-gradient(180deg,#000 62%,transparent 98%);mask-image:linear-gradient(180deg,#000 62%,transparent 98%)}}'
       '@media (min-width:640px) and (max-width:1023px){.hero-bg img{height:min(100%,82vw)!important}}</style>')
NEW_SIZES = "(max-width: 1023px) 225vw, 100vw"
changed = {}
for p in ["/index.html", "/__next._full.txt", "/index.txt", "/__next.__PAGE__.txt"]:
    name = byPath[p]
    f = os.path.join(DIR, name[2:])
    t = open(f, "rb").read().decode("utf-8")
    o = t
    t = t.replace('sizes="100vw"', 'sizes="%s"' % NEW_SIZES)
    t = t.replace('"sizes":"100vw"', '"sizes":"%s"' % NEW_SIZES)
    t = t.replace('\\"sizes\\":\\"100vw\\"', '\\"sizes\\":\\"%s\\"' % NEW_SIZES)
    if p == "/index.html":
        t = re.sub(r'<style id="fly-hero-mobile">.*?</style>', "", t)
        t = t.replace("</head>", CSS + "</head>", 1)
    if t != o:
        nb = t.encode("utf-8")
        open(f, "wb").write(nb)
        changed[name] = hashlib.sha1(nb).hexdigest()[:16]
idxf = os.path.join(DIR, "index.js")
idx = open(idxf).read()
for name, etag in changed.items():
    fid = imp[name]
    idx = re.sub(r"(\[%s, \"[^\"]+\", )'\"[0-9a-f]+\"'" % fid, lambda m: m.group(1) + "'\"%s\"'" % etag, idx)
open(idxf, "w").write(idx)
print("alterados:", len(changed))
