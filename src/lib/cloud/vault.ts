/* eslint-disable @typescript-eslint/no-explicit-any -- cloud schema types are regenerated after this migration. */
import { supabase } from "@/integrations/supabase/client";
import {
  createVaultConfig,
  decryptBytes,
  encryptBytes,
  fileToBytes,
  generateAesKey,
  unlockVaultConfig,
  unwrapKeyWithMasterKey,
  wrapKeyWithMasterKey,
  decodeEncryptedPayload,
  encodeEncryptedPayload,
} from "./crypto";
import {
  getEncryptedBlob,
  listFiles,
  listFolders,
  loadVaultConfig,
  migrateLegacyCacheOwner,
  openDb,
  saveEncryptedBlob,
  saveFile,
  saveFolder,
  saveVaultConfig,
} from "./offline-db";
import type {
  CloudFile,
  CloudFolder,
  CloudVaultConfig,
  EncryptedBlob,
  SecurePreview,
} from "./types";

type VaultRuntime = {
  vaultConfig: CloudVaultConfig | null;
  masterKey: CryptoKey | null;
};

const runtime: VaultRuntime = {
  vaultConfig: null,
  masterKey: null,
};

function getStorageErrorMessage(error: unknown, fallback: string): string {
  const text = error instanceof Error ? error.message : String(error ?? "");
  const normalized = text.toLowerCase();

  if (normalized.includes("bucket not found") || normalized.includes("storage bucket") || normalized.includes("not found") && normalized.includes("bucket")) {
    return "Bucket 'cloud-docs' não encontrado. Verifique a aplicação da migration cloud_vault_sync no Supabase.";
  }

  if (normalized.includes("row level security") || normalized.includes("policy")) {
    return "O bucket 'cloud-docs' existe, mas as políticas RLS do Supabase estão bloqueando o upload. Verifique as regras de acesso do Storage.";
  }

  return fallback;
}

export function getRuntime(): VaultRuntime {
  return runtime;
}

export async function loadRemoteVaultConfig(userId: string): Promise<CloudVaultConfig | null> {
  const db = supabase as any;
  const { data, error } = await db.from("cloud_vaults").select("config").eq("owner_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível consultar o cofre remoto.");
  return (data?.config as CloudVaultConfig | undefined) ?? null;
}

async function persistRemoteVaultConfig(config: CloudVaultConfig, userId: string): Promise<void> {
  const db = supabase as any;
  const { error } = await db.from("cloud_vaults").upsert({ owner_id: userId, config }, { onConflict: "owner_id" });
  if (error) throw new Error("Não foi possível sincronizar a configuração do cofre.");
}

export async function ensureVaultForUser(password: string, userId: string, legacyUserId?: string) {
  const currentLocal = await loadVaultConfig();
  const local = await loadVaultConfig(userId) ?? (legacyUserId ? await loadVaultConfig(legacyUserId) : null) ?? (currentLocal?.userId === userId || currentLocal?.userId === legacyUserId ? currentLocal : null);
  const localMatches = local?.userId === userId;
  const legacyMatches = !!legacyUserId && local?.userId === legacyUserId;
  let remote: CloudVaultConfig | null = null;
  try {
    remote = await loadRemoteVaultConfig(userId);
  } catch (error) {
    if (localMatches || legacyMatches) {
      const key = await unlockVaultConfig(local!, password);
      if (legacyMatches) {
        await migrateLegacyCacheOwner(userId);
        local!.userId = userId;
        await saveVaultConfig(local!);
      }
      runtime.vaultConfig = local!;
      runtime.masterKey = key;
      await clearVaultAttemptCounters();
      return { ok: true, created: false, offline: true };
    }
    throw error;
  }
  if (!remote && local && !localMatches && !legacyMatches) {
    throw new Error("O cache local pertence a outra conta. Reconecte a conta original antes de criar um novo cofre.");
  }
  const existing = remote ?? (localMatches || legacyMatches ? local : null);
  if (existing) {
    await saveVaultConfig(existing);
    const key = await unlockVaultConfig(existing, password);
    if (legacyMatches) {
      await migrateLegacyCacheOwner(userId);
      existing.userId = userId;
    }
    await saveVaultConfig(existing);
    runtime.vaultConfig = existing;
    runtime.masterKey = key;
    if (!remote) {
      try { await persistRemoteVaultConfig(existing, userId); } catch { return { ok: true, created: false, offline: true }; }
    }
    await clearVaultAttemptCounters();
    return { ok: true, created: false };
  }
  const config = await createFreshVault(password, userId);
  const key = await unlockVaultConfig(config, password);
  runtime.vaultConfig = config;
  runtime.masterKey = key;
  await clearVaultAttemptCounters();
  return { ok: true, created: true };
}
const STORE_ATTEMPTS = "attempts";
const ATTEMPTS_KEY_PREFIX = "vault-attempts:";
const LAST_ATTEMPT_KEY_PREFIX = "vault-last-attempt:";
async function getAttemptKeys() {
  const { data } = await supabase.auth.getUser();
  const suffix = data.user?.id ?? "anonymous";
  return { attempts: ATTEMPTS_KEY_PREFIX + suffix, lockedUntil: LAST_ATTEMPT_KEY_PREFIX + suffix };
}

