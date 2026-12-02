# Diretrizes de engenharia do JARVAS

## Governança e arquitetura

- GitHub é a fonte oficial do código e do histórico. Supabase é a plataforma oficial de backend e banco de dados.
- Não há dependência operacional do Lovable. Não orientar alterações pelo editor Lovable, conectores Lovable, Lovable Cloud ou chaves Lovable.
- Não reescrever histórico publicado nem fazer force push sem solicitação explícita.
- O banco de dados do JARVAS será construído do zero. Bancos, schemas e migrações anteriores são apenas referência funcional; nunca importar ou executar migrações antigas automaticamente.
- A arquitetura inicial atende um usuário e um workspace pessoal, mas deve estar preparada para múltiplos usuários, workspaces e papéis.
- Supabase Auth é a autoridade de identidade. Não criar um sistema paralelo de senhas/autenticação.
- Dados operacionais devem ter escopo de workspace e políticas RLS apropriadas. Não confiar apenas em filtros no frontend.
- Segredos devem permanecer no servidor ou no gerenciador de segredos. Nunca expor service-role/secret keys no navegador, commits ou logs.
- Toda alteração de schema exige migração versionada, revisão, aplicação controlada no projeto oficial e verificação posterior. Não executar SQL de migrações herdadas.
- Não alterar arquivos gerados manualmente sem antes identificar e corrigir sua fonte geradora.
- Não declarar implementação ou teste concluído sem evidência verificável.

## Projeto Supabase oficial

- Nome: `jarvas-production`
- Project ref: `kbuzlkpherapzatdyydb`
- Região: `sa-east-1` (São Paulo)
- PostgreSQL 17

## Regras funcionais existentes a preservar

- Pluggy (Open Finance) calls run only in server functions; credentials are scoped to workspace in `finance_provider_credentials` and read only with server privileges, with environment-variable fallback where configured. Secrets must never reach the browser.
- AppShell shares navigation between the desktop sidebar and a mobile Sheet drawer; close the drawer on navigation so every destination remains reachable.
- The /despesas parent renders its monthly page only on an exact match and otherwise renders Outlet, so annual and installment child pages can display independently.
- Revenue uses user-scoped records and transaction functions for receipts and contract creation; append-only receipt events preserve originals and audited corrections separately from expense history.
- RevenueWorkspace separates source registration, annual receivables, installment contracts and receipt history; all views reuse revenue records and receipt dialogs so expense records never enter revenue history.
- Contract installments are calculated in integer cents from total less down payment; the same plan helper validates browser previews and server creation to preserve totals.
- Contract detail lives at /contratos-receitas/$contractId and reuses revenue receipts; completion requires every installment to cover its agreed amount.
- Monetary correction for IPCA and IGP-M is compounded from official SGS reference months from due month through the month preceding payment, bounded by the latest published observation; custom indices require explicit rates and interest uses a 30-day basis.
- Invoice PDFs are generated client-side from server-validated quotes and Pix payloads from pix-utils; prepare the file before the download click to preserve mobile activation.
- Agenda presentation uses a browser-safe holiday library and pure helpers for public holidays, actual payment/receipt dates, and current/future/past grouping; reuse existing financial reads rather than duplicating storage.
- Personal agenda records are user-owned; recurrence and reminder occurrences are derived with date-fns, and checklist completion is stored per occurrence so recurring lists remain independent.
- Agenda labels incoming revenue as payment on the received date (expected date until received) and expenses only as due items; holidays remain separate from daily activity rows to avoid duplicate display.
- Annual receivables include both source and contract entries grouped by due month; the same revenue records keep the annual grid and contract details consistent.
- Annual receipt actions target the existing entry ID; source edits use an owner-scoped atomic RPC to rebuild only unpaid projections and preserve confirmed receipt history.
- Saved invoice recipients are user-owned records; IBGE supplies municipality choices with a bundled Brazilian municipality catalogue fallback for outages, and only Pix payload fields are normalized to protocol lengths so PDFs and saved names remain complete.
- Provider API keys are stored in server-only tables instead of client-readable storage.

## Segurança Supabase

- Ativar RLS em tabelas de schemas expostos e criar políticas com autorização real por workspace/membership.
- Não usar `user_metadata` como fonte de autorização; esses dados são editáveis pelo usuário.
- Políticas UPDATE devem validar tanto `USING` quanto `WITH CHECK`.
- Views expostas devem considerar `security_invoker = true` quando aplicável.
- Funções privilegiadas devem ser mínimas, revisar grants e search_path e nunca ser usadas para contornar políticas mal definidas.
- Nunca conceder acesso público por conveniência. Separar autenticação, autorização e privilégios administrativos.

