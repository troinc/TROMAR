import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

let seq = 0;
export function uid(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}`;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeFileName(name: string, fallback = 'Proyecto'): string {
  const clean = name.trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_').replace(/\s+/g, '_').replace(/\.+$/g, '');
  return clean || fallback;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)));
  }
  return btoa(parts.join(''));
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function textToBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function downloadBytes(filename: string, bytes: Uint8Array, mime = 'application/octet-stream') {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  downloadBlob(filename, new Blob([buf], { type: mime }));
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/* ---------------- Modelos ---------------- */
export interface ParsedModel {
  object: THREE.Object3D;
  meta: { vertices: number; polygons: number; meshes: number; uvs: number };
}

export function countObjectStats(root: THREE.Object3D): { vertices: number; polygons: number; meshes: number; uvs: number } {
  let vertices = 0, polygons = 0, meshes = 0, uvs = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    meshes += 1;
    const pos = m.geometry.attributes.position;
    if (pos) vertices += pos.count;
    const idx = m.geometry.index;
    polygons += idx ? Math.floor(idx.count / 3) : Math.floor((pos?.count ?? 0) / 3);
    if (m.geometry.attributes.uv) uvs += m.geometry.attributes.uv.count;
  });
  return { vertices, polygons, meshes, uvs };
}

/** Objeto cargado de un glTF/GLB con sus clips de animación esquelética adjuntos. */
export type RiggedObject = THREE.Object3D & { tromarClips?: THREE.AnimationClip[] };

export const MODEL_EXTS = ['glb', 'gltf', 'obj'] as const;
export const TEXTURE_EXTS = ['png', 'jpg', 'jpeg', 'webp'] as const;
export const AUDIO_EXTS = ['mp3', 'ogg', 'wav'] as const;

export async function parseModelBytes(data: Uint8Array, ext: string): Promise<ParsedModel> {
  const e = ext.toLowerCase();
  if (e === 'glb' || e === 'gltf') {
    const loader = new GLTFLoader();
    const input = e === 'gltf' ? new TextDecoder().decode(data) : toArrayBuffer(data);
    const gltf = await loader.parseAsync(input as ArrayBuffer & string, '');
    const object = gltf.scene ?? gltf.scenes?.[0];
    if (!object) throw new Error('El archivo glTF no contiene ninguna escena.');
    object.updateMatrixWorld(true);
    /* Se guardan los clips (huesos/piel) fuera de userData para que SkeletonUtils.clone no intente serializarlos. */
    (object as RiggedObject).tromarClips = (gltf.animations ?? []).filter((a) => a.tracks.length > 0);
    return { object, meta: countObjectStats(object) };
  }
  if (e === 'obj') {
    const object = new OBJLoader().parse(new TextDecoder().decode(data));
    const stats = countObjectStats(object);
    if (!stats.meshes) throw new Error('El archivo OBJ no contiene mallas.');
    return { object, meta: stats };
  }
  throw new Error(`Formato de modelo no soportado: .${e}`);
}

export function cloneModelObject(obj: THREE.Object3D): THREE.Object3D {
  const cloned = skeletonClone(obj);
  cloned.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  return cloned;
}

export async function loadModelObject(resource: { data: Uint8Array; name: string }): Promise<THREE.Object3D> {
  const ext = resource.name.split('.').pop() ?? 'glb';
  const parsed = await parseModelBytes(resource.data, ext);
  return parsed.object;
}

/* ---------------- Texturas ---------------- */
export async function loadTextureFromBytes(data: Uint8Array, mime: string, srgb: boolean): Promise<THREE.Texture> {
  const blob = new Blob([toArrayBuffer(data)], { type: mime || 'image/png' });
  const url = URL.createObjectURL(blob);
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function textureDimensions(data: Uint8Array, mime: string): Promise<{ width: number; height: number }> {
  const blob = new Blob([toArrayBuffer(data)], { type: mime || 'image/png' });
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    throw new Error('La imagen no es válida o su formato no es compatible.');
  }
  const out = { width: bmp.width, height: bmp.height };
  bmp.close();
  return out;
}

export function mimeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case 'png': return 'image/png';
    case 'jpg': case 'jpeg': return 'image/jpeg';
    case 'webp': return 'image/webp';
    case 'glb': return 'model/gltf-binary';
    case 'gltf': return 'model/gltf+json';
    case 'obj': return 'text/plain';
    case 'mp3': return 'audio/mpeg';
    case 'ogg': return 'audio/ogg';
    case 'wav': return 'audio/wav';
    default: return 'application/octet-stream';
  }
}
