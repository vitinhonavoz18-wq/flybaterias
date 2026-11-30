# Regras de negócio (implementadas no banco)

## Elegibilidade (`app.evaluate_stores`)
Uma loja participa somente se: aprovada · sem bloqueio administrativo · online · dentro do horário (fuso de Salvador) · produto ativo · estoque disponível (estoque − reservado) ≥ quantidade · endereço coberto (cidade, bairro, faixa de CEP, raio em km ou polígono) · capacidade (pedidos em andamento < máximo) · sem outra oferta aberta · ainda não recebeu este pedido · repasse válido · **margem de contribuição ≥ mínima** · fora do intervalo.
Cada motivo de desclassificação é gravado em `order_distribution_evaluations` (monitor).

## Ordenação
1. Menor custo total (repasse × qtd + taxa de deslocamento) → 2. menor tempo estimado → 3. maior taxa de aceitação (30 dias) → 4. há mais tempo sem aceitar → 5. id da loja (determinístico). Nada é aleatório.

## Oferta, aceite e redistribuição
- Sequencial: no máximo **1 oferta pendente por pedido** e **1 por loja** (índices únicos).
- Ao ofertar: reserva atômica de estoque (`reserved_qty`), prazo padrão **60 s** (configurável).
- Aceite (`app.accept_offer`): trava oferta e pedido, idempotente (2ª chamada = `already_accepted`), baixa o estoque, grava repasse e snapshot financeiro **imutável**, inicia intervalo, libera dados do cliente à loja, notifica a equipe.
- Recusa/expiração: registra, libera reserva e oferece à próxima loja. Sem loja → **intervenção manual**. Limite de tentativas configurável.
- Cancelamento (só equipe FlyBaterias): libera reserva ou devolve estoque já baixado.

## Intervalo de 20 minutos
Começa no aceite, vale por loja, horário do servidor (`cooldown_until`), duração configurável, não afeta pedidos já aceitos. **Exceção configurável:** se todas as lojas que poderiam atender estão apenas em intervalo, oferece à de menor custo (nunca ignora estoque, capacidade, margem, área ou bloqueios). Ao terminar, a loja é notificada.

## Precificação
Regra mais específica vence: produto > marca > amperagem > tecnologia > categoria > global (+ prioridade quando a cidade bate). Preço sugerido = custo + custos extras + margem fixa + % sobre custo. Contribuição = preço − custo − extras − taxa de pagamento − tributos estimados. O preço confirmado com o consumidor **nunca** é alterado; se a loja mais barata recusar, a margem é verificada de novo para a próxima.

## Etapas do pedido
aceito → em preparação → em deslocamento → no local → em instalação → finalizado (somente entrega: no local → finalizado; retirada: em preparação → finalizado). Transições validadas no servidor; o código de entrega (4 dígitos) é conferido quando informado.

## Financeiro
Venda confirmada → lançamento `venda`. Conclusão → `repasse_devido` (status *aguardando validação*). Financeiro valida → *pendente* → programa repasse (agrupado por loja; um pedido só pode estar em um repasse ativo) → marca pago **com referência/comprovante** → `repasse_pago`. Recebimentos de clientes são idempotentes por referência externa. Ledger é imutável: correções por ajuste com `reversal_of`.

## Comercial
Lead (CRM) ≠ orçamento ≠ pedido. Clique no WhatsApp não cria pedido nem reserva estoque. Pedido só nasce na confirmação de venda (Central comercial ou API com Idempotency-Key).
