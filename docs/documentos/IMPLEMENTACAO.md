# Módulo Documentos — Implementação e validação

## Entregas
- [x] Modelo de dados remoto para cofre, pastas e arquivos.
- [x] Bucket privado com RLS por proprietário.
- [x] Sincronização da configuração do cofre com Supabase.
- [x] Sincronização de pastas e metadados cifrados.
- [x] Upload de blobs cifrados com IV no envelope.
- [x] Download remoto sob demanda e cache offline.
- [x] Testes unitários do envelope AES-GCM e validação dos parâmetros PBKDF2.
- [x] Validação do proprietário e do caminho remoto antes de upload/download.
- [x] Compatibilidade com cache legado associado ao e-mail autenticado; desbloqueio não impõe nova política de senha a cofres existentes.
- [ ] Aplicar migration após validação em banco isolado.
- [ ] Testar criação/desbloqueio em dispositivo novo, upload, download, cache offline e recuperação após limpar IndexedDB.
- [ ] Testar isolamento de Storage e RLS com duas contas autenticadas.
- [ ] CI completo, build e documentação de evidências.
- [ ] Testes autenticados de recuperação em novo dispositivo e duas contas.

## Limites
- O cofre é pessoal; não compartilhar conteúdo automaticamente com workspaces.
- Arquivos contratuais permanecem no bucket privado do módulo Contratos.
- Não migrar dados antigos automaticamente nem apagar o cache local do usuário durante a implantação.
- A migration ainda não foi aplicada ao Supabase de produção.


## Compatibilidade de cache anterior
- A versão anterior guardava configuração e metadados apenas no IndexedDB e identificava o cofre pelo e-mail.
- Após desbloqueio bem-sucedido, quando o e-mail do cofre legado corresponde à conta autenticada, os metadados locais são associados ao UUID atual e sincronizados sem trocar a chave mestra.
- Nomes de pastas da versão antiga podem não ser recuperáveis porque eram cifrados com uma chave de pasta que não era persistida; os arquivos permanecem cifrados e recuperáveis.
- Registros locais sem proprietário reconhecido não são sincronizados nem exibidos para outra conta. Configurações locais são armazenadas por proprietário.
