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
- [ ] Teste ponta a ponta do Storage via API (upload binário e download por URL assinada) e isolamento entre dois workspaces/contas reais.
- [ ] Build, lint, testes e CI aprovados no último commit (execução em andamento durante a atualização deste documento).
- [x] Tipos Supabase regenerados a partir do schema oficial após as migrações e atualizados nos arquivos gerados.

## Verificações obrigatórias
1. Confirmar migração e permissões no Supabase oficial.
2. Validar RLS com usuários de workspaces diferentes e múltiplos workspaces.
3. Confirmar que vínculo financeiro não cria cópia de parcelas/recebimentos.
4. Confirmar imutabilidade de aditivos e eventos.
5. Testar upload/download e bloqueio de acesso cruzado no bucket privado.
6. Validar obrigações e alertas na Agenda.
7. Executar lint, testes e build no CI.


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
- Migrações aplicadas: `extra_income_payment_idempotency`, `contracts_management`, `contracts_integrity` e `contracts_workflows`.
- Verificação pós-aplicação: seis tabelas de contratos, 13 políticas RLS nas tabelas contratuais, bucket `contract-documents` privado, 17 triggers contratuais e RPC `add_contract_amendment` presentes.
- Testes SQL foram executados com `SET LOCAL ROLE authenticated` e claims do usuário Owner dentro de transações revertidas; nenhum registro de teste foi mantido.
- Limites da evidência: não foi executado upload binário/download assinado real pela Storage API nem teste com uma segunda conta/workspace real.
