import type { MaterialDef, RenderSettings, WorldSettings } from '../types';
import { uid } from './assets';

/* ============================================================================
 * Biblioteca local «Modelos de comunidad» (IndexedDB):
 * Aquí los usuarios pueden subir y compartir sus propios:
 * - Modelos (GLB/GLTF/OBJ)
 * - Herramientas (scripts / presets)
 * - Atmósfera (cielo, sol, nubes, niebla y render)
 * - Escenarios (proyectos .tromar completos)
 * - Bloques (objetos / mallas exportadas)
 * - Materiales (definiciones PBR)
 * ========================================================================== */

export type CommunityCategory =
  | 'modelos'
  | 'herramientas'
  | 'atmosfera'
  | 'escenarios'
  | 'bloques'
  | 'materiales';

export const COMMUNITY_CATEGORIES: { id: CommunityCategory; label: string; accept: string }[] = [
  { id: 'modelos', label: 'Modelos', accept: '.glb,.gltf,.obj' },
  { id: 'herramientas', label: 'Herramientas', accept: '.js,.json,.txt' },
  { id: 'atmosfera', label: 'Atmósfera', accept: '.json' },
  { id: 'escenarios', label: 'Escenarios', accept: '.tromar,.json,.glb' },
  { id: 'bloques', label: 'Bloques', accept: '.glb,.gltf,.obj,.json' },
  { id: 'materiales', label: 'Materiales', accept: '.json,.png,.jpg,.jpeg,.webp' },
];

export interface CommunityItem {
  id: string;
  name: string;
  category: CommunityCategory;
  author: string;
  desc: string;
  ext: string;
  mime: string;
  bytes: number;
  createdAt: number;
  /** Datos binarios para modelos, texturas, escenarios .tromar, bloques. */
  data?: Uint8Array;
  /** Payload estructurado para atmósfera, materiales o scripts de herramienta. */
  payload?: {
    world?: WorldSettings;
    render?: RenderSettings;
    material?: MaterialDef;
    scriptCode?: string;
  };
}

const DB_NAME = 'tromar-community-db';
const DB_VERSION = 1;
const STORE = 'items';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error ?? new Error('No se pudo abrir la biblioteca de comunidad.')); };
  });
  return dbPromise;
}

export async function listCommunityItems(): Promise<CommunityItem[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as CommunityItem[] | undefined) ?? [];
        rows.sort((a, b) => b.createdAt - a.createdAt);
        resolve(rows);
      };
      req.onerror = () => reject(req.error ?? new Error('No se pudo leer la biblioteca.'));
    });
  } catch {
    return [];
  }
}

export async function saveCommunityItem(item: Omit<CommunityItem, 'id' | 'createdAt'> & { id?: string }): Promise<CommunityItem> {
  const full: CommunityItem = {
    ...item,
    id: item.id ?? uid('comm'),
    createdAt: Date.now(),
  };
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(full);
    tx.oncomplete = () => resolve(full);
    tx.onerror = () => reject(tx.error ?? new Error('No se pudo guardar en Modelos de comunidad.'));
  });
}

export async function deleteCommunityItem(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('No se pudo eliminar el elemento.'));
  });
}
