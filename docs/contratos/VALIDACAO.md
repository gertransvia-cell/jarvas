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

## Ainda não atestado
- Aplicação das migrations em banco isolado.
- Testes autenticados de RLS, isolamento entre workspaces e Storage.
- Upload/download de documentos contratuais.
- CI completo sobre o head atual.
