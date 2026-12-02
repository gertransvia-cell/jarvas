# Documentos e Integrações — Registro de validação

## Cobertura automatizada preparada
- Cifragem AES-GCM e validação dos envelopes criptográficos.
- Limites dos parâmetros PBKDF2 e validação de salt/IV/chave cifrada.
- Filtro de parcelas Open Finance por metadados e descrição.
- Resolução fail-closed de workspace.

## Segurança preparada
- Cofre pessoal com chaves derivadas no cliente, blobs cifrados e bucket privado.
- Cache legado associado somente após correspondência do e-mail autenticado.
- Credenciais Pluggy acessadas no servidor e nunca devolvidas ao navegador.
- Serviço legado que consultava tabelas por usuário removido; tabelas legadas não existem no Supabase oficial.

## Ainda não atestado
- Aplicação da migration do cofre em banco isolado.
- Testes autenticados com duas contas e recuperação em novo dispositivo.
- Upload/download remoto, cache offline e isolamento do bucket.
- CI completo sobre o head atual.