export type VaultAttemptState = {
  count: number;
  lockedUntil: string | null;
};

export async function getVaultAttemptState(): Promise<VaultAttemptState> {
  const keys = await getAttemptKeys();
  const [rawCount, rawLockedUntil] = await Promise.all([
    readIndexedValue(keys.attempts),
    readIndexedValue(keys.lockedUntil),
  ]);

  const count = typeof rawCount === "number" && Number.isFinite(rawCount) ? rawCount : 0;
  const lockedUntil = typeof rawLockedUntil === "string" ? rawLockedUntil : null;
  if (lockedUntil && new Date(lockedUntil).getTime() > Date.now()) {
    return { count, lockedUntil };
  }

  return { count: 0, lockedUntil: null };
}

export async function registerVaultFailure(policy: {
  lockMinutes: number;
  maxAttempts: number;
}): Promise<VaultAttemptState> {
  const state = await getVaultAttemptState();
  const nextCount = (state.count || 0) + 1;

  if (nextCount >= policy.maxAttempts && !state.lockedUntil) {
    const lockedUntil = new Date(Date.now() + policy.lockMinutes * 60_000).toISOString();
    await writeIndexedValue((await getAttemptKeys()).lockedUntil, lockedUntil);
    return { count: nextCount, lockedUntil };
  }

  await writeIndexedValue((await getAttemptKeys()).attempts, nextCount);
  return { count: nextCount, lockedUntil: state.lockedUntil };
}

export async function getVaultPolicy(): Promise<{
  lockMinutes: number;
  maxAttempts: number;
} | null> {
  const config = await loadVaultConfig();
  if (!config) return null;
  return config.passwordPolicy;
}

export function isVaultLocked(state: VaultAttemptState): boolean {
  return !!state.lockedUntil && new Date(state.lockedUntil).getTime() > Date.now();
}

export async function clearVaultAttemptCounters() {
  const keys = await getAttemptKeys();
  await Promise.all([
    writeIndexedValue(keys.attempts, 0),
    writeIndexedValue(keys.lockedUntil, null),
  ]);
}

async function readIndexedValue(key: string): Promise<unknown> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ATTEMPTS, "readonly");
    const store = tx.objectStore(STORE_ATTEMPTS);
    const request = store.get(key);
    request.onsuccess = () => resolve((request.result as { id: string; value: unknown } | undefined)?.value ?? undefined);
    request.onerror = () => reject(request.error ?? new Error("Erro ao ler estado de tentativas"));
  });
}

async function writeIndexedValue(key: string, value: unknown) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_ATTEMPTS, "readwrite");
    const store = tx.objectStore(STORE_ATTEMPTS);
    if (value === null) store.delete(key);
    else store.put({ id: key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Erro ao gravar estado de tentativas"));
  });
}

export async function createFreshVault(password: string, userId: string): Promise<CloudVaultConfig> {
  const current = await loadVaultConfig();
  if (current && current.userId !== userId) await saveVaultConfig(current);
  const config = await createVaultConfig(password, userId);
  await persistRemoteVaultConfig(config, userId);
  await saveVaultConfig(config);
  return config;
}

export async function lockVault() {
  runtime.masterKey = null;
  runtime.vaultConfig = null;
}

export async function listVaultFolders(): Promise<CloudFolder[]> {
  const db = supabase as any;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const ownerId = auth.user.id;
  const { data, error } = await db.from("cloud_folders").select("*").eq("owner_id", ownerId).order("created_at");
  if (error) return (await listFolders()).filter(folder => folder.ownerId === ownerId);
  const folders: CloudFolder[] = (data ?? []).map((row: any) => ({
    id: row.id, ownerId: row.owner_id, parentId: row.parent_id, nameEnc: row.name_enc, nameIvB64: row.name_iv_b64,
    createdAt: row.created_at, updatedAt: row.updated_at,
  }));
  for (const folder of folders) await saveFolder(folder);
  const remoteIds = new Set(folders.map(folder => folder.id));
  const localPending = (await listFolders()).filter(folder => folder.ownerId === auth.user.id && !remoteIds.has(folder.id));
  return [...folders, ...localPending];
}

