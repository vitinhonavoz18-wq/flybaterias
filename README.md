# FlyBaterias — Site oficial

Site institucional e de vendas da **FlyBaterias** (baterias automotivas em Salvador e região).
Objetivo principal: transformar visitantes em conversas comerciais no **WhatsApp**.

## Tecnologias

| Item | Escolha | Por quê |
|---|---|---|
| Framework | Next.js 16 (App Router) + React 19 + TypeScript | Páginas geradas em HTML estático: rápido e barato de hospedar |
| Estilo | Tailwind CSS 4 | Design system centralizado em `src/app/globals.css` |
| 3D | Three.js puro (carregado sob demanda) | Sem frameworks extras; só baixa quando o visitante chega na seção 3D |
| Animações | CSS + IntersectionObserver + scroll-driven animations | Zero biblioteca extra; respeita "movimento reduzido" |
| Ícones | lucide-react | Leve, importação individual |
| Fonte | Archivo (variável: peso + largura), servida localmente | Sem dependência do Google Fonts |

## Como rodar

```bash
npm install
npm run dev          # desenvolvimento em http://localhost:3000
npm run build        # gera o site estático na pasta out/
npm run test:e2e     # testes automatizados (após o build)
npm run check        # typecheck + lint + build + testes
```

## Onde editar as informações da empresa

**Tudo fica em `src/config/`** — não é preciso mexer nos componentes:

| Arquivo | Conteúdo |
|---|---|
| `site.ts` | WhatsApp, telefone, endereço, horários, serviços (entrega/instalação), pagamento, garantia, redes sociais, link da Conectfly |
| `catalog.ts` | Linhas de baterias, marcas vendidas e produtos (preço só se for real) |
| `faq.ts` | Perguntas frequentes (respostas se adaptam ao `site.ts`) |
| `testimonials.ts` | Avaliações reais — a seção só aparece com 3 ou mais |
| `vehicles.ts` | Sugestões de marcas/modelos do seletor (não é base de aplicação) |
| `tracking.ts` | Google Tag Manager e consentimento |

Base de aplicação validada (qual bateria serve em cada carro): implementar em `src/lib/applications.ts`.

## ⚠️ Pendências comerciais (antes de publicar)

- [x] **WhatsApp oficial:** (71) 99647-7596 — todas as CTAs de contato são verdes, com o ícone do WhatsApp (`btn-whatsapp`), e levam a este número.
- [ ] Confirmar **marcas vendidas** (`catalog.ts` — hoje só Moura, citada no material do Instagram)
- [ ] Confirmar se vende **baterias de moto** (linha desativada)
- [ ] Confirmar **entrega / instalação no local / teste de bateria** (`site.ts → services`)
- [ ] **Horários**, **formas de pagamento**, **regra de garantia**, **endereço** (se houver loja), **razão social/CNPJ**
- [ ] **Bairros/municípios atendidos** confirmados (`site.ts → region.confirmedAreas`)
- [ ] Perfil do **Instagram** (link)
- [ ] **Fotos reais e autorizadas** dos produtos e logomarcas oficiais das marcas (`public/brands/`)
- [ ] Avaliações reais (Google) para ativar a seção de prova social
- [ ] **Perfil da Empresa no Google** (link em `site.social.googleBusiness`) e **Instagram confirmado** (`instagramVerified: true`)
- [ ] Verificar o site no **Google Search Console** e enviar o sitemap (passo a passo em `docs/SEO.md`)
- [ ] Revisão jurídica da Política de Privacidade e dos Termos de Uso

## Campanhas promocionais (Black Friday, Natal, Carnaval…)

Configuração em **`src/config/campaigns.json`**: nome, % de desconto, início, fim (sempre com fuso, ex.: `-03:00` = Salvador), textos, mensagem do WhatsApp, tema e regras (barra, contador, hero, selos).

- `npm run build:all` gera o site original (`out/`) e uma versão para cada campanha habilitada que ainda não terminou (`out-campaigns/<id>/`).
- O **Worker escolhe a versão pelo relógio do servidor** a cada visita: dentro do período → campanha; fora → site original. **O fim da campanha não exige novo deploy.**
- O contador é absoluto (não reinicia ao atualizar) e é corrigido pela hora do servidor (`<html data-server-now>`), funcionando mesmo com o relógio do celular errado. Ao zerar, a página recarrega no site original.
- Preço promocional: `promoPrice()` em `src/config/campaigns.ts`, aplicado só a produtos com preço real cadastrado.
- Eventos levam `promo_campaign` e `promo_discount` (ex.: filtrar conversões da Black Friday no GA4/Google Ads). Também: `campaign_expired`.
- Encerrar antes do prazo: `"enabled": false` + deploy.
- Testar com relógio simulado: `scripts/wdev.sh "2026-11-28T12:00:00-03:00"` e `npm run test:campaign`.
- Limite: o plano gratuito de Workers aceita 3 MB compactados; o site + 1 campanha ocupa ~2,6 MB. Mantenha **uma campanha por vez** no pacote.

