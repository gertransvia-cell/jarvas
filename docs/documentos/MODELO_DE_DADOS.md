# Módulo Documentos — Modelo de dados

- `cloud_vaults`: uma configuração JSONB cifrada por proprietário; contém KDF, salt e chave mestra embrulhada, nunca senha.
- `cloud_folders`: hierarquia por proprietário com nome cifrado e IV.
- `cloud_files`: metadados por proprietário; nome, MIME e chave de conteúdo cifrados; tamanho, blob_id e caminho remoto para sincronização.
- `storage.buckets.cloud-docs`: bucket privado contendo envelope binário IV+ciphertext.

Todas as tabelas usam `owner_id` ligado a `profiles.id`, RLS por `auth.uid()` e FKs compostas para impedir referências entre proprietários. O Storage exige o UUID do proprietário como primeiro segmento do caminho.

O IndexedDB mantém cache local da configuração, pastas, metadados e blobs; Supabase é a fonte persistente entre dispositivos.