## Fundação inicial implementada

- O schema inicial JARVAS contém `profiles`, `workspaces`, `workspace_members`, `roles`, `permissions`, `role_permissions` e `audit_logs`.
- Toda tabela exposta da fundação tem RLS habilitado. A associação ativa ao workspace é a base de isolamento.
- O primeiro Owner é criado somente após existir um usuário em Supabase Auth, por meio do RPC `public.bootstrap_first_owner`, executável exclusivamente por `service_role` e chamado apenas por código confiável no servidor.
- Nunca permitir que signup público escolha papel, workspace ou propriedade. O trigger de Auth cria somente o perfil básico.
- O arquivo `src/integrations/supabase/foundation.types.ts` é gerado a partir do schema oficial da fundação. Não editar manualmente; regenerar após mudanças no banco.
- As tabelas legadas ainda descritas em `types.ts` não fazem parte do banco novo. Não usá-las como se já estivessem migradas.
- Índices de chaves estrangeiras fazem parte da migração de fundação.

- O diretório central de contatos usa a tabela `public.contacts`, com registros de pessoas e empresas por workspace; leitura e escrita dependem das permissões `contacts.read` e `contacts.write`.
- Alterações de contatos geram trilha de auditoria no banco; payloads de auditoria omitem telefone, e-mail, documento, observações, site e data de nascimento.
- O módulo de contatos não deve consultar tabelas legadas `personal_contacts`; integração com aniversários da Agenda será feita quando o módulo Agenda for migrado para o schema nativo.


## Finance Geral nativo

- O módulo financeiro usa `finance_accounts`, `finance_cards`, `finance_movements`, `finance_revenue_sources`, `finance_receivables`, `finance_sales_contracts`, `finance_expense_sources`, `finance_obligations`, `finance_loans` e os eventos financeiros correspondentes.
- Valores monetários são armazenados como inteiros em centavos. Não usar ponto flutuante para cálculos financeiros; arredondamento e distribuição de parcelas devem preservar cada centavo.
- Todo movimento próprio deve identificar a conta de origem/destino e a contraparte (rótulo ou contato), além da categoria e do módulo de origem.
- Lançamentos importados da Pluggy permanecem em `finance_provider_transactions` como evidência externa. Nunca os copiar automaticamente para `finance_movements`; conciliar por conta, direção, identificadores e valores para evitar duplicidade.
- Compra no cartão é registrada uma vez como movimento de dívida do cartão. As parcelas futuras são projeções de competência; uma fatura manual/oficial substitui as parcelas projetadas da mesma competência.
- Pagamento de fatura é liquidação entre conta bancária e passivo do cartão, não uma segunda despesa.
- Recebimentos, pagamentos, contratos parcelados, compras de cartão e eventos de empréstimo devem usar RPCs transacionais do banco, com idempotência e validação de saldo em aberto.
- Empréstimos recebidos e concedidos são controlados separadamente das receitas e despesas operacionais. Juros, principal e taxas são discriminados nos eventos.
- Movimentos postados/liquidados são imutáveis. Correções devem usar movimento compensatório, preservando a trilha histórica.
- Projeções mensais devem consolidar obrigações e faturas, abatendo sobreposições somente quando houver vínculo explícito.
- Conexões Open Finance são armazenadas no escopo do workspace. Credenciais Pluggy ficam acessíveis apenas ao `service_role`; desconectar uma instituição preserva o histórico importado.


## Regras do módulo financeiro nativo

