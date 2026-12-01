# Prontidão para produção — FlyBaterias Parceiros

Atualizado em **01/12/2026**. Ambiente: https://parceiros.flybaterias.conectfly.com.br (Worker `flybaterias-parceiros` + Supabase `ynraxdvmwrsugbexndaf`).

Legenda: ✅ **Comprovado** (testado de ponta a ponta, com evidência) · 🟡 **Funciona com ressalva** · ⛔ **Depende do proprietário** (ação fora do alcance técnico desta sessão) · ⚪ **Não se aplica ainda**.

## 1. Infraestrutura e publicação

| Item | Situação | Evidência / observação |
|---|---|---|
| Domínio próprio com HTTPS | ✅ | `parceiros.flybaterias.conectfly.com.br` → 200; site comercial intacto (200) |
| Worker independente do site comercial | ✅ | Worker `flybaterias-parceiros`; nenhum DNS do site comercial alterado |
| Arquivos estáticos (KV) e rollback | ✅ | Chaves por conteúdo (`a/<sha256>`); versões antigas continuam válidas |
| Cache de páginas pré-geradas | ✅ | `x-nextjs-cache: HIT`; CPU mediana 16,2 → 7,3 ms; p90 45 → 15 ms |
| Limite de CPU do plano gratuito | 🟡 | Antes do cache: 14 de 7.971 acessos (0,18%) com *Error 1102*. Depois: 0 em 1.492. p90 ainda > 10 ms → recomendado Workers Paid (US$ 5/mês) antes de muitas lojas |
| Deploy automático (GitHub Actions) | ⛔ | Pipeline pronto e validando; publicação para no aviso "Secret ausente" (`CLOUDFLARE_API_TOKEN`) |
| Branch de produção `main` | ⛔ | Pipeline usa `main`; a branch ainda não existe (padrão atual: `claude/cool-wozniak-ce1bxk`) |
| Agendador do motor (pg_cron 5 s) | ✅ | ~120 execuções/10 min, 0 falhas; exibido no painel "Saúde do sistema" |
| Monitoramento | ✅ | `system_health()` no dashboard admin (agendador, pedidos parados, ofertas vencidas, estoque, estornos); logs do Worker ativos |

## 2. Autenticação e acesso

| Item | Situação | Evidência |
|---|---|---|
| Login, sessão, recarregar, nova aba, sair | ✅ | 30 ciclos automatizados (admin desktop, lojista desktop, lojista celular) |
| Sessão adulterada/expirada | ✅ | Redireciona ao login |
| Corrida pós-login (voltava ao login) | ✅ | Corrigida e testada |
| Confirmação de e-mail ativa | ✅ | Mantida (não foi desativada) |
| Links dos e-mails (Site URL / Redirect URLs) | ⛔ | Ainda apontam para `localhost`; ajuste no painel do Supabase |
| Envio de e-mails para lojas reais (SMTP) | ⛔ | SMTP padrão do Supabase só envia para a equipe e tem limite baixo; configurar SMTP próprio |
| Proteção contra senhas vazadas | ⛔ | Opção do Supabase Auth (painel) |
| Conta de proprietário (Super Admin legítimo) | ✅ | Criada; senha entregue em arquivo privado |
| Senhas demo rotacionadas | ✅ | Sessões e tokens demo antigos invalidados |

## 3. Jornada da loja (pela interface, 3 sessões simultâneas)

Teste `tests/e2e/journey.mjs` no ambiente publicado — **24/24 etapas** (21 numa única execução + 3 finais após corrigir o próprio teste):

