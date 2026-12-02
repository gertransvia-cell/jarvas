# Módulo Contratos — Especificação funcional

## Objetivo
Manter o cadastro jurídico-operacional de contratos e seus ciclos de vida em um único lugar, sem duplicar recebíveis, parcelas ou movimentos já pertencentes ao Financeiro Geral.

## Limite de domínio
- Este módulo administra instrumentos contratuais, partes, vigência, obrigações, aditivos, documentos, eventos e alertas.
- Contratos de venda parcelada e seus recebimentos continuam tendo como fonte financeira `finance_sales_contracts`, `finance_receivables` e `finance_receipt_events`.
- Quando um instrumento representar uma venda financiada, haverá vínculo explícito com o contrato financeiro. Não haverá cópia de parcelas, pagamentos ou saldos.
- Contatos são selecionados do Cadastro Central. Os dados essenciais da parte são preservados como snapshot no momento do vínculo.

## Funcionalidades
1. Cadastro com código, título, categoria, objeto, resumo, valor opcional em centavos, moeda BRL, assinatura, vigência, renovação, aviso prévio, status e responsável.
2. Partes múltiplas: contratante, contratado, testemunha, fiador/garantidor, interveniente e outros.
3. Ciclo de vida: rascunho, revisão, aguardando assinatura, ativo, suspenso, cumprido, rescindido, expirado e arquivado.
4. Obrigações e marcos com responsável, data prevista, status e antecedência de lembrete.
5. Aditivos versionados, com vigência, descrição, alterações estruturadas e documento relacionado.
6. Documentos privados com metadados e acesso por workspace.
7. Linha do tempo append-only para eventos relevantes.
8. Busca e filtros por código, título, parte, categoria, status, período e vencimento.
9. Alertas de vencimento, renovação e obrigações preparados para integração com Agenda; a Agenda continua sendo a interface de calendário.
10. Integração financeira por referência explícita, sem replicar lançamentos.

## Regras
- Toda entidade operacional é isolada por workspace e protegida por RLS.
- O servidor valida associação ativa e permissão; filtros do cliente não são autorização.
- Valores monetários usam inteiros em centavos; datas contratuais usam `date`.
- Contrato assinado não pode ser apagado fisicamente; correções ocorrem por evento/aditivo e arquivamento.
- Aditivos e eventos são imutáveis.
- Encerramento/rescisão exige data e motivo.
- Não permitir duas partes principais com o mesmo papel no mesmo contrato, mas permitir múltiplas testemunhas e garantidores.
- Documentos nunca usam URL pública; downloads exigem URL assinada após autorização.
- Não criar recebíveis automaticamente sem ação explícita e operação financeira atômica.

## Integrações
- Cadastro Central: seleção de contatos e snapshot.
- Financeiro: vínculo opcional a `finance_sales_contracts`; parcelas e recebimentos continuam sob autoridade financeira.
- Agenda: obrigações e marcos como fonte externa, sem duplicar dados.
- Documentos: bucket privado próprio nesta etapa, preparado para futura consolidação.

## Critérios de aceite
CRUD, isolamento multi-workspace, partes/snapshots, aditivos e eventos append-only, obrigações por janela, Storage privado, nenhuma duplicidade financeira, testes autenticados/RLS/Storage, migração versionada, documentação e CI aprovados.
