# Arquitetura do módulo Financeiro JARVAS

## Objetivo

Reimplementar no banco novo do JARVAS as capacidades comprovadas do módulo Geral Financeiro existente no repositório, preservando suas regras funcionais, mas sem importar tabelas, migrações, RPCs ou dados do sistema anterior.

O módulo Financeiro será a fonte operacional dos movimentos de dinheiro, recebíveis, obrigações, contas, carteiras, cartões e conciliação. O Planejamento Orçamentário permanece um módulo consumidor: lê previsões, receitas, despesas, benefícios e dívidas para calcular déficit/superávit, mas mantém suas próprias necessidades e simulações e não grava alterações nos módulos de origem.

## Capacidades a preservar do módulo existente

- Grade anual de receitas e recebimentos, fontes recorrentes e variáveis, histórico de recebimentos e comprovantes.
- Gestão de contratos de recebimento e vendas parceladas, com entrada, plano de parcelas, correção, juros, multas, recebimentos parciais, quitação e correções auditadas.
- Receitas adicionais e empréstimos devolvidos, distinguindo recebimento de crédito/financiamento de receita operacional.
- Despesas recorrentes, anuais, parceladas, contratos, credores, vencimentos, pagamentos parciais, quitação e correções auditadas.
- Carteira consolidada de contas bancárias e cartões conectados por Open Finance/Pluggy.
- Cadastro manual de carteiras, dinheiro em espécie, contas e cartões, sem exigir conexão bancária.
- Faturas de cartão manuais e fornecidas pelo banco; compras parceladas; projeção mensal de parcelas futuras e consolidação com os compromissos existentes.
- Lançamentos individuais com conta de origem, conta de destino, instrumento, meio, categoria, contraparte e histórico.
- Conciliação dos lançamentos próprios com transações importadas da Pluggy, sem duplicar o movimento.
- Rastreabilidade: abrir qualquer valor e identificar a origem, o destino, os lançamentos, as parcelas, a fatura, os pagamentos e as conciliações que o compõem.

## Regras financeiras invariantes

1. Valores monetários são armazenados como centavos inteiros (BIGINT), nunca como ponto flutuante.
2. Uma transferência entre contas próprias altera saldos, mas não é receita nem despesa.
3. Compra no cartão é consumo/despesa e cria obrigação com o emissor; pagamento da fatura é liquidação dessa obrigação, não uma segunda despesa.
4. Uma fatura fechada/manual ou retornada pela instituição é o total oficial daquela competência. Os itens e parcelas associados explicam esse total; não podem ser somados novamente por fora.
5. Parcelas futuras são projeções, não pagamentos realizados. Devem ter origem identificável, competência prevista, confiança/estado e possibilidade de correção.
6. A projeção de cartão deve combinar parcelas conhecidas (Pluggy e lançamentos manuais), faturas já registradas e demais obrigações, abatendo vínculos explícitos para não duplicar a mesma dívida.
7. Transações do provedor são evidência externa, não automaticamente lançamentos classificados. O usuário pode comparar, conciliar, dividir ou ignorar uma evidência sem perder o original importado.
8. Uma conciliação deve ligar o lançamento próprio ao movimento externo por identificadores técnicos e valor alocado; nunca apenas por nome do estabelecimento ou valor semelhante.
9. Recebíveis e despesas mantêm seus próprios ciclos (previsto, vencido, recebido/pago parcial, quitado, cancelado). A movimentação de caixa acontece na data efetiva de recebimento/pagamento.
10. Empréstimo recebido é entrada de caixa com contrapartida de passivo, não receita operacional. Devolução de empréstimo concedido é recuperação de principal; juros recebidos são receita financeira. Pagamento de principal de empréstimo é baixa de passivo; juros/tarifas são despesa financeira.
11. Dados de uma origem externa preservam provedor, conexão, identificador externo, competência, data de captura e status de sincronização.
12. Nenhum módulo deve inferir ou reescrever a origem/destino de dinheiro por correspondência textual.

## Modelo de domínio proposto

### 1. Contas, carteiras e instrumentos
- finance_accounts: contas bancárias, carteiras, caixa/dinheiro, poupança, investimento e contas de liquidação.
- finance_cards: cartão de crédito físico/virtual, bandeira, final mascarado, limite, fechamento, vencimento, emissor e conta de liquidação.
- finance_provider_connections e finance_provider_accounts: conexão Pluggy, item, conta externa e vínculo com conta/cartão JARVAS.
- finance_account_snapshots: saldos e limites observados em determinada data, com origem e frescor do dado.

A conta/cartão JARVAS é a identidade estável. A conta retornada pela Pluggy é uma fonte vinculada a ela. Um instrumento manual pode existir sem qualquer provedor.

