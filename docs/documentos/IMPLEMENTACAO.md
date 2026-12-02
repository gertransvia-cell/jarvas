# Módulo Documentos — Implementação e validação

## Entregas
- [x] Modelo de dados remoto para cofre, pastas e arquivos.
- [x] Bucket privado com RLS por proprietário.
- [x] Sincronização da configuração do cofre com Supabase.
- [x] Sincronização de pastas e metadados cifrados.
- [x] Upload de blobs cifrados com IV no envelope.
- [x] Download remoto sob demanda e cache offline.
- [x] Testes unitários do envelope AES-GCM.
- [ ] Aplicar migration após validação em banco isolado.
- [ ] Testar criação/desbloqueio em dispositivo novo, upload, download, cache offline e recuperação após limpar IndexedDB.
- [ ] Testar isolamento de Storage e RLS com duas contas autenticadas.
- [ ] CI completo, build e documentação de evidências.

## Limites
- O cofre é pessoal; não compartilhar conteúdo automaticamente com workspaces.
- Arquivos contratuais permanecem no bucket privado do módulo Contratos.
- Não migrar dados antigos automaticamente nem apagar o cache local do usuário durante a implantação.
- A migration ainda não foi aplicada ao Supabase de produção.
