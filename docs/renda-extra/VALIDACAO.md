# Renda Extra — Registro de validação

## Cobertura automatizada preparada
- Conversão monetária e cálculos de resultado da jornada.
- Custo/km do veículo com combustível, custos variáveis, reposição por intervalo, custos anuais e depreciação.
- Proteção contra divisores inválidos e valor residual superior à aquisição.
- Resolução fail-closed de workspace e autorização do workspace solicitado.

## Banco
- `20261202171819_renda_extra_core` corresponde à versão registrada no histórico do Supabase oficial e já está aplicada.
- `20261202172000_extra_income_payment_idempotency` está versionada no Git e ainda não foi aplicada.
- A aplicação da migration adicional deve ocorrer após validação isolada e autorização para alterar o banco operacional.

## Ainda não atestado
- Testes autenticados de RLS e isolamento entre workspaces.
- Concorrência real do RPC de pagamentos com chaves idempotentes iguais e diferentes.
- Upload/download do bucket privado de comprovantes.
- CI completo sobre o head atual.
