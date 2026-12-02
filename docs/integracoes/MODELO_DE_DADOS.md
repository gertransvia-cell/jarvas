# Módulo Integrações — Modelo de dados

O módulo não cria uma segunda tabela genérica de conexões. Reutiliza as fontes oficiais:
- `finance_provider_credentials`: credenciais Pluggy por workspace/provedor/slot, acessíveis apenas pelo service role.
- `finance_provider_items`: instituições conectadas, status, slot e sincronização por workspace.
- `finance_accounts`, movimentos, recebíveis e faturas: dados financeiros sincronizados pelo módulo Financeiro.

O overview agrega apenas estado e nomes das conexões; nenhum segredo é retornado. BrasilAPI é serviço público sem credenciais próprias. Nuvem mantém seu modelo pessoal separado.
