import * as THREE from 'three';
import type { PrimitiveType, SceneNode } from '../types';

export interface ParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  integer?: boolean;
}

export interface PrimitiveDef {
  label: string;
  desc: string;
  params: ParamDef[];
}

const dim = (key: string, label: string, def: number, min = 0.05, max = 50, step = 0.05, integer?: boolean): ParamDef & { def: number } => ({
  key, label, min, max, step, integer, def,
} as ParamDef & { def: number });

interface InternalDef extends PrimitiveDef {
  params: (ParamDef & { def: number })[];
}

export const PRIMITIVES: Record<Exclude<PrimitiveType, 'model'>, InternalDef> = {
  box: {
    label: 'Cubo', desc: 'Caja paramétrica (ancho × alto × fondo).',
    params: [dim('width', 'Ancho', 1), dim('height', 'Alto', 1), dim('depth', 'Fondo', 1)],
  },
  sphere: {
    label: 'Esfera', desc: 'Esfera UV.',
    params: [dim('radius', 'Radio', 0.5), dim('widthSegments', 'Segmentos', 32, 8, 128, 1, true), dim('heightSegments', 'Anillos', 16, 4, 64, 1, true)],
  },
  cylinder: {
    label: 'Cilindro', desc: 'Cilindro / tronco de cono.',
    params: [dim('radiusTop', 'Radio sup.', 0.5), dim('radiusBottom', 'Radio inf.', 0.5), dim('height', 'Alto', 1), dim('radialSegments', 'Caras', 32, 3, 128, 1, true)],
  },
  cone: {
    label: 'Cono', desc: 'Cono recto.',
    params: [dim('radius', 'Radio', 0.5), dim('height', 'Alto', 1), dim('radialSegments', 'Caras', 32, 3, 128, 1, true)],
  },
  plane: {
    label: 'Plano', desc: 'Plano horizontal en XZ.',
    params: [dim('width', 'Ancho', 2, 0.05, 100), dim('height', 'Fondo', 2, 0.05, 100), dim('widthSegments', 'Div. X', 1, 1, 100, 1, true), dim('heightSegments', 'Div. Z', 1, 1, 100, 1, true)],
  },
  torus: {
    label: 'Toro', desc: 'Toro apoyado en el plano XZ.',
    params: [dim('radius', 'Radio', 0.5), dim('tube', 'Grosor', 0.18, 0.02, 5), dim('radialSegments', 'Anillos', 16, 3, 64, 1, true), dim('tubularSegments', 'Segmentos', 48, 6, 160, 1, true)],
  },
  capsule: {
    label: 'Cápsula', desc: 'Cápsula (útil como cuerpo físico).',
    params: [dim('radius', 'Radio', 0.35), dim('length', 'Largo', 0.9), dim('radialSegments', 'Caras', 24, 4, 64, 1, true), dim('capSegments', 'Tapa', 8, 2, 24, 1, true)],
  },
  terrain: {
    label: 'Terreno', desc: 'Relieve procedural con ruido fBm determinista.',
    params: [
      dim('size', 'Tamaño', 24, 2, 200, 1), dim('height', 'Altura', 3, 0, 50, 0.1), dim('segments', 'División', 56, 8, 160, 1, true),
      dim('seed', 'Semilla', 1, 1, 9999, 1, true), dim('frequency', 'Frecuencia', 1.2, 0.2, 8, 0.1),
    ],
  },
  icosphere: {
    label: 'Icoesfera', desc: 'Esfera de triángulos (icosaedro subdividido), estilo Blender.',
    params: [dim('radius', 'Radio', 0.5), dim('detail', 'Subdivisiones', 1, 0, 5, 1, true)],
  },
  tube: {
    label: 'Tubo hueco', desc: 'Tubo con grosor de pared (perfil torneado).',
    params: [dim('radius', 'Radio ext.', 0.5), dim('thickness', 'Grosor', 0.12, 0.01, 2, 0.01), dim('height', 'Alto', 1), dim('radialSegments', 'Caras', 32, 3, 128, 1, true)],
  },
  torusknot: {
    label: 'Nudo toroidal', desc: 'Nudo trenzado alrededor de un toro, ideal para modelar.',
    params: [
      dim('radius', 'Radio', 0.55), dim('tube', 'Grosor', 0.16, 0.02, 5), dim('tubularSegments', 'Segmentos', 96, 12, 256, 1, true),
      dim('radialSegments', 'Anillos', 12, 3, 48, 1, true), dim('p', 'Enrollado P', 2, 1, 12, 1, true), dim('q', 'Enrollado Q', 3, 1, 12, 1, true),
    ],
  },
  wedge: {
    label: 'Cuña / rampa', desc: 'Prisma triangular (rampa) extruido.',
    params: [dim('width', 'Ancho', 1), dim('height', 'Alto', 1), dim('depth', 'Fondo', 1)],
  },
  grass: {
    label: 'Pasto realista', desc: 'Parche instanciado de briznas con shader de viento y LOD.',
    params: [dim('radius', 'Radio', 6, 1, 40, 0.5), dim('count', 'Briznas', 900, 50, 4000, 50, true), dim('bladeHeight', 'Alto', 0.45, 0.1, 1.8, 0.05), dim('seed', 'Semilla', 1, 1, 9999, 1, true)],
  },
  tree_pine: {
    label: 'Pino', desc: 'Árbol pino estilizado con tronco y niveles de follaje.',
    params: [dim('height', 'Alto', 3.8, 1.2, 12, 0.1), dim('radius', 'Ancho copa', 1.35, 0.5, 4, 0.05)],
  },
  tree_oak: {
    label: 'Roble', desc: 'Árbol de copa frondosa con varias masas de hojas.',
    params: [dim('height', 'Alto', 3.6, 1.2, 12, 0.1), dim('radius', 'Radio copa', 1.5, 0.5, 4, 0.05)],
  },
  bush: {
    label: 'Arbusto', desc: 'Arbusto frondoso de varias ramas.',
    params: [dim('radius', 'Radio', 0.75, 0.2, 3, 0.05)],
  },
  palm: {
    label: 'Palmera', desc: 'Palmera tropical con tronco curvo y hojas radiales.',
    params: [dim('height', 'Alto', 4.6, 1.8, 12, 0.1), dim('radius', 'Largo hojas', 1.9, 0.8, 4, 0.05)],
  },
  rock: {
    label: 'Roca natural', desc: 'Roca facetada procedural lista para scatter.',
    params: [dim('radius', 'Radio', 0.75, 0.15, 5, 0.05), dim('seed', 'Semilla', 3, 1, 9999, 1, true)],
  },
  water: {
    label: 'Agua', desc: 'Superficie de agua translúcida con reflejo suave.',
    params: [dim('width', 'Ancho', 16, 1, 200, 1), dim('depth', 'Fondo', 16, 1, 200, 1)],
  },
  spawn: {
    label: 'Punto de aparición', desc: 'Define dónde aparece el jugador en Play Mode.',
    params: [dim('radius', 'Radio', 0.8, 0.3, 3, 0.05)],
  },
};

