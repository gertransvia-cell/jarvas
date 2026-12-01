# Planejamento Orçamentário

## Objetivo
Camada independente de consolidação e inteligência financeira. Consulta receitas,
obrigações, despesas anuais, contratos, parcelas e faturas já controlados pelo Jarvas,
mas não cria nem altera lançamentos nesses módulos.

Mantém apenas os seus próprios dados: categorias e subcategorias, previsões mensais,
benefícios, metas, provisões e simulações.

## Princípios
1. Uma origem financeira é contabilizada uma única vez. Espelhos são deduplicados por
   identificadores técnicos, nunca por semelhança de nome ou valor.
2. Previsões são independentes dos compromissos existentes e podem mudar sem alterar
   a origem financeira.
3. Receitas possíveis não entram na projeção-base; receitas confirmadas e prováveis
   são identificadas separadamente.
4. Cartões, empréstimos e cheque especial são financiamento, nunca renda.
5. Benefícios são recursos restritos à finalidade e categoria permitidas; não são
   dinheiro livre. Saldo previsto e saldo efetivo são acompanhados separadamente.
6. Resultado orçamentário e fluxo de caixa são indicadores diferentes.
7. O módulo é somente consumidor das fontes financeiras existentes. Não envia
   lançamentos a Receitas, Despesas, Cartões ou Empréstimos.

## Indicadores
- Superávit/déficit orçamentário: receitas previstas menos obrigações e necessidades
  previstas, abatidos os benefícios aplicáveis.
- Superávit/déficit de caixa: recebimentos e pagamentos efetivos, mais necessidades
  efetivamente realizadas e cobertas por benefícios efetivamente utilizados.
- Crédito usado para fechar o mês: registrado por competência, origem e finalidade,
  sem ser somado às receitas.
- Crédito usado para compra planejada: apresentado separadamente do crédito usado
  para cobrir insuficiência mensal.
- Necessidade não financiada: déficit efetivo de caixa ainda não coberto por crédito
  utilizado especificamente para fechar o mês.

## Fontes existentes mapeadas
- Receitas: revenue_entries e seus vínculos a fontes e contratos.
- Despesas anuais: annual_expenses e annual_expense_months.
- Pagamentos e baixas: finance_bills, com vínculo técnico a despesas anuais.
- Dívidas parceladas: installment_contracts e installment_entries.
- Cartões: finance_account_profiles e finance_card_closed_invoices, além das
  previsões de parcelas já suportadas pelo conector Open Finance.
- O módulo deve respeitar os vínculos já existentes para não somar novamente
  faturas, parcelas e despesas anuais espelhadas.

## Dados próprios a implementar
- Categorias e subcategorias personalizáveis.
- Previsões por competência e subcategoria, com valores independentes por mês.
- Benefícios e regras de elegibilidade por categoria.
- Movimentações de benefícios: créditos previstos/recebidos, utilização prevista/real,
  vencimentos e ajustes auditáveis.
- Registro analítico de uso de crédito: mês, valor, origem e finalidade.
- Metas, reservas e provisões.
- Cenários independentes dos dados oficiais.

## Horizonte
Curto prazo: fluxo mensal, vencimentos, benefícios e risco de falta de caixa.
Médio prazo: compromissos anuais, dívidas, sazonalidade e metas.
Longo prazo: cenários, evolução do endividamento, reservas e capacidade futura.

## Segurança e persistência
Toda tabela nova deve ser isolada por user_id, com RLS baseado em auth.uid().
Migrações ficam versionadas em supabase/migrations/, mas a aplicação no Supabase/
Lovable Cloud depende do fluxo autorizado com LOVABLE_DB_MIGRATION_URL.
Tipos gerados não devem ser editados manualmente; devem ser regenerados após a
aplicação da migração.

## Primeira etapa técnica
O motor puro em src/lib/finance/planning-engine.ts calcula saldos planejados e
efetivos de benefícios, utilização limitada à disponibilidade e à elegibilidade,
resultado orçamentário e resultado efetivo de caixa, superávit, déficit e crédito
usado para fechar o mês separado de crédito para compras.
O motor não acessa banco de dados, não executa gravações e não depende de UI.
