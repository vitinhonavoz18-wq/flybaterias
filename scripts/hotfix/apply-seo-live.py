"""
Aplica a implementação de SEO sobre a versão PUBLICADA do Worker `flybaterias`
(gerada por outra sessão cujo código-fonte ainda não está no GitHub), sem
reconstruir o site. Uso: python3 apply-seo-live.py <pasta com mods.pkl/maps.pkl> <pasta out/ do build novo>
Alterações em HTML e nas cargas RSC (.txt e inline) são feitas de forma
consistente para não causar erro de hidratação do React.
"""
import pickle, re, sys, os, json, hashlib

WORK, NEWOUT = sys.argv[1], sys.argv[2]
mods = pickle.load(open(f"{WORK}/mods.pkl", "rb"))
byPath, paths, imp = pickle.load(open(f"{WORK}/maps.pkl", "rb"))
SITE = "https://flybaterias.conectfly.com.br"

HOME_TITLE = "Baterias Automotivas em Salvador | FlyBaterias"
HOME_DESC = "Encontre a bateria ideal para seu carro na FlyBaterias: baterias automotivas em Salvador e região, atendimento especializado e orçamento rápido pelo WhatsApp."
LEGAL = {
    "termos-de-uso": ("Termos de uso | FlyBaterias", "Termos de uso do site da FlyBaterias: finalidade do site, informações técnicas sobre baterias, imagens, garantia e contato."),
    "politica-de-privacidade": ("Política de privacidade | FlyBaterias", "Como a FlyBaterias trata dados pessoais e cookies no site, conforme a LGPD: dados coletados, finalidades, consentimento e seus direitos."),
}

def forms(s):
    """mesma sequência em: texto puro (L0), JSON escapado uma vez (L1) e duas vezes (L2)."""
    l1 = s.replace("\\", "\\\\").replace('"', '\\"')
    l2 = l1.replace("\\", "\\\\").replace('"', '\\"')
    return [s, l1, l2]

def set_meta(t, attr, key, val):
    n = 0
    # HTML
    t, k = re.subn(r'(<meta %s="%s" content=")[^"]*(")' % (attr, re.escape(key)), lambda m: m.group(1) + val + m.group(2), t); n += k
    for lvl, q in enumerate(['"', '\\"', '\\\\\\"']):
        pat = r'(%s%s%s:%s%s%s,%scontent%s:%s)((?:(?!%s).)*?)(%s)' % (
            re.escape(q), attr, re.escape(q), re.escape(q), re.escape(key), re.escape(q), re.escape(q), re.escape(q), re.escape(q), re.escape(q), re.escape(q))
        enc = forms(val)[lvl]
        t, k = re.subn(pat, lambda m: m.group(1) + enc + m.group(3), t); n += k
    return t, n

def set_title(t, val):
    n = 0
    t, k = re.subn(r"<title>[^<]*</title>", "<title>" + val + "</title>", t); n += k
    for lvl, q in enumerate(['"', '\\"', '\\\\\\"']):
        Q = re.escape(q)
        pat = r'(\[%s\$%s,%stitle%s,%s\d+%s,\{%schildren%s:%s)((?:(?!%s).)*?)(%s)' % (Q, Q, Q, Q, Q, Q, Q, Q, Q, Q, Q)
        t, k = re.subn(pat, lambda m: m.group(1) + forms(val)[lvl] + m.group(3), t); n += k
    return t, n

def drop_element(t, tag, attrs_regex_by_level, html_regex):
    n = 0
    t, k = re.subn(html_regex, "", t); n += k
    for lvl, q in enumerate(['"', '\\"', '\\\\\\"']):
        Q = re.escape(q)
        pat = r',\[%s\$%s,%s%s%s,%s\d+%s,\{%s\}\]' % (Q, Q, Q, tag, Q, Q, Q, attrs_regex_by_level(Q))
        t, k = re.subn(pat, "", t); n += k
    return t, n

def h1_spaces(t):
    """Espaço entre as linhas do H1 ('Seu carro não pode parar...' sem palavras coladas)."""
    n = 0
    seg = re.search(r'<h1 id="hero-title".*?</h1>', t, re.S)
    if seg:
        new = seg.group(0).replace('</span></span><span class="line-mask">', '</span></span> <span class="line-mask">')
        n += seg.group(0).count('</span></span><span class="line-mask">')
        t = t.replace(seg.group(0), new)
    for lvl, q in enumerate(['"', '\\"', '\\\\\\"']):
        Q = re.escape(q)
        m = re.search(r'%sid%s:%shero-title%s.*?%stambém não\.%s' % (Q, Q, Q, Q, Q, Q), t, re.S)
        if not m:
            continue
        seg = m.group(0)
        sep = '],[' + q + '$' + q + ',' + q + 'span' + q + ',null,{' + q + 'className' + q + ':' + q + 'line-mask' + q
        rep = '],' + q + ' ' + q + ',[' + q + '$' + q + ',' + q + 'span' + q + ',null,{' + q + 'className' + q + ':' + q + 'line-mask' + q
        n += seg.count(sep)
        t = t.replace(seg, seg.replace(sep, rep))
    return t, n