export async function listVaultFiles(): Promise<CloudFile[]> {
  const db = supabase as any;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const ownerId = auth.user.id;
  const { data, error } = await db.from("cloud_files").select("*").eq("owner_id", ownerId).order("created_at", { ascending: false });
  if (error) return (await listFiles()).filter(file => file.ownerId === ownerId);
  const files: CloudFile[] = await Promise.all((data ?? []).map(async (row: any) => {
    const cached = await getEncryptedBlob(row.blob_id);
    return {
      id: row.id, ownerId: row.owner_id, folderId: row.folder_id, nameEnc: row.name_enc, nameIvB64: row.name_iv_b64,
      mimeTypeEnc: row.mime_type_enc, mimeTypeIvB64: row.mime_type_iv_b64, size: Number(row.size_bytes),
      blobId: row.blob_id, encryptedKeyWrapped: row.encrypted_key_wrapped, createdAt: row.created_at,
      updatedAt: row.updated_at, remotePath: row.remote_path, isOfflineAvailable: !!cached,
    };
  }));
  for (const file of files) await saveFile(file);
  const remoteIds = new Set(files.map(file => file.id));
  const localPending = (await listFiles()).filter(file => file.ownerId === auth.user.id && !file.remotePath && !remoteIds.has(file.id));
  return [...files, ...localPending];
}