### 2. Movimentação e rastreabilidade
- finance_movements: movimento financeiro próprio, com valor, data, status, origem, destino, natureza, categoria, contraparte e referência de módulo.
- finance_movement_allocations: divisão de um movimento entre categorias/centros ou parcelas, quando necessário.
- finance_provider_transactions: evidência externa imutável normalizada da Pluggy.
- finance_reconciliations: vínculo de um ou mais movimentos próprios a uma ou mais transações externas, com valor alocado e estado.

Toda entrada/saída deve indicar a conta de origem ou destino aplicável. Transferências próprias exigem as duas pontas. Entradas externas e saídas externas usam contraparte externa explícita, em vez de fingir uma conta interna.

### 3. Receitas e recebíveis
- Fontes de receita recorrentes/avulsas.
- Recebíveis e eventos de recebimento.
- Contratos de venda/crediário, parcelas, entrada, juros, multa, índice de correção, anexos e histórico de alterações.
- Recebimentos parciais, quitação e estorno/correção por eventos auditáveis.
- Empréstimos concedidos/recebidos com cronograma próprio, separados da receita operacional.

### 4. Despesas e obrigações
- Despesas avulsas/recorrentes e obrigações com credores.
- Planos anuais e parcelas previstas.
- Pagamentos parciais e integrais, quitação, correções e comprovantes.
- Vínculo opcional com contrato, contato/fornecedor, cartão ou outro módulo de origem.

### 5. Cartões e faturas
- Faturas por cartão e competência, com origem manual ou Pluggy, valor total, fechamento, vencimento, estado e identificador externo.
- Itens de fatura e compras parceladas com número/total de parcelas, valor, data de compra e competência de cada parcela.
- Parcelas futuras calculadas a partir de compras manuais e dados Pluggy.
- Pagamento da fatura como liquidação da obrigação do cartão contra a conta bancária/carteira escolhida.
- Regras de sobreposição explícita para impedir que saldo utilizado, fatura fechada, parcelas futuras e dívida anual representem o mesmo valor mais de uma vez.

## Integração Pluggy

- Credenciais e segredos permanecem exclusivamente no servidor.
- Conexões e contas externas pertencem a um workspace.
- Sincronização paginada por cursor, com idempotência por provedor + conta + identificador externo.
- Preservar estados PENDING e POSTED; transações pendentes podem representar compras em faturas abertas ou parcelas futuras, não caixa já liquidado.
- Importar metadados de parcela, billId e billForecastDate quando o provedor os fornecer.
- Guardar data de captura e indicar dados desatualizados/indisponíveis; uma falha parcial não pode ser apresentada como saldo zero.
- Comparação e conciliação usam identificadores e alocações técnicas, mantendo o registro externo original.

## Dependências e ordem de implementação

1. Contas/carteiras, cartões manuais e categorias.
2. Livro de movimentos, contrapartes, origem/destino, auditoria e consultas de rastreabilidade.
3. Receitas, recebíveis, contratos de venda e parcelas.
4. Despesas, obrigações, planos e pagamentos.
5. Faturas, compras parceladas e projeção de cartões.
6. Conector Pluggy, cache de evidências e conciliação.
7. Painéis e projeções consolidadas; integração de leitura com o Planejamento Orçamentário.

## Segurança e governança

- Todas as tabelas operacionais usam workspace_id, created_by e updated_by quando aplicável.
- RLS em toda tabela exposta; policies exigem membership ativo e permissão financeira adequada.
- Credenciais Pluggy e tokens não são acessíveis pelo cliente nem retornados em APIs.
- RPCs de escrita que atualizam saldos, parcelas, faturas ou conciliações devem ser atômicas, idempotentes e auditáveis.
- Funções auxiliares de autorização e validação ficam em schema não exposto. RPCs públicas estritamente necessárias para operações atômicas usam SECURITY DEFINER com search_path vazio, negam EXECUTE a anon e verificam auth.uid() indiretamente ou diretamente por meio de private.has_workspace_permission(workspace_id, permissão). O linter ainda sinaliza que authenticated pode executar essas RPCs; isso é esperado para os fluxos autenticados, mas exige manter a revisão de cada função e seus grants.
- O schema novo será escrito e revisado como migrações próprias do JARVAS. O código antigo é referência comportamental, não baseline de banco.

## Pontos de atenção identificados na referência existente

- A carteira atual é centrada em contas Pluggy; precisa ser generalizada para contas e cartões manuais.
- O módulo já possui projeção de parcelas, sincronização de faturas fechadas, detecção de sobreposição, lançador, conciliação e rastreabilidade, que devem ser preservados como comportamentos.
- Parte do módulo atual consulta tabelas legadas diretamente e depende de RPCs não presentes no banco novo; essas funções não podem ser ativadas antes da reimplementação no schema JARVAS.
- A conversa compartilhada fornecida como referência não ficou acessível pela ferramenta de consulta. Foram usados o histórico disponível das decisões do Planejamento Orçamentário e o código atual do repositório para recuperar os requisitos e comportamentos.