export const PRIMITIVE_LABEL: Record<PrimitiveType, string> = {
  ...Object.fromEntries(Object.entries(PRIMITIVES).map(([k, v]) => [k, v.label])),
  model: 'Modelo',
} as Record<PrimitiveType, string>;

export function defaultParams(primitive: Exclude<PrimitiveType, 'model'>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of PRIMITIVES[primitive].params) out[p.key] = p.def;
  return out;
}

/* ---------------- Ruido determinista para terrenos ---------------- */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295 * 2 - 1;
}
const smooth = (t: number) => t * t * (3 - 2 * t);
function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz;
}
function fbm(x: number, z: number, seed: number, octaves = 4): number {
  let amp = 0.55, freq = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * freq, z * freq, seed + o * 131) * amp;
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm;
}

function terrainHeightAt(x: number, z: number, size: number, height: number, seed: number, freq: number): number {
  const n = fbm((x / size) * freq * 4 + 13.7, (z / size) * freq * 4 - 7.3, seed, 4);
  // Suaviza los bordes para que el terreno se integre con el plano Y=0
  const edge = Math.max(Math.abs(x) / (size / 2), Math.abs(z) / (size / 2));
  const falloff = 1 - smooth(Math.min(1, Math.max(0, (edge - 0.62) / 0.38)));
  return n * height * (0.55 + 0.45 * falloff);
}

/**
 * Altura del terreno procedural (espacio local del nodo) en (x, z).
 * Usada para colocar árboles, rocas y objetos apoyados sobre el relieve.
 */
export function sampleTerrainHeight(x: number, z: number, params?: Record<string, number>): number {
  const p = { ...(defaultParams('terrain')), ...(params ?? {}) };
  return terrainHeightAt(x, z, p.size, p.height, Math.round(p.seed), p.frequency);
}

function buildTerrain(p: Record<string, number>): THREE.BufferGeometry {
  const size = p.size ?? 24, height = p.height ?? 3, segs = Math.max(2, Math.round(p.segments ?? 56));
  const seed = Math.round(p.seed ?? 1), freq = p.frequency ?? 1.2;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, terrainHeightAt(pos.getX(i), pos.getZ(i), size, height, seed, freq));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildTube(p: Record<string, number>): THREE.BufferGeometry {
  const r = Math.max(0.02, p.radius ?? 0.5);
  const h = Math.max(0.02, p.height ?? 1);
  const t = Math.max(0.01, Math.min(r * 0.95, p.thickness ?? 0.12));
  const inner = r - t;
  const profile = [
    new THREE.Vector2(inner, -h / 2),
    new THREE.Vector2(r, -h / 2),
    new THREE.Vector2(r, h / 2),
    new THREE.Vector2(inner, h / 2),
    new THREE.Vector2(inner, -h / 2),
  ];
  const geo = new THREE.LatheGeometry(profile, Math.max(3, Math.round(p.radialSegments ?? 32)));
  geo.computeVertexNormals();
  return geo;
}