export async function createFolderRecord(name: string, parentId: string | null): Promise<CloudFolder> {
  if (!runtime.masterKey) {
    throw new Error("Cofre bloqueado.");
  }

  const ownerId = runtime.vaultConfig?.userId;
  if (!ownerId) throw new Error("Cofre sem proprietário autenticado.");
  const normalizedName = name.trim();
  if (!normalizedName || normalizedName.length > 100) throw new Error("O nome da pasta deve ter entre 1 e 100 caracteres.");
  const id = crypto.randomUUID();
  const encryptedName = await encryptBytes(new TextEncoder().encode(normalizedName), runtime.masterKey);

  const folder: CloudFolder = {
    id,
    ownerId,
    parentId,
    nameEnc: encryptedName.ciphertextB64,
    nameIvB64: encryptedName.ivB64,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await saveFolder(folder);
  const db = supabase as any;
  const { error } = await db.from("cloud_folders").upsert({
    id: folder.id, owner_id: ownerId, parent_id: folder.parentId, name_enc: folder.nameEnc, name_iv_b64: folder.nameIvB64,
  }, { onConflict: "id" });
  if (error) throw new Error("Não foi possível sincronizar a pasta.");
  return folder;
}

export async function encryptAndStoreFile(file: File, folderId: string | null): Promise<CloudFile> {
  if (!runtime.masterKey) {
    throw new Error("Cofre bloqueado.");
  }

  const ownerId = runtime.vaultConfig?.userId;
  if (!ownerId) throw new Error("Cofre sem proprietário autenticado.");
  if (folderId) {
    const folder = (await listFolders()).find(item => item.id === folderId && item.ownerId === ownerId);
    if (!folder) throw new Error("A pasta selecionada não pertence a este cofre.");
  }
  const fileId = crypto.randomUUID();
  const contentKey = await generateAesKey();
  const contentBytes = await fileToBytes(file);

  const encryptedContent = await encryptBytes(contentBytes, contentKey);
  const encryptedKey = await wrapKeyWithMasterKey(contentKey, runtime.masterKey);

  const encryptedBlob: EncryptedBlob = {
    id: fileId,
    payload: encryptedContent,
    createdAt: new Date().toISOString(),
  };

  await saveEncryptedBlob(encryptedBlob);

  const fileNameBytes = new TextEncoder().encode(file.name);
  const mimeBytes = new TextEncoder().encode(file.type || "application/octet-stream");

  const encryptedName = await encryptBytes(fileNameBytes, contentKey);
  const encryptedMime = await encryptBytes(mimeBytes, contentKey);

  const record: CloudFile = {
    id: fileId,
    ownerId,
    folderId,
    nameEnc: encryptedName.ciphertextB64,
    nameIvB64: encryptedName.ivB64,
    mimeTypeEnc: encryptedMime.ciphertextB64,
    mimeTypeIvB64: encryptedMime.ivB64,
    size: file.size,
    blobId: fileId,
    encryptedKeyWrapped: encryptedKey,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    remotePath: null,
    isOfflineAvailable: true,
  };

  await saveFile(record);
  return record;
}

export async function uploadBatchToSupabase(files: Array<{ id: string; blob: Blob; path: string; record: CloudFile }>): Promise<void> {
  const db = supabase as any;
  const ownerId = runtime.vaultConfig?.userId;
  if (!ownerId) throw new Error("Cofre sem proprietário autenticado.");
  for (const item of files) {
    if (item.record.ownerId !== ownerId || item.record.id !== item.id || item.record.blobId !== item.id) {
      throw new Error("Arquivo pertence a outro cofre ou possui identificador inconsistente.");
    }
    const expectedPath = `${ownerId}/cloud/${item.id}.enc`;
    if (item.path !== expectedPath) throw new Error("Caminho remoto do arquivo inválido.");
    const { error: uploadError } = await supabase.storage.from("cloud-docs").upload(item.path, item.blob, {
      upsert: true, contentType: "application/octet-stream",
    });
    if (uploadError) throw new Error(getStorageErrorMessage(uploadError, `Falha ao subir arquivo ${item.id}: ${uploadError.message}`));
    const record = { ...item.record, remotePath: item.path, isOfflineAvailable: true };
    const { error: metadataError } = await db.from("cloud_files").upsert({
      id: record.id, owner_id: ownerId, folder_id: record.folderId, name_enc: record.nameEnc, name_iv_b64: record.nameIvB64,
      mime_type_enc: record.mimeTypeEnc, mime_type_iv_b64: record.mimeTypeIvB64, size_bytes: record.size, blob_id: record.blobId,
      encrypted_key_wrapped: record.encryptedKeyWrapped, remote_path: item.path,
    }, { onConflict: "owner_id,id" });
    if (metadataError) throw new Error("Arquivo cifrado, mas os metadados não foram sincronizados: " + metadataError.message);
    await saveFile(record);
  }
}
export async function syncPendingVaultFolders(): Promise<number> {
  const ownerId = runtime.vaultConfig?.userId;
  if (!ownerId) throw new Error("Cofre sem proprietário autenticado.");
  const db = supabase as any;
  const { data: remote, error: readError } = await db.from("cloud_folders").select("id").eq("owner_id", ownerId);
  if (readError) throw new Error("Não foi possível consultar pastas remotas.");
  const remoteIds = new Set((remote ?? []).map((row: {id:string}) => row.id));
  const pending = (await listFolders()).filter(folder => folder.ownerId === ownerId && !remoteIds.has(folder.id));
  for (const folder of pending) {
    const { error } = await db.from("cloud_folders").upsert({
      id: folder.id, owner_id: ownerId, parent_id: folder.parentId, name_enc: folder.nameEnc, name_iv_b64: folder.nameIvB64,
    }, { onConflict: "id" });
    if (error) throw new Error("Não foi possível sincronizar pastas pendentes.");
  }
  return pending.length;
}
export async function syncPendingVaultFiles(): Promise<number> {
  const ownerId = runtime.vaultConfig?.userId;
  if (!ownerId) throw new Error("Cofre sem proprietário autenticado.");
  const db = supabase as any;
  const pending = (await listFiles()).filter(file => file.ownerId === ownerId && !file.remotePath);
  let synced = 0;
  for (const file of pending) {
    const cached = await getEncryptedBlob(file.blobId);
    if (!cached) continue;
    const path = `${ownerId}/cloud/${file.id}.enc`;
    const envelope = encodeEncryptedPayload(cached.payload);
    const blob = new Blob([envelope], { type: "application/octet-stream" });
    const { error: uploadError } = await supabase.storage.from("cloud-docs").upload(path, blob, { upsert: true, contentType: "application/octet-stream" });
    if (uploadError) throw new Error(getStorageErrorMessage(uploadError, uploadError.message));
    const { error: metadataError } = await db.from("cloud_files").upsert({
      id: file.id, owner_id: ownerId, folder_id: file.folderId, name_enc: file.nameEnc, name_iv_b64: file.nameIvB64,
      mime_type_enc: file.mimeTypeEnc, mime_type_iv_b64: file.mimeTypeIvB64, size_bytes: file.size, blob_id: file.blobId,
      encrypted_key_wrapped: file.encryptedKeyWrapped, remote_path: path,
    }, { onConflict: "owner_id,id" });
    if (metadataError) throw new Error("Arquivo sincronizado sem metadados: " + metadataError.message);
    await saveFile({ ...file, remotePath: path, isOfflineAvailable: true });
    synced += 1;
  }
  return synced;
}

async function loadEncryptedBlob(fileRecord: CloudFile): Promise<EncryptedBlob | null> {
  const ownerId = runtime.vaultConfig?.userId;
  if (!ownerId || fileRecord.ownerId !== ownerId || fileRecord.blobId !== fileRecord.id) {
    throw new Error("Arquivo não pertence ao cofre atualmente desbloqueado.");
  }
  if (fileRecord.remotePath && fileRecord.remotePath !== `${ownerId}/cloud/${fileRecord.id}.enc`) {
    throw new Error("Caminho remoto do arquivo inválido.");
  }
  const cached = await getEncryptedBlob(fileRecord.blobId);
  if (cached) return cached;
  if (!fileRecord.remotePath) return null;
  const { data, error } = await supabase.storage.from("cloud-docs").download(fileRecord.remotePath);
  if (error || !data) throw new Error("Não foi possível baixar o arquivo cifrado da Nuvem.");
  const bytes = new Uint8Array(await data.arrayBuffer());
  if (bytes.length <= 12) throw new Error("Arquivo cifrado remoto inválido.");
  const payload = decodeEncryptedPayload(bytes);
  const blob: EncryptedBlob = { id: fileRecord.blobId, payload, createdAt: fileRecord.createdAt };
  await saveEncryptedBlob(blob);
  await saveFile({ ...fileRecord, isOfflineAvailable: true });
  return blob;
}
export async function previewSecureFile(fileRecord: CloudFile): Promise<SecurePreview | null> {
  if (!runtime.masterKey) {
    return null;
  }

  const encryptedBlob = await loadEncryptedBlob(fileRecord);
  if (!encryptedBlob) {
    return null;
  }

  const fileKey = await unwrapKeyWithMasterKey(fileRecord.encryptedKeyWrapped, runtime.masterKey);
  const decryptedContent = await decryptBytes(encryptedBlob.payload, fileKey);

  const mimeTypeBytes = await decryptBytes(
    {
      ivB64: fileRecord.mimeTypeIvB64,
      ciphertextB64: fileRecord.mimeTypeEnc,
    },
    fileKey
  );

  const fileNameBytes = await decryptBytes(
    {
      ivB64: fileRecord.nameIvB64,
      ciphertextB64: fileRecord.nameEnc,
    },
    fileKey
  );

  const mimeType = new TextDecoder().decode(mimeTypeBytes) || "application/octet-stream";
  const fileName = new TextDecoder().decode(fileNameBytes) || "arquivo-criptografado";

  const blob = new Blob([decryptedContent], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);

  return {
    objectUrl,
    mimeType,
    fileName,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

export async function loadEncryptedFileForDownload(fileRecord: CloudFile): Promise<Blob | null> {
  if (!runtime.masterKey) {
    return null;
  }

  const encryptedBlob = await loadEncryptedBlob(fileRecord);
  if (!encryptedBlob) {
    return null;
  }

  const fileKey = await unwrapKeyWithMasterKey(fileRecord.encryptedKeyWrapped, runtime.masterKey);
  const decryptedContent = await decryptBytes(encryptedBlob.payload, fileKey);

  const mimeTypeBytes = await decryptBytes(
    {
      ivB64: fileRecord.mimeTypeIvB64,
      ciphertextB64: fileRecord.mimeTypeEnc,
    },
    fileKey
  );

  const mimeType = new TextDecoder().decode(mimeTypeBytes) || "application/octet-stream";

  return new Blob([decryptedContent], { type: mimeType });
}

export async function decryptVaultName(value: CloudFile | CloudFolder, key: CryptoKey | null): Promise<string> {
  if (!key) {
    return "Documento cifrado";
  }

  try {
    const item = value as CloudFile & CloudFolder;
    if (!item.nameEnc || !item.nameIvB64) {
      return "Documento cifrado";
    }

    const nameKey = "encryptedKeyWrapped" in value
      ? await unwrapKeyWithMasterKey(value.encryptedKeyWrapped, key)
      : key;
    const decrypted = await decryptBytes(
      { ivB64: item.nameIvB64, ciphertextB64: item.nameEnc },
      nameKey
    );

    return new TextDecoder().decode(decrypted) || "Documento cifrado";
  } catch {
    return "Documento cifrado";
  }
}