## Natal e Ano Novo 2026 (campanha atual) e popup universal do WhatsApp

- **Campanha** `natal-ano-novo-2026` em `campaigns.json`: 5% em todas as baterias, de **13/12/2026 a 04/01/2027 23h59** (ajuste `startsAt`/`endsAt` se a data mudar). Fora do período o Worker volta sozinho ao site original.
- **Topo da campanha:** o mesmo topo do site (`components/sections/Hero.tsx`) recebe a oferta da campanha ativa (selo, título "5% OFF em todas as baterias", condições) e, no tema `natal`, partículas douradas discretas. A arte/vídeo de Natal anteriores foram aposentados (originais preservados em `assets-src/hero/natal/`; versão anterior completa no commit `d3b44a0`).
- **Popup universal** (`components/lead/LeadDialog.tsx`): **todo link para wa.me abre o mesmo popup**, que pede marca, modelo, ano e combustível, mostra os dados para conferência e monta a mensagem (com a promoção ativa). Para um botão ir direto ao WhatsApp, use `data-wa-direct`. Para abrir o fluxo "Encontrar minha bateria": `data-lead-open="find"`. Interesse específico do botão: `data-wa-context="..."`. Lógica e mensagem: `src/lib/lead.ts`.
- **Assistente Automotivo** (`components/lead/VehicleAssistant.tsx`): painel lateral só no desktop (≥ 1024 px), com os mesmos dados do popup. Começa recolhido (botão no canto) para não cobrir a bateria da arte; só abre sozinho em telas ≥ 2240 px, onde fica ao lado do banner.
- **Eventos novos:** `lead_popup_open` (abriu o popup), `lead_form_complete` (preencheu o veículo), `assistant_toggle`. O `whatsapp_click` agora é registrado **só quando o cliente realmente segue para o WhatsApp**.
- **Testes:** `npm run build:natal && npm run test:natal` (151 verificações: topo em 13 tamanhos de tela, popup, mensagem, assistente, celular, teclado e movimento reduzido).

## Topo e experiência visual (dezembro/2026)

- **Topo** (`components/sections/Hero.tsx`): a bateria é a protagonista. Texto, oferta e produto são camadas separadas (sem foto de fundo com texto "queimado"), nítidas em qualquer tela. Celular: título → bateria → chamadas. Desktop: textos à esquerda, bateria à direita com luz de estúdio.
- **Bateria 360°** (`components/three/HeroBattery3D.tsx` + `batteryScene.ts`, Three.js já existente, sem dependências novas): arrastar gira 360° com inércia; no desktop a bateria acompanha o cursor e uma luz segue o mouse; parada, volta a girar devagar com aceleração suave. No celular, arrastar na horizontal gira e o gesto vertical continua rolando a página.
- **Performance:** a imagem estática do mesmo modelo (868 px e 1734 px para telas Retina, AVIF/WebP) aparece na hora (LCP); o Three.js só baixa após a primeira interação. Não carrega 3D com economia de dados, 2G, aparelhos modestos (≤ 2 núcleos/≤ 2 GB) ou sem GPU. Renderização pausa fora da tela; "reduzir movimento" desliga rotação automática, parallax e partículas.
- **Jornada da página:** topo → bateria ideal (seletor) → linhas e marcas → diferenciais → atendimento/WhatsApp → dúvidas → rodapé minimalista com chamada final.
- **Microinterações:** reflexo e ícone animado nos botões (só com mouse), revelação progressiva ao rolar e parallax discreto no topo (navegadores com animações por rolagem).
- Regenerar a imagem de alta densidade: `npm run dev -- -p 3100` e `ONLY=battery-hero-2x npm run render:assets`.

## SEO

Veja `docs/SEO.md` (páginas indexáveis, robots.txt e bloco do Cloudflare, dados estruturados, Search Console). Teste: `node scripts/seo-check.mjs <url>`.

## Rastreamento (Google Ads / GA4 / Meta)

**Google Ads (ativo):** a tag do Google `AW-18445788791` está instalada direto no site (`src/config/tracking.ts`).
Todo clique que leva ao WhatsApp (envio final do popup e botões diretos) ou em "Ligar" registra a conversão
**"Contato"** (`AW-18445788791/YYQ0CJ_B9csdEPfM0dtE`). Abrir o popup do veículo **não** conta.
Respeita o banner de cookies (Consent Mode v2: sem consentimento, o Google recebe só um sinal anônimo).
Para trocar: `NEXT_PUBLIC_GOOGLE_TAG_ID` / `NEXT_PUBLIC_ADS_CONTACT_SEND_TO`; para desligar: `NEXT_PUBLIC_GOOGLE_TAG_ID=off`.
Se no futuro a conversão for criada também dentro do GTM, desligue uma das duas para não contar em dobro.

**GTM (opcional):**

