import type { ProjectDoc } from '../types';
import { packProjectDoc, parseProject, unpackProjectDoc } from './project';
import { compressBytes, decodeBinaryBundle, decompressBytes, encodeBinaryBundle, hasTrmbHeader, isTrmbEncrypted, packTrmb, unpackTrmb } from './crypto';

export interface DraftMeta {
  id: string;
  name: string;
  updatedAt: number;
  nodeCount: number;
  keyframeCount: number;
  resourceCount: number;
  bytes: number;
  /** Bytes reales sin comprimir (para mostrar ahorro de compresión). */
  rawBytes?: number;
  compressed?: boolean;
  encrypted?: boolean;
  isAuto?: boolean;
}

interface DraftRecordV2 extends DraftMeta {
  format: 'bin-v2';
  /** Metadata JSON comprimida con fflate deflate (sin pretty-print ni base64). */
  metaDeflated: Uint8Array;
  /** Recursos binarios crudos (o comprimidos si son texto/OBJ/GLTF). */
  resourcesRaw: Array<{ meta: Record<string, unknown>; data: Uint8Array; deflated?: boolean }>;
  /** Si el borrador está cifrado con contraseña (AES-256-GCM + deflate), vive en este único buffer TRMB. */
  trmb?: Uint8Array;
}

interface LegacyDraftRecord extends DraftMeta {
  json: string;
}

type AnyDraftRecord = DraftRecordV2 | LegacyDraftRecord;

const DB_NAME = 'tromar-drafts-db';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';
export const AUTO_DRAFT_ID = '__autosave__';

let cachedDbPromise: Promise<IDBDatabase> | null = null;

/** Mantiene una sola conexión IndexedDB abierta (evita reabrirla en cada autoguardado). */
function openDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { cachedDbPromise = null; };
      db.onversionchange = () => { db.close(); cachedDbPromise = null; };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error ?? new Error('No se pudo abrir la base de borradores.'));
    };
  });
  return cachedDbPromise;
}

async function buildRecordV2(id: string, doc: ProjectDoc, isAuto: boolean, password?: string): Promise<DraftRecordV2> {
  const { metaJson, resources, rawBytes } = packProjectDoc(doc);
  const metaRaw = new TextEncoder().encode(metaJson);

  if (password && password.trim()) {
    const trmb = await packTrmb(
      encodeBinaryBundleForDraft(metaJson, resources),
      password,
    );
    return {
      id,
      format: 'bin-v2',
      name: doc.projectName || 'Sin título',
      updatedAt: Date.now(),
      nodeCount: doc.nodes.length,
      keyframeCount: doc.keyframes.length,
      resourceCount: doc.resources.length,
      bytes: trmb.byteLength,
      rawBytes,
      compressed: true,
      encrypted: true,
      isAuto,
      metaDeflated: new Uint8Array(0),
      resourcesRaw: [],
      trmb,
    };
  }

  const metaDeflated = compressBytes(metaRaw, 5);
  let totalBytes = metaDeflated.byteLength;
  const resourcesRaw = resources.map((r) => {
    const isText = r.meta.ext === 'obj' || r.meta.ext === 'gltf' || r.meta.ext === 'OBJ' || r.meta.ext === 'GLTF';
    const data = isText ? compressBytes(r.data, 5) : r.data;
    totalBytes += data.byteLength;
    return { meta: r.meta, data, deflated: isText };
  });

  return {
    id,
    format: 'bin-v2',
    name: doc.projectName || 'Sin título',
    updatedAt: Date.now(),
    nodeCount: doc.nodes.length,
    keyframeCount: doc.keyframes.length,
    resourceCount: doc.resources.length,
    bytes: totalBytes,
    rawBytes,
    compressed: true,
    encrypted: false,
    isAuto,
    metaDeflated,
    resourcesRaw,
  };
}

function encodeBinaryBundleForDraft(
  metaJson: string,
  resources: Array<{ meta: Record<string, unknown>; data: Uint8Array }>,
): Uint8Array {
  return encodeBinaryBundle(metaJson, resources);
}

function stripMeta(rec: AnyDraftRecord): DraftMeta {
  if ('format' in rec) {
    const { metaDeflated: _m, resourcesRaw: _r, trmb: _t, format: _f, ...meta } = rec;
    void _m; void _r; void _t; void _f;
    return meta;
  }
  const { json: _unused, ...meta } = rec;
  void _unused;
  return meta;
}

export async function saveDraft(id: string, doc: ProjectDoc, isAuto = false, password?: string): Promise<DraftMeta> {
  const rec = await buildRecordV2(id, doc, isAuto, password);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(rec);
    tx.oncomplete = () => resolve(stripMeta(rec));
    tx.onerror = () => reject(tx.error ?? new Error('No se pudo guardar el borrador.'));
  });
}

export async function listDrafts(): Promise<DraftMeta[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = ((req.result as AnyDraftRecord[] | undefined) ?? []).map(stripMeta);
      rows.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(rows);
    };
    req.onerror = () => reject(req.error ?? new Error('No se pudieron listar los borradores.'));
  });
}

export async function loadDraft(id: string, password?: string): Promise<{ meta: DraftMeta; doc: ProjectDoc } | null> {
  const db = await openDb();
  const rec = await new Promise<AnyDraftRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as AnyDraftRecord | undefined);
    req.onerror = () => reject(req.error ?? new Error('No se pudo cargar el borrador.'));
  });
  if (!rec) return null;

  if ('format' in rec) {
    if (rec.encrypted && rec.trmb && hasTrmbHeader(rec.trmb)) {
      if (isTrmbEncrypted(rec.trmb) && !password) {
        throw new Error('PASSWORD_REQUIRED');
      }
      const plain = await unpackTrmb(rec.trmb, password);
      const bundle = decodeBinaryBundle(plain);
      const doc = unpackProjectDoc(bundle.metaJson, bundle.resources);
      return { meta: stripMeta(rec), doc };
    }
    const metaJson = new TextDecoder().decode(decompressBytes(rec.metaDeflated));
    const resources = rec.resourcesRaw.map((r) => ({
      meta: r.meta,
      data: r.deflated ? decompressBytes(r.data) : r.data,
    }));
    const doc = unpackProjectDoc(metaJson, resources);
    return { meta: stripMeta(rec), doc };
  }

  // Compatibilidad retroactiva con borradores JSON antiguos
  const doc = parseProject(rec.json);
  return { meta: stripMeta(rec), doc };
}

export async function deleteDrafts(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const id of ids) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('No se pudieron eliminar los borradores.'));
  });
}

export async function clearAllDrafts(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('No se pudieron vaciar los borradores.'));
  });
}

export function formatDraftDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}
