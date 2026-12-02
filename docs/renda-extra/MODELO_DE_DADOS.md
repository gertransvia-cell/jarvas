# Renda Extra — Modelo de dados (v1)

## Decisões estruturais
- O módulo é multi-tenant por `workspace_id`; não usa tabelas legadas com `user_id` como dono.
- A autorização usa `private.has_workspace_permission` e as permissões `extra_income.read` / `extra_income.write`.
- Valores monetários são armazenados em centavos inteiros (`bigint`); quilometragem, horas e taxas usam `numeric`.
- O bucket `extra-income-files` é privado e separado de qualquer bucket preexistente. O caminho é `{workspace_id}/{user_id}/{uuid}.{ext}`.
- O banco não cria lançamentos em Financeiro nem altera Planejamento Orçamentário.
- A integração financeira permanece fora desta migração; quando implementada, será explícita, atômica e idempotente.

## Entidades
| Tabela | Responsabilidade |
| --- | --- |
| `extra_income_vehicles` | Veículos e premissas gerais de uso/depreciação |
| `extra_income_vehicle_cost_items` | Componentes de custo fixo, variável, reposição, financiamento e oportunidade |
| `extra_income_platforms` | Plataformas configuráveis por workspace |
| `extra_income_shifts` | Jornada, horário, odômetro, km, horas e snapshot de custo/km |
| `extra_income_earnings` | Componentes de remuneração, adicionais, gorjetas e descontos |
| `extra_income_earning_payments` | Pagamentos parciais ou integrais efetivamente recebidos |
| `extra_income_expenses` | Despesas diretas operacionais |
| `extra_income_files` | Metadados de comprovantes associados a jornada ou despesa |
| `extra_income_shift_totals` | View agregada com totais, custo veicular e resultado líquido |

## Regras de integridade
- FKs compostas por `(workspace_id, id)` impedem vínculos entre workspaces.
- Remunerações e despesas são itens separados e múltiplos por jornada.
- Pagamentos são eventos próprios, somente de inserção, para suportar recebimentos parciais; o valor recebido não é presumido pelo lançamento de remuneração. O banco impede pagamentos acima do valor devido e alterações/exclusões que invalidem pagamentos confirmados.
- A view calcula o resultado líquido subtraindo descontos de plataforma, despesas diretas e custo veicular estimado.
- O custo/km aplicado à jornada é um snapshot, preservando o histórico quando as premissas do veículo mudarem.
- `net_per_hour_cents` e `net_per_km_cents` retornam nulo quando o divisor é zero.
- Comprovantes aceitam PDF/JPEG/PNG/WebP, até 10 MiB, em bucket privado.

## Segurança
- RLS habilitada em todas as tabelas do módulo.
- Leitura exige `extra_income.read`; escrita exige `extra_income.write`.
- Inserções exigem `created_by = auth.uid()`.
- Storage exige permissão do workspace e, para gravar/alterar/excluir, pasta do usuário autenticado.
- A view usa `security_invoker = true` para respeitar RLS das tabelas base.

## Limites desta versão
- Sem integração automática com Financeiro, Agenda ou marketplaces.
- Sem importação de extratos ou GPS.
- A rotina de transferência financeira e auditoria de eventos confirmados será desenhada em etapa própria, antes de ser exposta na interface.


## Implantação e validação
- Migração `renda_extra_core` aplicada ao projeto Supabase `jarvas-production` e registrada no histórico de migrações.
- Verificação pós-implantação: oito tabelas-base presentes; RLS habilitada nas oito; políticas específicas de leitura/escrita presentes; eventos de pagamento com somente SELECT/INSERT; bucket de comprovantes privado com limite de 10 MiB e MIME allowlist.
- Funções de proteção de pagamentos instaladas como SECURITY INVOKER.
- O Supabase Security Advisor também reporta avisos preexistentes de Auth e funções SECURITY DEFINER do módulo Financeiro; nenhum desses avisos foi introduzido pelas funções novas de Renda Extra.
- Teste SQL com papel `authenticated` e JWT simulado: consulta autorizada ao workspace próprio executou sem erro e consulta a workspace alheio retornou zero registros.
- Testes de escrita concorrente de pagamentos e upload/download real de Storage permanecem para a etapa de serviços e interface, quando houver fluxo autenticado de aplicação.
