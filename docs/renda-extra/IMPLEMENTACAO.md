# Renda Extra — Implementação funcional (Etapa 3)

## Entregue nesta etapa

- Rota `/renda-extra` conectada às oito tabelas e à view `extra_income_shift_totals` do schema workspace-scoped.
- Serviços de leitura e gravação executados no servidor, com autenticação Supabase e escopo de workspace obtido por `workspace_members`.
- Cadastro, edição e arquivamento lógico de veículos com tipo, identificação, aquisição, valor residual, vida útil projetada, quilometragem anual e consumo/preço de combustível.
- Cadastro, edição e arquivamento lógico de componentes de custo por veículo: variável por km, reposição por intervalo, fixo anual, financiamento e custo de oportunidade.
- Registro e edição de jornadas com plataforma, veículo, situação, horários, hodômetro, km total, km remunerados, pacotes, paradas, horas e observações; edições preservam o snapshot histórico de custo/km se o veículo não mudar.
- Snapshot do custo/km calculado com os parâmetros disponíveis no momento do registro da jornada.
- Lançamento de componentes de remuneração e descontos da plataforma.
- Registro de pagamentos efetivamente recebidos em eventos append-only, aceitando recebimentos parciais e respeitando as travas do banco.
- RPC transacional com chave idempotente por workspace; repetição da mesma requisição devolve o evento existente, e reutilização da chave com dados diferentes é rejeitada.
- O cliente reutiliza a mesma chave durante tentativas de rede e gera uma nova após confirmação bem-sucedida.
- Registro de despesas operacionais vinculadas a uma jornada ou avulsas.
- Painel com faturamento, custos, resultado líquido, lucro/hora, lucro/km, recebido confirmado e lista de jornadas.
- Filtros de período e atualização das consultas após gravações.
- Plataformas iniciais inseridas no workspace quando ainda não houver plataformas cadastradas, com seed idempotente; cadastro, edição e arquivamento lógico de plataformas.

## Segurança e integridade

- O cliente não usa service-role key.
- Os serviços usam o cliente autenticado recebido pelo middleware e consultam o workspace ativo do usuário.
- Todas as gravações incluem `workspace_id` e `created_by`; o servidor exige a seleção explícita quando há mais de um vínculo ativo e valida membership antes de acessar dados. A autorização efetiva continua sendo aplicada pelas policies RLS e permissões do banco.
- Nenhuma operação cria lançamentos no Financeiro ou modifica o Planejamento Orçamentário.
- Um pagamento confirmado não altera a remuneração original; cada confirmação é um evento separado.
- A jornada não considera a remuneração recebida automaticamente.

## Validação

- GitHub Actions CI no commit `c042c892376f6c8355f518cce4e281e31a608886`: lint do workflow, testes unitários e build aprovados.
- Os arquivos do módulo estão incluídos na lista explícita de lint; a nova seleção multi-workspace precisa de CI atualizado.
- O banco já passou pela validação estrutural/RLS e pelos testes aritméticos documentados em `MODELO_DE_DADOS.md`.

## Pendências antes de considerar o módulo completo

1. Adicionar testes de integração autenticados para jornadas, remunerações, pagamentos parciais, despesas e isolamento entre workspaces.
2. Executar upload/download real de comprovantes no bucket privado `extra-income-files` e ligar os anexos à interface.
3. Testar concorrência de pagamentos em chamadas simultâneas, incluindo chaves idempotentes iguais e diferentes.
4. [x] Seleção explícita entre múltiplos workspaces, validada no servidor contra memberships ativos.
5. [x] Edição/arquivamento lógico de veículos, componentes de custo e plataformas; edição de jornadas com preservação do snapshot histórico.
6. Revisar e testar o custo veicular com os perfis completos e cenários de uso real, incluindo rateios anuais e custo de oportunidade.
7. Acrescentar testes específicos da nova camada de serviços; os arquivos do módulo já foram incluídos na etapa de lint do CI.
8. Revisar mensagens/configuração global de ambiente que ainda citam Lovable, sem alterar a infraestrutura compartilhada nesta etapa.

## Limites mantidos

- Não há integração automática com Agenda, Financeiro, marketplaces ou extratos.
- O botão/fluxo de transferência para Financeiro não foi criado; será uma integração explícita e idempotente posterior.
- Não há GPS contínuo ou importação automática.
- Nenhum dado operacional foi criado no banco durante a implantação desta etapa.
- A branch continua isolada; `main` não foi alterada nem mesclada.