JSONLD_EXTRA = json.dumps({
    "@context": "https://schema.org",
    "@type": "AutoPartsStore",
    "@id": SITE + "/#empresa",
    "name": "FlyBaterias",
    "url": SITE + "/",
    "telephone": "+5571992571158",
    "contactPoint": {"@type": "ContactPoint", "telephone": "+5571992571158", "contactType": "sales", "areaServed": "BR-BA", "availableLanguage": "pt-BR", "url": "https://wa.me/5571992571158"},
}, ensure_ascii=False, separators=(",", ":"))

report = {}
out = {}
for p, name in byPath.items():
    body = mods[name]
    if not p.endswith((".html", ".txt")) or p in ("/robots.txt",) or p.startswith("/fonts/"):
        continue
    t = body.decode("utf-8")
    log = []
    legal = next((k for k in LEGAL if p.startswith("/" + k + "/")), None)
    is404 = p.startswith("/_not-found/") or p == "/404.html"
    if legal:
        title, desc = LEGAL[legal]
        url = f"{SITE}/{legal}/"
        for attr, key, val in [("property", "og:title", title), ("property", "og:description", desc), ("property", "og:url", url),
                               ("name", "twitter:title", title), ("name", "twitter:description", desc), ("name", "description", desc)]:
            t, k = set_meta(t, attr, key, val); log.append((key, k))
    elif not is404:
        t, k = set_title(t, HOME_TITLE); log.append(("title", k))
        for attr, key, val in [("name", "description", HOME_DESC), ("property", "og:title", HOME_TITLE), ("property", "og:description", HOME_DESC),
                               ("name", "twitter:title", HOME_TITLE), ("name", "twitter:description", HOME_DESC)]:
            t, k = set_meta(t, attr, key, val); log.append((key, k))
        t, k = h1_spaces(t); log.append(("h1", k))
    # meta keywords: removida de todas as páginas
    t, k = drop_element(t, "meta", lambda Q: r'%sname%s:%skeywords%s,%scontent%s:%s(?:(?!%s).)*%s' % ((Q,) * 9),
                        r'<meta name="keywords" content="[^"]*"/>'); log.append(("keywords-", k))
    if is404:
        t, k = drop_element(t, "link", lambda Q: r'%srel%s:%scanonical%s,%shref%s:%s(?:(?!%s).)*%s' % ((Q,) * 9),
                            r'<link rel="canonical" href="[^"]*"/>'); log.append(("canonical-404", k))
        t, k = drop_element(t, "meta", lambda Q: r'%sname%s:%srobots%s,%scontent%s:%sindex, follow%s' % ((Q,) * 8),
                            r'<meta name="robots" content="index, follow"/>'); log.append(("robots-index-404", k))
        t, k = drop_element(t, "meta", lambda Q: r'%sname%s:%sgooglebot%s,%scontent%s:%s(?:(?!%s).)*%s' % ((Q,) * 9),
                            r'<meta name="googlebot" content="[^"]*"/>'); log.append(("googlebot-404", k))
    if p == "/index.html":
        t = t.replace("</head>", '<script type="application/ld+json" id="fly-contato">' + JSONLD_EXTRA + "</script></head>", 1)
        log.append(("jsonld-contato", 1))
    nb = t.encode("utf-8")
    if nb != body:
        out[name] = nb
    report[p] = log

# robots.txt e sitemap.xml do build novo; logo otimizada
for p in ["/robots.txt", "/sitemap.xml", "/brand/flybaterias-logo.png"]:
    out[byPath[p]] = open(os.path.join(NEWOUT, p.lstrip("/")), "rb").read()

idx = mods["index.js"].decode()
anchor = 'if (path.includes("..")) path = "/";'
assert anchor in idx
idx = idx.replace(anchor, anchor + '''
    if (path === "/index.html" || path.endsWith("/index.html")) {
      url.pathname = path.slice(0, -"index.html".length);
      return Response.redirect(url.toString(), 301);
    }''', 1)
for name, nb in out.items():
    f = imp[name]
    etag = hashlib.sha1(nb).hexdigest()[:16]
    idx = re.sub(r"(\[%s, \"[^\"]+\", )'\"[0-9a-f]+\"'" % f, lambda m: m.group(1) + "'\"%s\"'" % etag, idx)
idx = re.sub(r"\n//# sourceMappingURL=.*$", "", idx)

os.makedirs(f"{WORK}/patched", exist_ok=True)
for name, body in mods.items():
    if name == "index.js":
        continue
    open(f"{WORK}/patched/{name[2:]}", "wb").write(out.get(name, body))
open(f"{WORK}/patched/index.js", "w").write(idx)
for p, log in sorted(report.items()):
    print(p, [x for x in log if x[1]])
