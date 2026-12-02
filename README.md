# Jarvas

Sistema modular de gestão pessoal e operacional, construído com código versionado no GitHub e serviços de dados no Supabase.

## Arquitetura e governança

- **GitHub** é a fonte oficial do código, histórico, revisões e migrações versionadas.
- **Supabase** é a plataforma operacional de autenticação, PostgreSQL, Row Level Security e Storage.
- Cada módulo deve ser desenvolvido em branch própria, com documentação, testes e pull request independente.
- Não mesclar alterações em `main` sem autorização explícita.
- Não realizar migração cega do projeto legado: schemas e dependências devem ser avaliados antes de qualquer reaproveitamento.
- Não armazenar credenciais, tokens ou chaves privilegiadas no repositório ou no navegador.

## Desenvolvimento local

Requisitos: Bun (versão compatível com o lockfile) e acesso autorizado ao projeto Supabase.

```sh
git clone <url-do-repositorio>
cd jarvas
bun install --frozen-lockfile
bun run dev
```

## Qualidade

Antes de propor a conclusão de um módulo, executar lint, testes automatizados, build e verificações de segurança/RLS aplicáveis. Documentar claramente qualquer teste que dependa de credenciais ou ambiente externo e não tenha sido executado.

## Estrutura

- `src/`: aplicação e lógica dos módulos.
- `supabase/migrations/`: histórico versionado do schema.
- `docs/`: especificações, decisões e relatórios técnicos por módulo.
- `.github/workflows/`: automação de validação e entrega.