1. Crie um contêiner no Google Tag Manager e defina `NEXT_PUBLIC_GTM_ID` (ex.: `GTM-XXXXXXX`) no ambiente de hospedagem.
2. O banner de cookies só aparece quando o GTM está configurado. Consent Mode v2 inicia **tudo negado**.
3. Eventos enviados ao `dataLayer` (configure gatilhos "Evento personalizado" no GTM):

| Evento | Quando | Parâmetros |
|---|---|---|
| `whatsapp_click` | Qualquer botão de WhatsApp | `cta_location`, `lead_stage=intent` |
| `phone_click` | Botão "Ligar" | `cta_location` |
| `quote_request` | Pedido de orçamento (seletor / CTA final) | `source` |
| `selector_start` / `selector_step` / `selector_complete` | Uso do seletor | `step`, `vehicle_make`, `vehicle_year` |
| `product_inquiry` | Consulta de linha/produto | `category` ou `product` |
| `region_check` | Consulta de atendimento por bairro | — |
| `battery_3d_interaction`, `faq_open` | Engajamento | — |

- UTMs, `gclid`, `fbclid` etc. são guardados na sessão e anexados como `campaign_*`.
- Eventos repetidos em menos de 1,2 s são ignorados (evita duplicidade).
- Nenhum dado pessoal (bairro, CEP, telefone) é enviado às plataformas.
- Clique no WhatsApp = **intenção**. Venda real deve ser importada depois (conversões offline do Google Ads / CRM).

## Publicação (produção)

> ✅ **Código unificado (18/12/2026):** a branch **`main`** é a versão oficial do site e é idêntica ao que está no ar. Todo trabalho novo parte da `main` e volta para ela por pull request. Ao entrar na `main`, o site passa pelos testes e é publicado automaticamente.
>
> As branches `claude/*` antigas do site já estão todas contidas na `main`. A exceção é `claude/funny-hamilton-kck0k1`: ela guarda o projeto separado **FlyBaterias Parceiros** (pasta `parceiros/`, Worker próprio) e não foi unida à `main` de propósito. Unir essa branch publicaria o sistema de parceiros em produção.


- **Site:** https://flybaterias.conectfly.com.br
- **Infraestrutura:** Cloudflare Workers (Worker `flybaterias`, conta da Conectfly) com domínio personalizado. O certificado SSL é automático (`*.conectfly.com.br`).
- **Como funciona:** o `next build` gera o site estático em `out/`; `scripts/build-worker.mjs` empacota esses arquivos dentro do Worker (`worker/index.mjs`), que os entrega com cabeçalhos de segurança (CSP, HSTS, X-Frame-Options…), cache, ETag, HTTPS obrigatório, barra final canônica e página 404.
- **Publicar manualmente:** `CLOUDFLARE_API_TOKEN=... npm run deploy` (build do site original + campanhas, empacotamento e deploy)
- **Deploy automático:** `.github/workflows/deploy.yml`. Em todo push e PR, roda typecheck, lint, build e testes E2E. Em push na `main`, publica se tudo passar. Requer o secret `CLOUDFLARE_API_TOKEN` no GitHub (permissões: *Workers Scripts: Edit* e *Workers Routes: Edit*, conta da Conectfly).
- **Histórico de versões e rollback:** Cloudflare → Workers & Pages → `flybaterias` → *Deployments*: cada publicação fica registrada e pode ser revertida com um clique. Pelo terminal: `npx wrangler deployments list` e `npx wrangler rollback`.
- **Logs:** *Observability* ativado no Worker (Cloudflare → `flybaterias` → *Logs*).
- **Testar o site publicado:** `E2E_BASE=https://flybaterias.conectfly.com.br npm run test:e2e`

## Imagens geradas a partir do modelo 3D

As imagens da bateria (`public/renders/`) e a imagem de compartilhamento (`public/og-image.jpg`) são geradas pelo próprio modelo 3D:

```bash
npm run dev -- -p 3100        # em um terminal
npm run render:assets          # renders da bateria (WebP + AVIF)
node scripts/render-og.mjs     # imagem de compartilhamento
```

As páginas `render-lab` e `og-lab` (`*.dev.tsx`) existem **somente** em desenvolvimento.
A logomarca com fundo transparente é gerada por `scripts/process-logo.py`.

## Resultados medidos (build local, novembro/2026)

Lighthouse 12, página inicial:

| Perfil | Performance | Acessibilidade | Boas práticas | SEO | LCP | CLS |
|---|---|---|---|---|---|---|
| Desktop | 100 | 100 | 100 | 100 | 0,6 s | 0 |
| Mobile (simulado, 4G lento) | 94–96 | 100 | 100 | 100 | 2,6–3,0 s | 0,001 |
| Mobile (throttling real DevTools) | 88–91 | 100 | 100 | 100 | 1,8–2,4 s | 0 |

O LCP *observado* (sem simulação) acontece na primeira pintura (~0,2 s). A métrica simulada penaliza os scripts do React carregados no início. Valide após a publicação no [PageSpeed Insights](https://pagespeed.web.dev/) (dados reais de usuários aparecem após algumas semanas de tráfego).

Desenvolvido pela Conectfly.
