# Módulo Documentos — Especificação

## Objetivo
Consolidar a Nuvem como cofre pessoal de documentos com criptografia ponta a ponta, sincronização entre dispositivos e cache offline.

## Fronteira de domínio
- A Nuvem é um cofre pessoal, privado por usuário e sem compartilhamento automático com workspaces.
- Documentos anexados a contratos permanecem no domínio Contratos, em bucket privado com autorização por workspace. Não copiar esses arquivos para o cofre pessoal.
- O servidor armazena somente configuração criptográfica cifrada, metadados cifrados e blobs cifrados. Não recebe senha, chave mestra em claro, nome de arquivo em claro ou MIME em claro.

## Funcionalidades
1. Criar e desbloquear cofre usando senha forte.
2. Derivar chave com PBKDF2-SHA-256 e 250.000 iterações.
3. Criptografar conteúdo com AES-256-GCM e chave aleatória por arquivo.
4. Proteger a chave de cada arquivo com a chave mestra do cofre.
5. Criptografar nome e MIME do arquivo.
6. Sincronizar configuração do cofre, pastas, metadados e blobs com Supabase.
7. Manter IndexedDB como cache offline, nunca como única cópia persistente.
8. Baixar blobs cifrados sob demanda, validar envelope IV+ciphertext e decifrar somente no cliente.
9. Armazenar blobs em bucket privado e metadados em tabelas com RLS por proprietário.
10. Bloquear o cofre manualmente ou por inatividade.

## Segurança
- RLS exige `owner_id = auth.uid()` em todas as tabelas.
- Storage usa caminho `{user_id}/cloud/{file_id}.enc` e política por proprietário.
- Bucket `cloud-docs` é privado e aceita somente `application/octet-stream`.
- Nomes, MIME e chaves de arquivo são cifrados; tamanho e timestamps são metadados operacionais.
- O envelope remoto contém IV de 12 bytes seguido do ciphertext autenticado.
- Nunca criar URL pública ou persistir URL assinada.
