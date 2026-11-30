# Relatório de segurança e LGPD

| Controle | Implementação |
|---|---|
| Isolamento multi-tenant | RLS em **todas** as tabelas; funções `app.is_store_member/is_staff`. Testado: loja B não lê pedidos, preços, estoque, banco, ofertas ou dashboard da loja A. |
| RBAC | 4 papéis internos + 4 de loja, lidos do banco. Gerente não vê dados bancários; entregador só vê pedidos atribuídos via função sem valores. |
| Campos protegidos | Gatilhos impedem lojista de alterar status/intervalo/bloqueio da loja e reservas de estoque; pedidos só mudam via funções. |
| Dados do consumidor | Liberados apenas à loja que aceitou (a oferta mostra só bairro, veículo e produto). Margem e preço final ficam em `order_financials` (só admin/financeiro). |
| Funções internas | `revoke execute` do schema `app`; anônimo só executa `api_v1` e `server_time`. |
| API pública | Chave com hash SHA-256, escopos, limite por minuto, idempotência, validação Zod, limite de payload, CORS restrito. Respostas nunca revelam lojas, repasses, estoques ou margens (testado). |
| Webhook de pagamento | HMAC-SHA256 com comparação em tempo constante; eventos repetidos não duplicam. |
| Storage | Buckets privados com políticas por loja (pasta = id da loja); URLs assinadas de 2 min; tipos e tamanhos limitados. |
| Auditoria | `audit_logs` imutável: aprovações, distribuição, cancelamentos, financeiro, dados bancários, API, LGPD. |
| Sessões | Supabase Auth com cookies via `@supabase/ssr`, renovação no `proxy.ts`, “sair de todos os dispositivos”. |
| Cabeçalhos | HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy; sem `x-powered-by`. |
| XSS / SQL injection | React escapa conteúdo; nenhum SQL dinâmico com entrada do usuário (PostgREST parametrizado). |
| LGPD | `anonymize_customer` (Super Admin), `app.retention_job` (anonimiza pedidos encerrados após 5 anos — validar prazo com jurídico/contábil), minuta de política de privacidade. |
| Segredos | Nenhum segredo no código; `.env.example` sem valores; sem service role no app. Seed demo bloqueado por flag e marcado como fictício. |

**Recomendações antes de produção:** ativar confirmação de e-mail e proteção contra senhas vazadas no Supabase Auth; definir DPO; revisão jurídica dos termos; habilitar backups PITR (plano pago) ou rotina de dump; rodar o *Security Advisor* do Supabase após aplicar as migrations.
