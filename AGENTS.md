# Diretrizes de desenvolvimento do Jarvas

## Fontes oficiais e limites

- GitHub (`gertransvia-cell/jarvas`) é a fonte oficial do código e das migrações.
- Supabase (`jarvas-production`) é o banco operacional.
- Lovable não faz parte do fluxo de desenvolvimento, execução ou gestão do banco.
- Não importar nem substituir o banco legado às cegas; avaliar dependências e schemas antes de qualquer reaproveitamento.
- Nunca expor credenciais, tokens, service-role keys ou dados pessoais em commits, logs ou código cliente.

## Git e revisão

- Desenvolver cada módulo em branch própria e abrir pull request independente.
- Não fazer push em `main`, mesclar PRs, reescrever histórico publicado ou alterar configurações de produção sem autorização explícita.
- Manter mudanças relacionadas agrupadas e documentadas.

## Banco de dados

- Toda alteração de schema deve existir como migração SQL versionada em `supabase/migrations/`.
- Aplicar migrações somente no projeto Supabase correto, após revisar SQL, impacto, RLS, grants, índices, constraints, triggers e reversibilidade.
- Não usar acesso privilegiado para contornar RLS em fluxos de usuário.
- Não desabilitar RLS para facilitar testes.
- Atualizar tipos gerados somente pelo processo oficial de geração; não editar manualmente arquivos gerados.
- Para tabelas multi-tenant, aplicar `workspace_id`, validar membership ativo e autorização por papel. Nunca confiar em identificador de workspace enviado pelo cliente sem validação no servidor e manter RLS como segunda barreira.

## Módulos

Para cada módulo: especificação funcional, modelo de dados, migração, políticas de segurança, implementação, testes, integração, documentação e revisão final. Um módulo não está concluído se testes essenciais ou controles de acesso não tiverem sido verificados.

## Validação

Executar lint, testes e build após mudanças. Conferir os resultados reais do CI para o commit exato. Quando testes autenticados, Storage ou integrações externas não puderem ser executados, registrar explicitamente a limitação em vez de declarar aprovação.

## Operação e implantação

Não configurar preview, domínio ou hospedagem antes da conclusão dos módulos e da revisão geral, salvo autorização expressa.
