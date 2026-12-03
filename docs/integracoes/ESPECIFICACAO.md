# Módulo Integrações — Especificação

## Objetivo
Oferecer um ponto único de consulta e gestão das integrações externas efetivamente utilizadas pelo Jarvas, sem duplicar cadastros ou fluxos de domínio.

## Integrações cobertas
- Pluggy Open Finance: duas aplicações independentes, credenciais por workspace, instituições conectadas, estado de sincronização e sincronização sob demanda.
- BrasilAPI: consultas públicas de CNPJ/CEP usadas no Cadastro Central; não exige chave própria.
- Nuvem/Supabase Storage: cofre pessoal cifrado; status e configuração permanecem no módulo Nuvem.
- Serviços fiscais: processamento dos documentos nos módulos fiscais/financeiros, sem uma segunda base de documentos.

## Regras
- Credenciais Pluggy são validadas no servidor e armazenadas em `finance_provider_credentials`, inacessíveis ao cliente por RLS.
- Itens conectados são armazenados em `finance_provider_items` e pertencem ao workspace.
- A tela de Integrações não retorna Client Secret nem cria cópias de instituições, contas, transações ou documentos.
- Sincronização usa a rotina oficial Open Finance e atualiza os dados financeiros existentes.
- APIs públicas são identificadas como serviços sem credenciais; não exibir status de conexão inexistente.
