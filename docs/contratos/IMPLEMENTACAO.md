# Módulo Contratos — Implementação e validação

## Separação de domínios
O Financeiro já possui contratos de venda, recebíveis, parcelas e eventos de recebimento. Este módulo administra o instrumento contratual e pode referenciar `finance_sales_contracts`; não duplica parcelas, pagamentos nem saldos.

## Entregas
- [x] Especificação funcional e fronteira com Financeiro.
- [x] Modelo relacional com isolamento por workspace.
- [x] Migração versionada criada na branch de trabalho.
- [x] Migrações aplicadas ao Supabase `jarvas-production` em sequência, após correções de sintaxe e revisão de dependências.
- [x] Server functions autenticadas para contratos, partes e obrigações, com validação de workspace ativo.
- [x] Aditivos com numeração concorrente segura, imutabilidade e evento na mesma transação.
- [x] Upload/download de documentos por URL assinada, bucket privado e validação de workspace.
- [x] Edição completa dos dados do contrato, transições de status, arquivamento lógico e rescisão com data/motivo.
- [x] Seleção de partes a partir do Cadastro Central, preservando snapshot.
- [x] Seleção explícita entre múltiplos workspaces; todas as operações validam membership ativo no servidor, incluem workspace nas chaves de cache e fecham formulários ao trocar o contexto.
- [x] Interface integrada à navegação, com cadastro, partes, obrigações, aditivos e documentos.
- [x] Integração Agenda: obrigações, lembretes, fim de vigência e aviso prévio são consultados diretamente de `contract_obligations` e `contracts`, sem criar cópias em `agenda_records`.
- [x] Testes unitários de regras de domínio, prazos, lembretes e seleção/autorização de workspace.
- [x] Auditoria transacional para inclusão/edição de contratos, partes, obrigações, aditivos e documentos.
- [x] CRUD/RPC e políticas RLS exercitados com role `authenticated` e claims do Owner em transação revertida; incluídos contrato, parte, obrigação, aditivo e teste da policy de INSERT do bucket privado.
- [x] Verificados privilégios: INSERT direto em aditivos/eventos e DELETE direto em eventos não concedidos; permissão em workspace inexistente negada.
- [ ] Teste ponta a ponta do Storage via API (upload binário e download por URL assinada) e isolamento entre duas contas/workspaces reais; o ambiente conectado possui apenas um usuário e um workspace ativo.
- [x] Build, lint, testes e CI aprovados no commit `96166c1` (inclui a migração adicional de índices) após os ajustes finais de seleção de workspace na Agenda.
- [x] Índices adicionados para todas as 26 chaves estrangeiras do módulo; verificação SQL confirmou zero FK contratuais sem índice.
- [x] Tipos Supabase regenerados a partir do schema oficial após as migrações e atualizados nos arquivos gerados.

## Verificações e limites
1. Migrações e permissões conferidas no Supabase oficial.
2. RLS validada sob `authenticated`, incluindo subject sem membership; teste real com duas contas ainda depende de uma segunda conta ativa.
3. O módulo referencia `finance_sales_contract_id` sem criar cópias de parcelas ou recebimentos.
4. Aditivos e eventos protegidos contra escrita direta; auditoria transacional verificada.
5. Policy de Storage validada no PostgreSQL; upload binário/download assinado ainda precisam de execução pela Storage API.
6. Agenda consulta diretamente obrigações e datas contratuais.
7. CI do módulo passou; o novo commit de índices terá CI próprio.


## Regras herdadas da Agenda
- A Agenda é a interface única de calendário para compromissos e alertas.
- As obrigações contratuais são uma fonte externa consultada diretamente; não são duplicadas como registros pessoais da Agenda.
- O Financeiro mantém sua própria leitura direta de recebimentos, vencimentos e pagamentos, sem duplicar ou alterar lançamentos.
- A integração de contratos não adiciona atalhos de ferramentas à barra lateral nem altera o fluxo de Ferramentas da Agenda.
- Respeitar o isolamento por workspace e criador, com RLS e autorização no servidor.

## Estado de validação
- A migration permanece versionada e ainda não foi aplicada ao Supabase de produção.
- A branch e a PR permanecem separadas de `main`.
- Seleção explícita de workspace implementada no servidor e na interface; IDs recebidos são validados contra memberships ativos.
- Auditoria de contratos, partes, obrigações e documentos emitida por triggers na mesma transação da alteração.
- CI, build, testes autenticados, RLS, isolamento multi-workspace e Storage precisam estar aprovados antes de marcar o módulo como concluído.

- Validação contínua vinculada à PR de integração do módulo.


## Evidência de aplicação
- Projeto Supabase: `jarvas-production` (`kbuzlkpherapzatdyydb`), PostgreSQL 17, status `ACTIVE_HEALTHY`.
- Migrações aplicadas: `extra_income_payment_idempotency`, `contracts_management`, `contracts_integrity`, `contracts_workflows` e `contracts_foreign_key_indexes`.
- Confirmadas seis tabelas, 13 políticas RLS, bucket privado, 17 triggers e RPC `add_contract_amendment`.
- Confirmadas 26/26 FKs contratuais cobertas por índices após a migração adicional.
- Testes SQL executados com role `authenticated` e claims do Owner em transações revertidas; nenhum dado de teste permaneceu.
- Pendências: upload/download binário pela Storage API e teste com duas contas reais.