## Implementação no banco novo — 2 de dezembro de 2026

A primeira versão do Financeiro Geral nativo foi criada no projeto Supabase `jarvas-production` (`kbuzlkpherapzatdyydb`) por migrações próprias. Nenhuma migração de referência Lovable foi aplicada e não houve importação de dados do banco anterior.

### Componentes implantados

- Identidade e workspaces: perfis, workspaces, membros, papéis, permissões, vínculos de permissões e auditoria.
- Cadastro central de contatos, isolado por workspace.
- Contas/carteiras manuais e contas conectadas, cartões, categorias e saldos.
- Livro de movimentos com conta de origem/destino, contraparte, rótulos, categoria, módulo/entidade de origem, estado e chave de idempotência.
- Receitas avulsas/recorrentes, recebíveis, contratos de venda, parcelas, entrada, eventos de recebimento, renegociação, descontos negociados e documentos.
- Despesas avulsas/recorrentes, obrigações, parcelas e pagamentos.
- Empréstimos concedidos ou tomados, cronogramas, principal, juros, tarifas e eventos.
- Faturas, compras parceladas, pagamentos de faturas e projeção de competências futuras.
- Conexões Pluggy/Open Finance, credenciais no servidor, contas e transações externas, sincronização idempotente e conciliação/desvinculação.
- Views de saldo e previsão mensal para receitas, compromissos, cartões e parcelas de empréstimos.

### Regra de faturas e previsão

A view `finance_card_invoice_projection` primeiro apresenta a fatura registrada para o cartão e competência. Só apresenta as parcelas projetadas quando não existe fatura ativa para aquela mesma competência. A view `finance_monthly_commitments` soma obrigações em aberto, cartões e parcelas de empréstimos tomados; quando uma obrigação já está vinculada a uma fatura, desconta a parcela vinculada para evitar dupla contagem. A view `finance_monthly_receivables` combina recebíveis e parcelas de empréstimos concedidos.

As views expostas foram verificadas com `security_invoker=true`, e os grants de leitura são restritos a `authenticated`. O acesso às linhas continua sujeito às políticas RLS das tabelas-base.

### Interface conectada ao schema novo

A área principal `JarvasFinanceWorkspace` está conectada aos server functions nativos e organiza as áreas:
- Visão geral
- Contas e carteiras
- Lançamentos
- Receitas e contratos
- Despesas
- Cartões e faturas
- Empréstimos
- Open Finance

As funções de leitura e escrita consultam as tabelas `finance_*` e o workspace ativo; a área de receitas reutiliza o fluxo de contratos/recebíveis já existente, adaptado para as funções nativas. O módulo geral não depende das antigas tabelas pessoais como fonte operacional.

### Segurança verificada

- 36 tabelas no schema `public`; as 36 estão com RLS habilitado.
- 65 políticas RLS específicas para as tabelas financeiras; as policies de leitura/escrita verificam a permissão no workspace.
- As credenciais Pluggy têm política explícita de negação de acesso para `anon` e `authenticated`.
- As 7 views financeiras têm `security_invoker=true`; nenhuma concede leitura a `anon`.
- As RPCs financeiras que precisam de escrita atômica negam execução a `anon` e validam a permissão do workspace antes de operar.
- O Supabase Security Advisor ainda apresenta 11 avisos de RPCs `SECURITY DEFINER` executáveis por `authenticated`. Elas são endpoints de operações financeiras autenticadas e têm verificação de workspace e `search_path` fixo; o aviso é mantido como ponto de revisão explícito, não tratado como se fosse inexistente.
- Nenhum usuário ou workspace real foi criado para simular uma operação financeira com sessão autenticada. O teste ponta a ponta com usuário real fica para o bootstrap controlado do Owner.

### Validação de código

A execução mais recente do workflow **CI** no commit `44e16f816e30dc3a35fbd440dee623faeddea4ea` terminou com sucesso. As etapas de instalação congelada, lint da integração financeira, testes unitários e build passaram.

A PR #7 permanece aberta em modo draft na branch `chore/foundation-detach-lovable`; não foi mesclada e `main` permanece inalterada.

### Integração com o Planejamento Orçamentário

O Financeiro é a origem dos fatos e previsões operacionais. O módulo de orçamento poderá ler as views mensais de recebíveis e compromissos e combinar isso com as necessidades orçamentárias próprias para produzir déficit/superávit. Ele não deve criar recebimentos, pagamentos, faturas ou movimentos financeiros; essas ações permanecem no Financeiro Geral.
