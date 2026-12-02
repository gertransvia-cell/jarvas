# Módulo Contratos — Implementação e validação

## Separação de domínios
O Financeiro já possui contratos de venda, recebíveis, parcelas e eventos de recebimento. Este módulo administra o instrumento contratual e pode referenciar `finance_sales_contracts`; não duplica parcelas, pagamentos nem saldos.

## Entregas
- [x] Especificação funcional e fronteira com Financeiro.
- [x] Modelo relacional com isolamento por workspace.
- [x] Migração versionada criada na branch de trabalho.
- [ ] Aplicação da migração após validação do módulo anterior e revisão de dependências.
- [ ] Server functions autenticadas para contratos, partes, obrigações, aditivos e documentos.
- [ ] Interface integrada à navegação e detalhes do contrato.
- [ ] Integração Agenda para obrigações e marcos.
- [ ] Testes unitários, CRUD autenticado, RLS, isolamento, imutabilidade e Storage.
- [ ] Build, lint, testes e CI aprovados.
- [ ] Tipos Supabase regenerados e documentação atualizada com evidências.

## Verificações obrigatórias
1. Confirmar migração e permissões no Supabase oficial.
2. Validar RLS com usuários de workspaces diferentes e múltiplos workspaces.
3. Confirmar que vínculo financeiro não cria cópia de parcelas/recebimentos.
4. Confirmar imutabilidade de aditivos e eventos.
5. Testar upload/download e bloqueio de acesso cruzado no bucket privado.
6. Validar obrigações e alertas na Agenda.
7. Executar lint, testes e build no CI.
