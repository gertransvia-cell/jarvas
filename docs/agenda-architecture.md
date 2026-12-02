# Agenda e compromissos — arquitetura JARVAS

## Regras funcionais preservadas

- A Agenda mantém o calendário mensal com seleção do dia, navegação entre meses/anos e atalho para Hoje.
- O calendário combina feriados públicos do Brasil/DF, compromissos pessoais e eventos financeiros lidos do Financeiro Geral.
- A Agenda não cria nem altera receitas, despesas, pagamentos ou recebimentos. Ela apenas consulta as fontes financeiras nativas.
- O diretório central de contatos é aberto pelo botão **Contatos** dentro da Agenda.
- Aniversários são derivados automaticamente do campo de nascimento de contatos ativos e repetem anualmente. Não é necessário duplicar o cadastro do contato na Agenda. O cadastro permite ativar/desativar o lembrete anual e os avisos antecipados de 15, 7, 3 e 1 dia.
- Eventos pessoais: aniversário, trabalho, compromisso, evento, lista de atividades e lista de compras.
- Recorrências: não repete, diária, semanal, mensal, anual, escala 12×36 e escala personalizada por datas selecionadas.
- Lembretes: ativáveis por registro; sem estrela, no próprio dia; com estrela, 15, 7, 3 e 1 dias antes e no próprio dia.
- Trabalho: horário de entrada/saída, intervalo e escala 12×36 ou dias personalizados.
- Listas de atividades e compras permitem marcar itens por ocorrência.
- Compras são agrupadas por loja, exibem quantidade, preço unitário, total por item, subtotal por loja e total da lista.
- Anotações permitem criar, editar, fixar, arquivar, desarquivar e excluir; importação local antiga é best-effort e não remove a origem local.
- Relógio oferece hora de Brasília, alarmes com repetição por dia, tons, adiar por cinco minutos, cronômetro, voltas e temporizador.
- Calculadora oferece modo normal/científico, DEG/RAD e histórico sincronizado.
- Relógio, calculadora, compras e anotações ficam acessíveis no menu **Agenda → Ferramentas**; não são entradas independentes da barra lateral. Contatos permanecem no botão próprio da Agenda.
- A interface mantém os componentes e o padrão visual já utilizados no projeto.

## Modelo de dados nativo

- `agenda_records`: eventos, escalas, atividades e listas, com `workspace_id` e `created_by`.
- `agenda_checks`: estado de conclusão por item e data de ocorrência.
- `agenda_notes`: anotações privadas por usuário e workspace.
- `agenda_tool_state`: alarmes, preferências do relógio e histórico da calculadora, por usuário e workspace.
- `contacts`: fonte oficial dos aniversários; associação protegida por chave composta de contato e workspace.

## Segurança e isolamento

Todas as novas tabelas têm RLS e policies de leitura/escrita baseadas em `private.has_workspace_permission` e nas permissões existentes `agenda.read` / `agenda.write`. Registros pessoais exigem também que o criador seja o usuário autenticado. Os checks validam que o registro relacionado pertence ao mesmo usuário e workspace. Estados de ferramentas são exclusivos do usuário.

## Integração financeira

A Agenda consulta `finance_receivable_balances`, `finance_obligation_balances`, `finance_receipt_events` e `finance_payment_events`. Vencimentos em aberto aparecem na data prevista; recebimentos e pagamentos aparecem nas datas efetivas. Nenhuma escrita é realizada no Financeiro.

## Limites de notificações

Os lembretes pessoais são calculados e exibidos no calendário. Alarmes sonoros e notificações do navegador funcionam enquanto a aplicação está aberta; notificações em segundo plano com o navegador fechado exigiriam um serviço de push dedicado, que não faz parte desta etapa.
