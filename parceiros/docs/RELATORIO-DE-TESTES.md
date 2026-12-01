# Relatório de testes

Executado em 30/11/2026 neste repositório (PostgreSQL 16 local com simulação mínima do Supabase + Chromium/Playwright).

| Verificação | Resultado |
|---|---|
| TypeScript (strict) | ✅ sem erros |
| ESLint | ✅ 0 erros (11 avisos consultivos do React Compiler) |
| Build de produção (Next.js 16) | ✅ |
| Testes de banco + unitários (Vitest) | ✅ 32/32 |
| Testes de navegador (Playwright) | ✅ 11/11 |

## Banco, motor, financeiro e segurança
```
✓ tests/db/engine.test.ts > Cadastro e aprovação de lojas > 1/2. lojista cadastra, envia para análise e só fica online após aprovação
✓ tests/db/engine.test.ts > Catálogo > 4. somente admin cadastra no catálogo universal
✓ tests/db/engine.test.ts > Catálogo > 5/6. lojista adiciona bateria, altera preço/estoque e o histórico é gravado
✓ tests/db/engine.test.ts > Catálogo > importação em massa por SKU com relatório de erros
✓ tests/db/engine.test.ts > Motor de distribuição > 7/8/9/10/11. menor custo vence, aceite inicia intervalo de 20 min e o próximo pedido vai para a segunda loja
✓ tests/db/engine.test.ts > Motor de distribuição > 12/13. oferta expira após 60s e o pedido é redistribuído automaticamente
✓ tests/db/engine.test.ts > Motor de distribuição > recusa registra motivo e envia para o próximo; sem lojas → intervenção manual
✓ tests/db/engine.test.ts > Motor de distribuição > 14/15/16/17. sem estoque, fora da área, offline e margem insuficiente são desclassificados
✓ tests/db/engine.test.ts > Motor de distribuição > área por raio e por faixa de CEP + taxa de deslocamento entra no custo
✓ tests/db/engine.test.ts > Motor de distribuição > horário de funcionamento é respeitado no fuso de Salvador
✓ tests/db/engine.test.ts > Motor de distribuição > 18. todos em intervalo: exceção configurável atende o cliente sem esperar
✓ tests/db/engine.test.ts > Motor de distribuição > exceção do intervalo NÃO ignora estoque
✓ tests/db/engine.test.ts > Motor de distribuição > 19. pedidos simultâneos nunca recebem a mesma loja nem estouram o estoque
✓ tests/db/engine.test.ts > Motor de distribuição > 20. dupla tentativa de aceite: um único aceite, segunda chamada é idempotente
✓ tests/db/engine.test.ts > Motor de distribuição > 21. cancelamento devolve estoque; durante oferta libera a reserva
✓ tests/db/engine.test.ts > Motor de distribuição > 26. recuperação: pedido parado sem oferta é retomado pelo processador
✓ tests/db/engine.test.ts > Motor de distribuição > intervalo finalizado gera notificação para a loja
✓ tests/db/engine.test.ts > Execução, financeiro e repasses > 22/23/24. fluxo completo: etapas, conclusão, repasse sem duplicidade
✓ tests/db/engine.test.ts > Execução, financeiro e repasses > snapshot financeiro é imutável após o aceite e o preço confirmado não muda
✓ tests/db/engine.test.ts > Execução, financeiro e repasses > evento de pagamento repetido não duplica a transação
✓ tests/db/engine.test.ts > Segurança e isolamento multi-tenant > 25. loja não enxerga pedidos, preços, estoque, banco ou ofertas de outra loja
✓ tests/db/engine.test.ts > Segurança e isolamento multi-tenant > anônimo não lê tabelas e a API pública não revela lojas, repasses ou estoque
✓ tests/db/engine.test.ts > Segurança e isolamento multi-tenant > limite de requisições da API (rate limit)
✓ tests/db/engine.test.ts > Segurança e isolamento multi-tenant > convite de equipe só pode ser aceito pelo e-mail convidado
✓ tests/db/engine.test.ts > Precificação > regra mais específica vence e o preço sugerido usa centavos inteiros
✓ tests/unit/lib.test.ts > dinheiro em centavos (sem ponto flutuante) > converte entradas brasileiras para centavos inteiros
✓ tests/unit/lib.test.ts > dinheiro em centavos (sem ponto flutuante) > formata para exibição
✓ tests/unit/lib.test.ts > validações de documentos > CNPJ
✓ tests/unit/lib.test.ts > validações de documentos > CPF
✓ tests/unit/lib.test.ts > validações de documentos > telefone e contagem regressiva
✓ tests/unit/lib.test.ts > contratos da API pública > rejeita pedido sem campos obrigatórios e aceita payload válido
✓ tests/unit/lib.test.ts > máquina de estados do pedido: interface = servidor > os botões da interface oferecem exatamente as transições aceitas pelo banco
```

