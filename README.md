# JARVAS

Sistema de gestão pessoal e operacional em desenvolvimento, com arquitetura própria e controle direto do código, banco de dados e infraestrutura.

## Princípios do projeto

- **GitHub** é a fonte oficial do código, documentação e histórico de alterações.
- **Supabase** é a plataforma oficial de autenticação, PostgreSQL, políticas de segurança e funções de servidor.
- O projeto não depende do Lovable para desenvolvimento, deploy, autenticação, banco de dados ou execução de migrações.
- O banco de dados será construído do zero. Bancos e migrações de projetos anteriores podem ser consultados apenas como referência funcional; não devem ser importados ou executados automaticamente.
- A arquitetura começa com um usuário e um workspace pessoal, mas deve suportar múltiplos usuários e workspaces.
- Dados operacionais devem ser isolados por workspace e protegidos por Row Level Security (RLS).

## Stack

- React e TanStack Start
- TypeScript
- Vite
- Supabase (@supabase/supabase-js)
- PostgreSQL

## Ambiente Supabase

Projeto oficial: `jarvas-production`  
Project ref: `kbuzlkpherapzatdyydb`  
Região: São Paulo (`sa-east-1`)

Use variáveis de ambiente para credenciais. Nunca grave tokens, senhas, chaves secretas ou a chave `service_role` no repositório ou no código executado no navegador.

## Desenvolvimento local

Requisitos: Node.js e Bun (o repositório mantém `bun.lock`).

```sh
git clone https://github.com/gertransvia-cell/jarvas.git
cd jarvas
bun install
bun run dev
```

Scripts disponíveis em `package.json`: `dev`, `build`, `lint` e `test`.

## Banco de dados e migrações

Toda alteração de schema deve ser versionada em `supabase/migrations/`, revisada e aplicada de forma controlada ao projeto Supabase oficial. Nunca executar arquivos SQL herdados apenas porque estão presentes no repositório. A fundação atual será criada em migrações novas, independentes e revisadas.

## Fluxo de contribuição

1. Criar uma branch de trabalho a partir de `main`.
2. Implementar a alteração sem misturar mudanças não relacionadas.
3. Executar testes e validações pertinentes.
4. Revisar o diff e registrar um commit claro.
5. Integrar à `main` após validação.

### Fundação inicial

A primeira estrutura nativa foi aplicada ao Supabase: perfis, workspaces, membros, papéis, permissões e trilha de auditoria, com RLS habilitado. O bootstrap do primeiro Owner é restrito à chave de serviço no servidor e só poderá ser executado depois da criação do primeiro usuário em Supabase Auth. Os tipos TypeScript da fundação ficam em `src/integrations/supabase/foundation.types.ts`.

- **Cadastro central:** pessoas e empresas em `public.contacts`, isoladas por workspace, com permissões e auditoria no banco.


### Financeiro Geral

O módulo financeiro nativo reúne contas e carteiras manuais, cartões, lançamentos, origens de receita, recebíveis, contratos de venda parcelada, despesas, obrigações, empréstimos e Open Finance. Valores são armazenados em centavos; movimentos bancários importados são evidências conciliáveis, não lançamentos duplicados. Faturas oficiais substituem projeções de parcelas na mesma competência.


### Financeiro Geral

O módulo financeiro nativo centraliza carteiras e contas, cartões, receitas, contratos de venda e parcelas, despesas e obrigações, empréstimos, movimentos e integração Open Finance/Pluggy. As previsões mensais combinam recebíveis, compromissos, parcelas de cartões e empréstimos, evitando dupla contagem entre faturas confirmadas e parcelas projetadas.

O histórico de cada movimento preserva a origem e o destino financeiro. Recebimentos, pagamentos, renegociações, liquidações e conciliações são operações atômicas e auditadas, isoladas por workspace. A gestão de contratos mantém planos por quantidade ou valor, correção monetária, juros, multa, pagamentos parciais, descontos negociados e documentos privados.
