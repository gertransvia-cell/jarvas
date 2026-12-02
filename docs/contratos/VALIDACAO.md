# Contratos — Registro de validação

## Cobertura automatizada preparada
- Regras de ciclo de vida, assinatura, rescisão e renovação.
- Classificação de prazos e cálculo de lembretes.
- Formatação de identificadores.
- Seleção e validação explícita de workspace.

## Integridade no banco
- RLS e permissões por workspace.
- Aditivos e eventos append-only.
- Eventos de auditoria gerados por triggers transacionais; inserção direta de eventos revogada.
- Regras de assinatura, rescisão e arquivamento aplicadas também no banco.
- Documentos em bucket privado com caminho vinculado ao contrato e ao usuário.

## Evidências executadas em `jarvas-production`
- As três migrações contratuais e a migração de idempotência pendente de Renda Extra foram aplicadas com sucesso.
- Seis tabelas contratuais, 13 políticas RLS, bucket privado, 17 triggers e RPC de aditivos confirmados após a aplicação.
- Teste sob role `authenticated`: criação de contrato, parte e obrigação; execução do RPC de aditivo; auditoria transacional; negação de permissão em workspace inexistente; leitura de contrato e objeto Storage negada a subject sem membership; privilégios diretos de INSERT/DELETE restritos; policy de INSERT do bucket validada por linha em `storage.objects`. Todos os dados de teste foram revertidos.
- Tipos Supabase regenerados após o schema final.

## Ainda não atestado
- Upload binário e download por URL assinada executados pela Storage API real.
- Isolamento ponta a ponta entre duas contas/workspaces reais (o projeto tem apenas um usuário e um workspace ativo no momento).
- CI completo aprovado no commit `e7e58bd` após regeneração dos tipos e correção da seleção explícita de workspace na Agenda.
