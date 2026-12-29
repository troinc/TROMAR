import * as THREE from 'three';
import type { MaterialDef } from '../types';

export interface MaterialTextures {
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  bumpMap?: THREE.Texture | null;
  roughnessMap?: THREE.Texture | null;
  metalnessMap?: THREE.Texture | null;
  aoMap?: THREE.Texture | null;
  displacementMap?: THREE.Texture | null;
}

export function createDefaultMaterial(id: string, name: string): MaterialDef {
  return {
    id,
    name,
    color: '#a7b0c0',
    metalness: 0.05,
    roughness: 0.55,
    opacity: 1,
    emissive: '#000000',
    emissiveIntensity: 0,
    mapResourceId: null,
    normalMapResourceId: null,
    roughnessMapResourceId: null,
    metalnessMapResourceId: null,
    aoMapResourceId: null,
    displacementMapResourceId: null,
    displacementScale: 0.08,
    tilingX: 1,
    tilingY: 1,
    triplanar: false,
  };
}

export function colorToHex(color: THREE.Color): string {
  return `#${color.getHexString()}`;
}

function applyTiling(tex: THREE.Texture | null | undefined, tx: number, ty: number) {
  if (!tex) return;
  if (tex.repeat.x !== tx || tex.repeat.y !== ty) {
    tex.repeat.set(tx, ty);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
  }
}

export function makeStandardMaterial(
  def: MaterialDef,
  textures?: MaterialTextures,
): THREE.MeshStandardMaterial {
  const tx = Math.max(0.05, def.tilingX ?? 1);
  const ty = Math.max(0.05, def.tilingY ?? 1);
  applyTiling(textures?.map, tx, ty);
  applyTiling(textures?.normalMap, tx, ty);
  applyTiling(textures?.roughnessMap, tx, ty);
  applyTiling(textures?.metalnessMap, tx, ty);
  applyTiling(textures?.aoMap, tx, ty);
  applyTiling(textures?.displacementMap, tx, ty);

  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.color),
    metalness: def.metalness,
    roughness: def.roughness,
    opacity: def.opacity,
    transparent: def.opacity < 1,
    depthWrite: def.opacity >= 1,
    emissive: new THREE.Color(def.emissive),
    emissiveIntensity: def.emissiveIntensity,
    map: textures?.map ?? null,
    normalMap: textures?.normalMap ?? null,
    bumpMap: textures?.normalMap ? null : (textures?.bumpMap ?? null),
    bumpScale: !textures?.normalMap && textures?.bumpMap ? 0.035 : 0,
    roughnessMap: textures?.roughnessMap ?? null,
    metalnessMap: textures?.metalnessMap ?? null,
    aoMap: textures?.aoMap ?? null,
    displacementMap: textures?.displacementMap ?? null,
    displacementScale: def.displacementScale ?? 0.08,
    side: THREE.FrontSide,
  });
  mat.name = def.name;
  return mat;
}

/** Aplica una definición de material PBR completa a una instancia existente. */
export function applyStandardMaterial(
  mat: THREE.MeshStandardMaterial,
  def: MaterialDef,
  textures?: MaterialTextures,
) {
  const tx = Math.max(0.05, def.tilingX ?? 1);
  const ty = Math.max(0.05, def.tilingY ?? 1);
  applyTiling(textures?.map, tx, ty);
  applyTiling(textures?.normalMap, tx, ty);
  applyTiling(textures?.roughnessMap, tx, ty);
  applyTiling(textures?.metalnessMap, tx, ty);
  applyTiling(textures?.aoMap, tx, ty);
  applyTiling(textures?.displacementMap, tx, ty);

  mat.color.set(def.color);
  mat.metalness = def.metalness;
  mat.roughness = def.roughness;
  mat.opacity = def.opacity;
  mat.transparent = def.opacity < 1;
  mat.depthWrite = def.opacity >= 1;
  mat.emissive.set(def.emissive);
  mat.emissiveIntensity = def.emissiveIntensity;
  mat.displacementScale = def.displacementScale ?? 0.08;

  let dirty = false;
  const setTex = (key: 'map' | 'normalMap' | 'bumpMap' | 'roughnessMap' | 'metalnessMap' | 'aoMap' | 'displacementMap', val: THREE.Texture | null | undefined) => {
    const next = val ?? null;
    if (mat[key] !== next) {
      mat[key] = next;
      dirty = true;
    }
  };
  setTex('map', textures?.map);
  setTex('normalMap', textures?.normalMap);
  const useBump = textures?.normalMap ? null : textures?.bumpMap;
  setTex('bumpMap', useBump);
  mat.bumpScale = useBump ? 0.035 : 0;
  setTex('roughnessMap', textures?.roughnessMap);
  setTex('metalnessMap', textures?.metalnessMap);
  setTex('aoMap', textures?.aoMap);
  setTex('displacementMap', textures?.displacementMap);
  if (dirty) mat.needsUpdate = true;
  mat.name = def.name;
}

/** Convierte un color hex a componentes lineales para archivos MTL. */
export function hexToLinearRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