- O schema financeiro oficial é composto por tabelas `finance_*` com `workspace_id`; nunca reintroduzir as tabelas pessoais legadas como fonte de verdade.
- O Financeiro Geral reúne carteiras/contas, cartões, receitas, contratos de venda, parcelas, despesas/obrigações, empréstimos, movimentos e Open Finance.
- Todo movimento deve preservar origem e destino: contas, cartão, pessoa/empresa, rótulo, módulo e entidade de origem sempre que aplicável.
- Receitas de contrato usam `finance_sales_contracts`, `finance_receivables` e `finance_receipt_events`. Preservar planos por quantidade ou valor, remanescente na primeira/última parcela, juros, multa, índice de correção, renegociação, descontos, pagamentos parciais e histórico.
- Cálculos de IPCA/IGP-M devem usar séries oficiais do Banco Central; taxa manual só quando explicitamente escolhida. O servidor recalcula e valida a taxa antes de gravar.
- Recebimentos, pagamentos, liquidações de empréstimos e conciliações são operações atômicas via RPC validada. Não conceder INSERT direto nas tabelas de eventos financeiros.
- Ajustes de recebíveis registram histórico imutável; descontos negociados reduzem o principal em aberto sem apagar o valor original do contrato.
- Documentos financeiros ficam no bucket privado `finance-documents`, com caminhos e metadados vinculados ao workspace e ao contrato/parcela.
- Contas e cartões podem ser cadastrados manualmente ou sincronizados via Pluggy/Open Finance. A sincronização deve ser idempotente e nunca duplicar lançamentos.
- Conciliação Open Finance deve relacionar cada transação externa a um ou mais movimentos internos, com alocação auditada e opção de desvinculação por RPC.
- Projeção de faturas: faturas confirmadas substituem a projeção de parcelas do mesmo cartão/período; não somar as duas fontes. Obrigações vinculadas à fatura também são abatidas para evitar dupla contagem.
- As views `finance_monthly_receivables` e `finance_monthly_commitments` são a base de leitura da previsão financeira e do futuro módulo orçamentário. O módulo orçamentário consome esses dados; não deve alterar os registros financeiros.
- Não aplicar migrações legadas do Lovable. Toda evolução financeira deve ser uma migração nova, revisada e versionada no GitHub antes da aplicação ao Supabase.


## Módulo Contratos

- O módulo `contracts` administra instrumentos jurídicos-operacionais, partes, vigência, obrigações, aditivos, documentos e eventos.
- Não duplicar contratos de venda, parcelas, recebimentos ou movimentos do Financeiro: usar vínculo explícito com `finance_sales_contracts`, mantendo `finance_receivables` e `finance_receipt_events` como fontes financeiras oficiais.
- Partes devem poder referenciar `contacts` e preservar snapshot legal/contato no contrato.
- Aditivos e eventos são append-only; contratos assinados não são apagados fisicamente.
- Documentos contratuais ficam em bucket privado, com caminho por workspace/usuário/contrato e download autorizado.
- Obrigações e marcos devem ser disponibilizados à Agenda como fonte externa, sem duplicar registros de calendário.
- Toda tabela deve ter `workspace_id`, RLS e permissões `contracts.read` / `contracts.write`; o servidor valida membership e papel ativo.
- Valores são inteiros em centavos; datas contratuais são `date`.


## Módulo Documentos / Nuvem

- A Nuvem é um cofre pessoal e privado por usuário; não compartilhar automaticamente arquivos com workspaces.
- O conteúdo, nomes, MIME e chaves por arquivo são cifrados no cliente. O servidor armazena apenas configuração criptográfica embrulhada, metadados cifrados e blobs cifrados.
- Usar AES-256-GCM, IV aleatório de 12 bytes e PBKDF2-SHA-256 com os parâmetros versionados no cofre.
- O bucket `cloud-docs` é privado; caminho `{auth.uid()}/cloud/{file_id}.enc`; RLS exige proprietário.
- IndexedDB é cache offline; Supabase mantém cópia persistente de configuração, pastas, metadados e blobs.
- O envelope binário remoto deve preservar IV e ciphertext; nunca enviar apenas ciphertext sem IV.
- Não enviar nomes, MIME, senha ou chave mestra em claro para Supabase.
- Documentos de contratos continuam no domínio Contratos, com acesso por workspace; não duplicar esses arquivos no cofre pessoal.


## Módulo Integrações

- Reutilizar as tabelas oficiais de cada domínio; não criar um segundo catálogo de conexões que duplique estado.
- Open Finance usa `finance_provider_credentials` e `finance_provider_items` por workspace. Nunca usar as tabelas legadas `pluggy_credentials`, `pluggy_secondary_credentials` ou `pluggy_items`.
- Client ID/Client Secret são validados e utilizados apenas no servidor; credenciais ficam inacessíveis ao cliente por RLS e service role.
- O painel de integrações mostra status, erros e última sincronização sem devolver segredos.
- Sincronização Open Finance deve chamar a rotina oficial do módulo Financeiro; não duplicar contas, transações, faturas ou recebíveis.
- APIs públicas sem chave devem ser identificadas como serviços públicos, não como conexões autenticadas.