| Etapa | Situação |
|---|---|
| Landing → "Quero ser parceiro" → login do responsável | ✅ |
| Empresa, endereço, geolocalização, horários 24h, área por bairros, dados bancários, documento, termos | ✅ |
| "Aguardando aprovação" e loja bloqueada para ficar online | ✅ |
| Super Admin aprova pela interface; lojista vê aprovado | ✅ |
| Catálogo: adicionar bateria com preço e estoque | ✅ |
| Equipe: convite → funcionário aceita | ✅ |
| Loja online → venda na Central Comercial → oferta chega | ✅ proprietária ~0,9 s, funcionário ~1,0–1,6 s |
| Contagem regressiva + aceite | ✅ Kanban do funcionário atualiza em ~1,7 s |
| Kanban: botões, arrastar e soltar, etapa inválida bloqueada | ✅ propagação ~1,3–1,8 s |
| Finalização: código errado recusado; código certo finaliza | ✅ |
| Financeiro: lojista vê "em análise" → validar → programar → pagar (com referência obrigatória) → extrato | ✅ |
| Isolamento entre lojas (pedido, catálogo, repasses, banco, margem) | ✅ |
| Celular sem rolagem lateral; sem erros de JavaScript | ✅ |

## 4. Motor de distribuição, financeiro e segurança (banco)

| Item | Situação | Evidência |
|---|---|---|
| Menor custo elegível, intervalo de 20 min, 60 s para aceitar, redistribuição, fila manual | ✅ | 25 testes do motor + 8 de auditoria (40/40 local; 18/18 publicado) |
| Lojas A–E (prioridade volta após o intervalo) | ✅ | Teste "Loja A recupera a prioridade" |
| Margem rechecada na redistribuição | ✅ | Abaixo do mínimo → intervenção manual |
| Carga: 100 lojas, 150 pedidos simultâneos | ✅ | ~1,7 s; sem duplicidade, sem estoque negativo, aceites duplicados ignorados (banco local isolado) |
| Cancelamento com estorno contábil + ocorrência se já pago | ✅ | Migration 0011 |
| Ledger imutável, repasse só com referência | ✅ | |
| RLS em todas as tabelas; privilégios (funcionário/entregador/lojista) | ✅ | Testes de autorização |
| Dependências | ✅ | `npm audit`: 0 vulnerabilidades |
| Avisos do Supabase | 🟡 | Funções RPC por design (checam permissão internamente). `tick()` exige login e é idempotente |

## 5. Integração com o site comercial (API v1)

Teste `tests/e2e/audit-live.mjs` (chave temporária criada e revogada no próprio teste): catálogo, disponibilidade, lead com UTM/gclid, orçamento, pedido com idempotência (3 envios simultâneos = 1 pedido), consulta sem dados internos, erros 401/400/403 e revogação imediata. Ver resultados em `RELATORIO-DE-TESTES.md`.

| Item | Situação |
|---|---|
| API pronta e testada | ✅ |
| Site comercial chamando a API | ⚪ Integração do lado do site ainda não feita (o site não foi alterado, conforme pedido) |

## 6. Dados de demonstração

| Item | Situação |
|---|---|
| Dados demo marcados (`[DEMO]`, `is_demo`, `@demo.flybaterias.test`) | ✅ |
| Remoção | 🟡 Mantidos até o lançamento: são usados pelos testes no ambiente publicado. Procedimento seguro (backup + arquivamento) descrito em `PENDENCIAS.md` |
| Simulador | 🟡 Ligado (`NEXT_PUBLIC_APP_ENV=staging`). Desligar no lançamento |

## 7. Ações que dependem do proprietário (ordem recomendada)

1. **Supabase → Authentication → URL Configuration**: Site URL `https://parceiros.flybaterias.conectfly.com.br`; Redirect URL `https://parceiros.flybaterias.conectfly.com.br/**`.
2. **Supabase → Authentication → SMTP**: configurar um provedor de e-mail (ex.: Resend, Brevo, SES).
3. **GitHub → Settings → Secrets and variables → Actions**: criar `CLOUDFLARE_API_TOKEN`.
4. **Branch `main`**: criar a partir da branch atual e defini-la como padrão.
5. **Cloudflare Workers Paid (US$ 5/mês)**: recomendado antes de operar com volume.
6. **No lançamento**: desligar simulador, desativar contas demo.
