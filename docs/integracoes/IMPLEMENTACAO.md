# Módulo Integrações — Implementação e validação

## Entregas
- [x] Painel central de integrações com Open Finance, BrasilAPI, Nuvem e serviços fiscais.
- [x] Visão segura dos dois slots Pluggy e instituições conectadas.
- [x] Estado de credenciais, última sincronização e erros por conexão.
- [x] Sincronização Open Finance sob demanda.
- [x] Remoção do serviço Pluggy legado por usuário; os fluxos ativos usam somente credenciais e itens por workspace.
- [x] Filtro de parcelas identificadas por metadados ou descrição na lista de movimentações da carteira, com testes unitários.
- [x] Remoção do arquivo legado `src/lib/pluggy.functions.ts`, que lia tabelas por `user_id` inexistentes no banco oficial.
- [x] Verificação de contas e evidências de conciliação substituída por consultas aos vínculos e movimentações `finance_provider_*`, com membership e permissão validados no servidor.
- [x] Configurações Open Finance usam exclusivamente `finance_provider_credentials` / `finance_provider_items`; a inspeção do Supabase oficial confirmou que as tabelas legadas `pluggy_credentials`, `pluggy_items` e `pluggy_secondary_credentials` não existem e que as tabelas atuais estão vazias, portanto não há registros legados a migrar.
- [ ] CI, build e testes autenticados aprovados.
- [ ] Testar duas aplicações Pluggy, credenciais ausentes/incorretas, isolamento entre workspaces e sincronização parcial.
- [ ] Revisar multi-workspace: seleção explícita do workspace no painel e nas configurações.

## Segurança e limites
- Não expor Client Secret no navegador.
- Não duplicar dados financeiros nem criar um catálogo paralelo de instituições.
- O painel informa status a partir das tabelas oficiais; não simula conexão para APIs públicas.
