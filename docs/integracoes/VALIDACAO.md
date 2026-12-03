# Integrações — Registro de validação

## Cobertura automatizada preparada
- Classificação de movimentações parceladas por campos estruturados e descrição.
- Testes de preservação do envelope cifrado e derivação PBKDF2.
- Resolução fail-closed de workspace.

## Open Finance
- Credenciais e itens são consultados somente nas tabelas atuais por workspace.
- Verificação de conta confirma membership ativo, permissão financeira de leitura/escrita, vínculo em `finance_provider_accounts` e conexão ativa.
- A criação do cliente administrativo é lazy, evitando exigir variáveis de produção durante importação de módulos e testes unitários.
- Evidência de conciliação é obtida da movimentação sincronizada `finance_provider_transactions`; não consulta tabelas Pluggy antigas nem aceita detalhes financeiros enviados pelo navegador.
- As tabelas legadas `pluggy_credentials`, `pluggy_items` e `pluggy_secondary_credentials` não existem no Supabase oficial.

## Ainda não atestado
- Testes autenticados de duas contas/workspaces e permissões Open Finance.
- Conexão real Pluggy 01/02 e sincronização com instituições reais.
- Testes RLS do cofre e upload/download remoto.
- CI completo sobre o head atual.
