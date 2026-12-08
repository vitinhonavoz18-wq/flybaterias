"""
Adiciona ao topo uma versão RECORTADA da foto de fundo só para celulares (até 639 px):
mesmo enquadramento exibido (753x941 do original de 1672 px), ~39 KB em vez de 92 KB.
Insere <source media="(max-width: 639px)"> antes do <source> AVIF, no HTML e nas cargas
RSC (consistente para a hidratação do React), e registra o arquivo no Worker.
Uso: python3 apply-hero-mobile-crop.py <pasta patched> <maps.pkl> <arquivo .avif recortado>
"""
import pickle, re, sys, os, hashlib

DIR, MAPS, AVIF = sys.argv[1], sys.argv[2], sys.argv[3]
byPath, paths, imp = pickle.load(open(MAPS, "rb"))
URL = "/hero/fundo-carros-mobile.avif"
MEDIA = "(max-width: 639px)"
OLD = '["$","source",null,{"type":"image/avif","srcSet":"/hero/fundo-carros-960.avif'
NEW_EL = '["$","source",null,{"type":"image/avif","media":"%s","srcSet":"%s"}],' % (MEDIA, URL)

def esc(s):
    return s.replace("\\", "\\\\").replace('"', '\\"')

changed = {}
for p in ["/index.html", "/__next._full.txt", "/__next.__PAGE__.txt"]:
    name = byPath[p]
    f = os.path.join(DIR, name[2:])
    t = open(f, "rb").read().decode("utf-8")
    if URL in t:
        continue
    o = t
    n = 0
    html_old = '<source type="image/avif" srcSet="/hero/fundo-carros-960.avif'
    n += t.count(html_old)
    t = t.replace(html_old, '<source type="image/avif" media="%s" srcSet="%s"/>' % (MEDIA, URL) + html_old)
    for old, new in [(OLD, NEW_EL), (esc(OLD), esc(NEW_EL))]:
        n += t.count(old)
        t = t.replace(old, new + old)
    print(p, "inserções:", n)
    if t != o:
        nb = t.encode("utf-8")
        open(f, "wb").write(nb)
        changed[name] = hashlib.sha1(nb).hexdigest()[:16]

idxf = os.path.join(DIR, "index.js")
idx = open(idxf).read()
for name, etag in changed.items():
    fid = imp[name]
    idx = re.sub(r"(\[%s, \"[^\"]+\", )'\"[0-9a-f]+\"'" % fid, lambda m: m.group(1) + "'\"%s\"'" % etag, idx)
if URL not in idx:
    data = open(AVIF, "rb").read()
    open(os.path.join(DIR, "hero-mobile.bin"), "wb").write(data)
    etag = hashlib.sha1(data).hexdigest()[:16]
    first_import = re.search(r'^import f\d+ from "[^"]+";$', idx, re.M)
    idx = idx[: first_import.start()] + 'import fHeroMobile from "./hero-mobile.bin";\n' + idx[first_import.start():]
    idx = idx.replace('  "/hero/fundo-carros-960.avif":', '  "%s": [fHeroMobile, "image/avif", \'"%s"\'],\n  "/hero/fundo-carros-960.avif":' % (URL, etag), 1)
    assert URL in idx
open(idxf, "w").write(idx)
print("arquivos alterados:", len(changed))
