# Contratos — Registro de validação

## Resultado

O módulo está implementado no branch `feat/contracts-rebased`, aplicado ao Supabase `jarvas-production` e com CI aprovado no commit `8a4cb30`. A homologação ponta a ponta permanece parcialmente pendente pelas limitações listadas abaixo.

## Evidências de banco

- PostgreSQL 17, projeto Supabase `jarvas-production` (`kbuzlkpherapzatdyydb`), status `ACTIVE_HEALTHY`.
- Migrações aplicadas: `extra_income_payment_idempotency`, `contracts_management`, `contracts_integrity`, `contracts_workflows` e `contracts_foreign_key_indexes`.
- Seis tabelas contratuais, 13 políticas RLS, 17 triggers, bucket privado `contract-documents` e RPC `add_contract_amendment`.
- As 26 chaves estrangeiras das tabelas contratuais estão cobertas por índices; consulta de verificação retornou zero FK sem índice.
- Tipos TypeScript do Supabase regenerados depois das migrações de schema.

## Testes executados

- CI no commit `8a4cb30`: lint, testes unitários e build aprovados.
- Sob role `authenticated`: inserção de contrato, parte e obrigação; RPC de aditivo; eventos de auditoria transacionais.
- Permissão para workspace inexistente negada.
- Leitura de contrato e objeto Storage negada a subject sem membership.
- INSERT direto em aditivos e eventos e DELETE direto em eventos não concedidos.
- Policy de INSERT do bucket privado validada por linha em `storage.objects`.
- Todos os registros de teste foram revertidos; consulta posterior confirmou zero registros de teste.

## Segurança e advisories

- A função `public.add_contract_amendment` é `SECURITY DEFINER` intencionalmente: exige `auth.uid()`, valida `contracts.write` no workspace informado, fixa `search_path` vazio, bloqueia o contrato durante a numeração do aditivo e tem EXECUTE revogado de `PUBLIC` e `anon`, concedido somente a `authenticated`. O aviso do linter sobre funções SECURITY DEFINER expostas permanece registrado como exceção consciente, junto de funções financeiras já existentes no projeto.
- O Supabase também reporta proteção contra senhas vazadas desabilitada; é uma configuração global de Auth, não alterada nesta entrega.
- O linter ainda aponta FKs sem índice em outras áreas do banco e índices recém-criados como não utilizados em razão do baixo volume de dados. Nas seis tabelas contratuais, nenhuma FK ficou sem cobertura.

## Pendências de homologação

1. Executar upload binário e download com URL assinada pela Storage API real. O fluxo de código está implementado; a policy de banco foi testada, mas a API de arquivos não foi exercitada nesta sessão.
2. Executar teste ponta a ponta com duas contas e workspaces reais. O projeto conectado possui um usuário e um workspace ativo; a negação RLS foi testada simulando um subject sem membership, sem criar segunda conta real.

## Governança de integração

- PR #7 (fundação), PR #9 (Renda Extra) e PR #13 (Contratos) permanecem abertas e empilhadas nessa ordem.
- `main` não foi alterada nem recebeu merge.
- Não foram importados dados ou schema legado do Lovable.