## Navegador
```
✔ Landing: título, CTAs e seções
✔ Landing não inventa números de clientes/depoimentos
✔ CTA leva ao cadastro em etapas
✔ Login renderiza e links de recuperação
✔ Área logada sem sessão volta para o login
✔ Termos e privacidade publicados
✔ Modo escuro alterna e persiste
✔ API v1: sem chave → 401, documentação OpenAPI disponível
✔ Cabeçalhos de segurança
✔ Responsividade: sem rolagem horizontal no celular
✔ PWA: manifest e service worker
```

## Cobertura dos 28 cenários obrigatórios

Cobertos por testes automatizados: 1–26 e 28 (responsividade). O relógio é controlado (`app.fake_now`) para validar a regra dos 20 minutos e o prazo de 60 s sem espera real.

**Não coberto automaticamente:** 27 (Kanban em tempo real entre dispositivos) — depende de um projeto Supabase com Realtime. A lógica que o alimenta (ofertas, transições, aceite) está coberta; validar manualmente em homologação abrindo o painel em dois aparelhos.

Os testes rodam repetidamente sem recriar o banco (independentes entre si).

Divergências encontradas e corrigidas pelos testes: (1) o banco permitia “instalação” em pedidos de “somente entrega” — agora servidor e interface são idênticos; (2) um ID de pagamento reaproveitado em outro pedido era ignorado em silêncio — agora é recusado.

Divergência original e corrigida pelos testes: o banco permitia “instalação” em pedidos de “somente entrega”; agora a máquina de estados do servidor e os botões da interface são idênticos (teste dedicado).

## Ambiente publicado (01/12/2026)

`tests/e2e/live.mjs` contra https://parceiros.flybaterias.conectfly.com.br com contas de demonstração isoladas e pedidos marcados como SIMULAÇÃO (cancelados ao final, estoque devolvido):

```
✔ HTTPS, página inicial, CSS, imagens e fonte
✔ Rotas privadas exigem login
✔ Login com senha errada é recusado
✔ Login do lojista → dashboard com dados reais
✔ Sessão persiste após recarregar
✔ Kanban de pedidos carrega
✔ Catálogo, preços e estoque carregam
✔ Disponibilidade, financeiro e notificações
✔ Lojista NÃO acessa o admin
✔ Logout
✔ Login do Super Admin → painel administrativo
✔ Admin: lojas, catálogo, margens, financeiro, monitor, central, configurações
✔ Cadastro de lojista: formulário e validações
✔ Responsividade mobile do painel (sem rolagem lateral)
✔ Motor: menor preço elegível, aceite, intervalo de 20 min e isolamento
✔ Motor: monitor registra motivos de desclassificação
✔ API pública sem chave = 401; anônimo não lê tabelas
✔ Sem erros 500 nem erros de JavaScript nas páginas
```
18/18 em rodadas repetidas. Falha encontrada e corrigida nesta etapa: condição de corrida que devolvia o usuário ao login logo após entrar (só aparecia em produção).

Não validado automaticamente: envio real dos e-mails de confirmação/recuperação (depende da configuração de URLs no Supabase Auth), Realtime entre dois aparelhos simultâneos e upload de documentos/fotos no ambiente publicado.
