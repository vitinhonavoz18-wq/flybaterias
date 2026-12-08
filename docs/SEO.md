# SEO — FlyBaterias

Implementação de 08/12/2026. Backup do estado anterior: tag Git `pre-seo-2026-12-08`.

## Páginas indexáveis (sitemap.xml)

| URL | Indexar | Motivo |
|---|---|---|
| `/` | Sim | Página principal (todo o conteúdo comercial está nela, por seções/âncoras) |
| `/politica-de-privacidade/` | Sim | Página pública legal (baixa prioridade, mas legítima) |
| `/termos-de-uso/` | Sim | Página pública legal |
| 404 | Não (`noindex`) | Página de erro |
| `/render-lab/`, `/og-lab/` | — | Existem só em desenvolvimento; não são publicadas |
| `/#seletor`, `/#baterias`… | — | Âncoras da página inicial, não são páginas |

A lista fica em `src/config/seo.ts` (`indexablePages`). O `<lastmod>` é a **data real do último commit** dos arquivos de cada página (`git log`); sem histórico Git, a data é omitida.

## robots.txt

O arquivo publicado tem duas partes:

1. **Bloco gerenciado pelo Cloudflare** ("BEGIN/END Cloudflare Managed content"), configurado na zona `conectfly.com.br` (vale para todos os sites da zona). Ele libera `User-agent: *` (inclusive Googlebot) e bloqueia robôs de **treinamento de IA** (GPTBot, ClaudeBot, Google-Extended, GoogleOther, CCBot…). **Não bloqueia o Googlebot nem o Googlebot-Image.** A linha `Content-Signal` é gerada pelo Cloudflare; o Lighthouse a acusa como "diretiva desconhecida", mas o Google ignora diretivas que não conhece. Alterar esse bloco: Cloudflare → conectfly.com.br → AI Crawl Control / robots.txt gerenciado (afeta todos os sites da zona).
2. **Regras do site** (`src/app/robots.ts`): `User-Agent: *` / `Allow: /` + `Sitemap:`. Nada bloqueia CSS, JS ou imagens.

## Dados estruturados (JSON-LD)

`AutoPartsStore` (loja de peças automotivas — tipo mais específico que LocalBusiness), `WebSite` e `FAQPage`, em `src/components/seo/JsonLd.tsx`. Somente dados confirmados: nome, URL, logo, imagem, telefone/WhatsApp oficial, área atendida (Salvador/BA), marca Moura. **Não há** endereço, coordenadas, horários, avaliações ou nota — entram automaticamente quando preenchidos em `src/config/site.ts`.

## Google Search Console

1. Acesse https://search.google.com/search-console e clique em **Adicionar propriedade**.
2. Recomendado — **Domínio** `conectfly.com.br` (cobre todos os subdomínios): o Google mostra um registro TXT; crie-o no Cloudflare → conectfly.com.br → DNS → Adicionar registro → Tipo TXT, Nome `@`, Conteúdo = o código do Google. Volte e clique em **Verificar**.
3. Alternativa — **Prefixo de URL** `https://flybaterias.conectfly.com.br/` com o método **Tag HTML**: copie só o código do `content="..."`, defina a variável `NEXT_PUBLIC_GSC_VERIFICATION` com ele, gere e publique o site, depois clique em **Verificar**.
4. Em **Sitemaps**, envie `https://flybaterias.conectfly.com.br/sitemap.xml`.
5. Em **Inspeção de URL**, inspecione a página inicial e clique em **Solicitar indexação**.

## Verificação automática

```bash
npm run build && npx serve out -l 4191   # em outro terminal
node scripts/seo-check.mjs http://localhost:4191
node scripts/seo-check.mjs https://flybaterias.conectfly.com.br   # site publicado
```

## Publicação de 08/12/2026

O site no ar foi gerado por outra sessão (topo com foto e bateria Moura 3D) cujo código não está no GitHub. Para não perder esse topo, a implementação de SEO foi aplicada **sobre a versão publicada** com `scripts/hotfix/apply-seo-live.py` (HTML e cargas RSC alterados de forma consistente) — versão `82df677b` no Cloudflare. Rollback: versão `32cfe048`.

Diferenças em relação ao código deste repositório (resolvidas quando os códigos forem unificados):
- H1 do site publicado: recebeu espaços corretos, mas o selo "Baterias automotivas em Salvador e região" ainda não faz parte do H1.
- Dados estruturados: o telefone e o contato do WhatsApp entram num segundo bloco JSON-LD com o mesmo `@id` (o Google combina os dois); o bloco antigo ainda cita o Instagram não confirmado.
