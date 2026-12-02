# Especificação — Módulo Renda Extra & Entregas

Status: especificação inicial aprovada para orientar modelagem; nenhuma migração ou dado operacional foi criado nesta etapa.

## Objetivo
Registrar atividades remuneradas extras e entregas, medir resultado econômico real e permitir comparar plataformas, turnos, rotas e veículos sem duplicar lançamentos nos módulos Financeiro ou Planejamento Orçamentário.

## Escopo funcional
- Atividades por plataforma: Mercado Livre, Amazon, Shopee, Uber, 99, serviço particular e outras configuráveis.
- Registro de jornada/turno: data, início/fim, horas, plataforma, quantidade de pacotes/paradas, km inicial/final, km total, observações e situação.
- Registro de remuneração: valor bruto, adicionais, descontos da plataforma, gorjetas e data efetiva de pagamento.
- Despesas operacionais ligadas a uma jornada ou avulsas: combustível, pedágio, alimentação em serviço, estacionamento, lavagem, manutenção e outras; meio de pagamento e comprovante.
- Cadastro de veículos e perfil de custos.
- Calculadora de custo total por km, custo por jornada, lucro líquido, lucro/hora e lucro/km.
- Painel e relatórios por período, plataforma, veículo e tipo de serviço.
- Anexos em Storage privado com autorização por workspace e usuário.

## Método de custo veicular
Separar custos variáveis por km (combustível, óleo/filtros, pneus e itens parametrizáveis) dos custos fixos rateados pela quilometragem do período (IPVA/licenciamento, seguro, manutenção, lavagens e outros). Incluir depreciação por custo de aquisição menos valor residual dividido pela vida útil ou quilometragem projetada. Permitir custo de oportunidade e juros de financiamento como componentes configuráveis, sem obrigar seu uso. Exibir a composição e as premissas; não esconder estimativas dentro de um único valor.

Fórmulas-base:
- combustível/km = preço do litro ÷ consumo km/l;
- item variável/km = custo de reposição ÷ intervalo de reposição em km;
- fixo/km = total anual do componente ÷ km anual estimado;
- depreciação/km = (aquisição − residual) ÷ km projetada;
- custo veicular/km = soma dos componentes ativos;
- custo da jornada = km da jornada × custo/km;
- resultado líquido = remuneração bruta − descontos − despesas diretas − custo veicular da jornada;
- lucro/hora = resultado líquido ÷ horas efetivas;
- lucro/km = resultado líquido ÷ km percorridos.

Valores monetários persistidos em centavos inteiros. Quantidades e taxas usam precisão decimal adequada. Validar divisão por zero, valores negativos e arredondamento.

## Integrações e limites
- O módulo é proprietário dos registros operacionais de jornadas, remunerações, despesas operacionais e veículos.
- Não criar lançamentos financeiros automaticamente nem alterar Financeiro/Orçamento.
- Preparar integração explícita e idempotente para transferir recebimentos efetivamente pagos ao Financeiro, somente mediante ação do usuário e com vínculo de origem para impedir duplicidade.
- Despesas operacionais permanecem no módulo; não replicar despesas no Financeiro nesta fase.
- Agenda poderá receber compromissos de turnos somente por integração explícita posterior; não duplicar registros de agenda.
- Usar workspaces e memberships da fundação atual, nunca o modelo legado isolado por user_id.
- RLS por workspace com verificação de membership/role, autoria e escopo em todas as tabelas e Storage.

## Modelo de dados proposto
1. extra_income_vehicles: veículo, dados de identificação não sensíveis, parâmetros de consumo, quilometragem estimada e vida útil.
2. extra_income_vehicle_cost_items: componentes de custo fixo/variável, periodicidade, valores e validade.
3. extra_income_shifts: jornada/serviço, plataforma, veículo, horários, km, métricas e status.
4. extra_income_earnings: remuneração da jornada, componentes brutos, descontos e pagamento.
5. extra_income_expenses: despesas vinculadas ou avulsas, categoria, valor, data, forma de pagamento e comprovante.
6. extra_income_files: metadados e vínculo seguro de anexos.
7. Views/RPCs de consolidação somente leitura ou operações atômicas quando necessárias; cálculos críticos validados no servidor.

Todas as tabelas devem conter workspace_id, created_by e timestamps apropriados; chaves estrangeiras compostas devem impedir vínculos entre workspaces. Auditoria para alterações relevantes e imutabilidade de eventos financeiros confirmados quando aplicável.

## Regras de negócio
- Jornada pode ser planejada, em andamento, concluída ou cancelada; remuneração pode estar pendente, parcial ou paga.
- Não considerar remuneração como recebida antes da confirmação do pagamento.
- Diferenciar km totais do hodômetro e km remunerados; permitir informar deslocamento vazio/retorno para que o custo não seja subestimado.
- Uma jornada pode ter múltiplos componentes de remuneração e múltiplas despesas.
- Despesa não pode ser contabilizada duas vezes quando vinculada a jornada.
- Recalcular resultados históricos com snapshot das premissas de custo usadas na jornada; mudanças futuras no perfil do veículo não reescrevem o passado.
- Armazenar moeda em BRL por padrão e manter possibilidade de expansão futura sem misturar moedas.

## Telas previstas
- Visão geral: receita bruta, despesas diretas, custo veicular, lucro líquido, horas, km e comparativos.
- Jornadas: lista, filtros, cadastro, detalhe e status.
- Veículos e custos: cadastro, componentes e simulador de custo/km.
- Despesas: lançamentos e comprovantes.
- Relatórios: por período, plataforma, veículo, lucro/hora e lucro/km.

## Segurança e qualidade
- RLS habilitado em todas as tabelas; grants mínimos.
- Sem service role no cliente, sem bucket público e sem credenciais no repositório.
- Operações financeiras atômicas e idempotentes.
- Índices para workspace/data, plataforma/status e vínculos.
- Testes unitários de fórmulas, arredondamento, cenários de custo, jornadas sem km/horas, despesas e pagamentos parciais.
- Testes de integração para RLS, isolamento entre workspaces, Storage e idempotência.
- CI obrigatório: lint, testes e build.
- Migração aplicada no Supabase somente após revisão da modelagem e validação em branch; atualizar tipos gerados após aplicação.

## Não escopo nesta fase
- Integração automática com APIs de marketplaces ou apps de transporte.
- Rastreamento GPS contínuo.
- Importação automática de extratos.
- Lançamento automático no Financeiro.
- Notificações externas ou automações de terceiros.