function buildWedge(p: Record<string, number>): THREE.BufferGeometry {
  const w = Math.max(0.05, p.width ?? 1), h = Math.max(0.05, p.height ?? 1), d = Math.max(0.05, p.depth ?? 1);
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(w / 2, h / 2);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -d / 2);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildRock(p: Record<string, number>): THREE.BufferGeometry {
  const r = Math.max(0.1, p.radius ?? 0.75);
  const seed = Math.round(p.seed ?? 3);
  const geo = new THREE.IcosahedronGeometry(r, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = 0.76 + 0.34 * ((hash2(Math.round(x * 13), Math.round(z * 13) + Math.round(y * 7), seed) + 1) * 0.5);
    pos.setXYZ(i, x * n * 1.15, y * n * 0.72, z * n * 0.96);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Construye la geometría real de un nodo de malla procedural. */
export function buildGeometry(node: Pick<SceneNode, 'primitive' | 'params'>): THREE.BufferGeometry | null {
  const prim = node.primitive;
  if (!prim || prim === 'model') return null;
  const p = { ...defaultParams(prim), ...(node.params ?? {}) };
  switch (prim) {
    case 'box': return new THREE.BoxGeometry(p.width, p.height, p.depth, 4, 4, 4);
    case 'sphere': return new THREE.SphereGeometry(p.radius, Math.round(p.widthSegments), Math.round(p.heightSegments));
    case 'cylinder': return new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, Math.round(p.radialSegments));
    case 'cone': return new THREE.ConeGeometry(p.radius, p.height, Math.round(p.radialSegments));
    case 'plane': return new THREE.PlaneGeometry(p.width, p.height, Math.round(p.widthSegments), Math.round(p.heightSegments)).rotateX(-Math.PI / 2);
    case 'torus': return new THREE.TorusGeometry(p.radius, p.tube, Math.round(p.radialSegments), Math.round(p.tubularSegments)).rotateX(Math.PI / 2);
    case 'capsule': return new THREE.CapsuleGeometry(p.radius, p.length, Math.round(p.capSegments), Math.round(p.radialSegments));
    case 'terrain': return buildTerrain(p);
    case 'icosphere': return new THREE.IcosahedronGeometry(p.radius, Math.round(p.detail));
    case 'tube': return buildTube(p);
    case 'torusknot': return new THREE.TorusKnotGeometry(p.radius, p.tube, Math.round(p.tubularSegments), Math.round(p.radialSegments), Math.round(p.p), Math.round(p.q));
    case 'wedge': return buildWedge(p);
    case 'rock': return buildRock(p);
    case 'water': return new THREE.PlaneGeometry(p.width, p.depth, 8, 8).rotateX(-Math.PI / 2);
    case 'spawn': return new THREE.CylinderGeometry(p.radius, p.radius * 1.05, 0.14, 24);
    case 'grass': return new THREE.PlaneGeometry(0.1, Math.max(0.15, p.bladeHeight ?? 0.45), 1, 2);
    case 'tree_pine': return new THREE.ConeGeometry(p.radius ?? 1.35, (p.height ?? 3.8) * 0.78, 8);
    case 'tree_oak': return new THREE.IcosahedronGeometry(p.radius ?? 1.5, 1);
    case 'bush': return new THREE.IcosahedronGeometry(p.radius ?? 0.75, 1);
    case 'palm': return new THREE.CylinderGeometry(0.08, 0.16, p.height ?? 4.6, 8);
    default: return null;
  }
}

/** Estadísticas reales de la geometría (vértices, triángulos y coordenadas UV). */
export function computeGeometryStats(geo: THREE.BufferGeometry | null): { vertices: number; polygons: number; uvs: number } {
  if (!geo) return { vertices: 0, polygons: 0, uvs: 0 };
  const pos = geo.attributes.position;
  const vertices = pos ? pos.count : 0;
  const polygons = geo.index ? geo.index.count / 3 : Math.floor(vertices / 3);
  const uvs = geo.attributes.uv ? geo.attributes.uv.count : 0;
  return { vertices, polygons, uvs };
}

export function geometryStatsForNode(node: Pick<SceneNode, 'primitive' | 'params'>): { vertices: number; polygons: number; uvs: number } {
  const geo = buildGeometry(node);
  const stats = computeGeometryStats(geo);
  geo?.dispose();
  return stats;
}

/** Firma estructural para decidir cuándo reconstruir la geometría. */
export function geometrySignature(node: Pick<SceneNode, 'primitive' | 'params' | 'modelResourceId'>): string {
  return `${node.primitive ?? ''}|${node.modelResourceId ?? ''}|${JSON.stringify(node.params ?? {})}`;
}

/** Caja envolvente local (sin escala del nodo). */
export function localBounds(node: Pick<SceneNode, 'primitive' | 'params'>): THREE.Box3 | null {
  const geo = buildGeometry(node);
  if (!geo) return null;
  geo.computeBoundingBox();
  const box = geo.boundingBox?.clone() ?? null;
  geo.dispose();
  return box;
}
