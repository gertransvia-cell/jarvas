# Módulo Contratos — Implementação e validação

## Separação de domínios
O Financeiro já possui contratos de venda, recebíveis, parcelas e eventos de recebimento. Este módulo administra o instrumento contratual e pode referenciar `finance_sales_contracts`; não duplica parcelas, pagamentos nem saldos.

## Entregas
- [x] Especificação funcional e fronteira com Financeiro.
- [x] Modelo relacional com isolamento por workspace.
- [x] Migração versionada criada na branch de trabalho.
- [ ] Aplicação da migração após validação do módulo anterior e revisão de dependências.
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
- [ ] CRUD autenticado, RLS, isolamento entre contas, imutabilidade e Storage em ambiente isolado.
- [ ] Build, lint, testes e CI aprovados.
- [ ] Tipos Supabase regenerados e documentação atualizada com evidências.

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
