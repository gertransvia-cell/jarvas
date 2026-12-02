# Módulo Contratos — Modelo de dados

- `contracts`: cadastro principal, status, objeto, vigência, renovação, valor e referência financeira opcional.
- `contract_parties`: papéis e snapshot de identificação/contato das partes.
- `contract_obligations`: entregas, marcos, prazos e lembretes.
- `contract_amendments`: aditivos versionados e imutáveis.
- `contract_documents`: metadados de arquivos privados.
- `contract_events`: linha do tempo append-only.

Todas as tabelas têm `workspace_id`; FKs compostas impedem vínculos entre workspaces. RLS usa `private.has_workspace_permission(workspace_id, ...)`.

Valores são `bigint` em centavos. Datas contratuais são `date`; registros técnicos são `timestamptz`. Status e tipos usam CHECKs.

Aditivos e eventos são insert-only. Contratos assinados não sofrem DELETE. Documentos ficam no bucket privado `contract-documents`, no caminho `{workspace_id}/{user_id}/{contract_id}/{uuid}-{filename}`; nunca armazenar URL pública.
