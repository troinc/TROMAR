import * as THREE from 'three';
import type { PaintedZone, PaintLayer, VertexPaintData } from '../types';
import { base64ToBytes, bytesToBase64 } from './assets';

/* ============================================================================
 * Pintura 3D real por vértice/triángulo (similar a escaner_v89.html):
 * - Guarda la capa por vértice en un Uint8Array compacto (0=nada, 1=física,
 *   2=colisión, 3=ambas), más rebote/fricción opcionales (0..255).
 * - Se pinta directo en la geometría 3D con coloración por vértice (se adapta
 *   a curvas, esquinas y modelos esculpidos — nada de parches planos 2D).
 * - Devuelve historial por trazo para deshacer pinceladas individuales.
 * ========================================================================== */

export const PAINT_CODE_NONE = 0;
export const PAINT_CODE_PHYSICS = 1;
export const PAINT_CODE_COLLISION = 2;
export const PAINT_CODE_BOTH = 3;
export const PAINT_CODE_EXCLUDE = 4;

export function layerToCode(layer: PaintLayer): number {
  if (layer === 'none') return PAINT_CODE_EXCLUDE;
  if (layer === 'physics') return PAINT_CODE_PHYSICS;
  if (layer === 'collision') return PAINT_CODE_COLLISION;
  return PAINT_CODE_BOTH;
}

export function codeToLayer(code: number): PaintLayer | null {
  if (code === PAINT_CODE_EXCLUDE) return 'none';
  if (code === PAINT_CODE_PHYSICS) return 'physics';
  if (code === PAINT_CODE_COLLISION) return 'collision';
  if (code === PAINT_CODE_BOTH) return 'both';
  return null;
}

const COL_BASE = new THREE.Color('#ffffff');
const COL_PHYSICS = new THREE.Color('#22d3ee');
const COL_COLLISION = new THREE.Color('#fb923c');
const COL_BOTH = new THREE.Color('#a78bfa');
const COL_EXCLUDE = new THREE.Color('#f43f5e');

export function colorForCode(code: number): THREE.Color {
  if (code === PAINT_CODE_EXCLUDE) return COL_EXCLUDE;
  if (code === PAINT_CODE_PHYSICS) return COL_PHYSICS;
  if (code === PAINT_CODE_COLLISION) return COL_COLLISION;
  if (code === PAINT_CODE_BOTH) return COL_BOTH;
  return COL_BASE;
}

export interface VertexPaintBuffers {
  layers: Uint8Array;
  bounce: Uint8Array;
  friction: Uint8Array;
}

export function decodeVertexPaint(vp: VertexPaintData | undefined, vertexCount: number): VertexPaintBuffers {
  const layers = new Uint8Array(vertexCount);
  const bounce = new Uint8Array(vertexCount);
  const friction = new Uint8Array(vertexCount);
  bounce.fill(89);   // ~0.35
  friction.fill(179); // ~0.70
  if (vp && vp.vertexCount === vertexCount) {
    try {
      const l = base64ToBytes(vp.layersB64);
      layers.set(l.subarray(0, Math.min(l.length, vertexCount)));
      if (vp.bounceB64) {
        const b = base64ToBytes(vp.bounceB64);
        bounce.set(b.subarray(0, Math.min(b.length, vertexCount)));
      }
      if (vp.frictionB64) {
        const f = base64ToBytes(vp.frictionB64);
        friction.set(f.subarray(0, Math.min(f.length, vertexCount)));
      }
    } catch { /* fallback vacío */ }
  }
  return { layers, bounce, friction };
}

export function encodeVertexPaint(buf: VertexPaintBuffers): VertexPaintData | undefined {
  let hasAny = false;
  for (let i = 0; i < buf.layers.length; i++) {
    if (buf.layers[i] !== 0) { hasAny = true; break; }
  }
  if (!hasAny) return undefined;
  return {
    vertexCount: buf.layers.length,
    layersB64: bytesToBase64(buf.layers),
    bounceB64: bytesToBase64(buf.bounce),
    frictionB64: bytesToBase64(buf.friction),
  };
}

export interface PaintUndoItem {
  index: number;
  prevLayer: number;
  prevBounce: number;
  prevFriction: number;
}

/** Pinta o borra (`code = 0`) todos los vértices dentro de la esfera local `(localCenter, radius)`. */
export function paintVerticesSphere(
  pos: THREE.BufferAttribute,
  buf: VertexPaintBuffers,
  localCenter: THREE.Vector3,
  radius: number,
  code: number,
  bounceVal: number,
  frictionVal: number,
): PaintUndoItem[] {
  const undo: PaintUndoItem[] = [];
  const r2 = Math.max(0.02, radius) ** 2;
  const bb = Math.max(0, Math.min(255, Math.round(bounceVal * 255)));
  const fb = Math.max(0, Math.min(255, Math.round(frictionVal * 255)));
  const n = Math.min(pos.count, buf.layers.length);
  for (let i = 0; i < n; i++) {
    const dx = pos.getX(i) - localCenter.x;
    const dy = pos.getY(i) - localCenter.y;
    const dz = pos.getZ(i) - localCenter.z;
    if (dx * dx + dy * dy + dz * dz <= r2) {
      const prevLayer = buf.layers[i];
      const prevBounce = buf.bounce[i];
      const prevFriction = buf.friction[i];
      if (prevLayer !== code || (code !== 0 && code !== PAINT_CODE_COLLISION && (prevBounce !== bb || prevFriction !== fb))) {
        undo.push({ index: i, prevLayer, prevBounce, prevFriction });
        buf.layers[i] = code;
        if (code !== 0 && code !== PAINT_CODE_COLLISION) {
          buf.bounce[i] = bb;
          buf.friction[i] = fb;
        }
      }
    }
  }
  return undo;
}

/** Construye o actualiza el atributo `color` de un BufferGeometry a partir de `layers`. */
export function applyVertexPaintColors(geo: THREE.BufferGeometry, layers: Uint8Array): boolean {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return false;
  const count = pos.count;
  let any = false;
  let maskAttr = geo.attributes.aPaintCode as THREE.BufferAttribute | undefined;
  if (!maskAttr || maskAttr.count !== count) {
    maskAttr = new THREE.BufferAttribute(new Float32Array(count), 1);
    geo.setAttribute('aPaintCode', maskAttr);
  }
  const mArr = maskAttr.array as Float32Array;
  for (let i = 0; i < count; i++) {
    const code = i < layers.length ? layers[i] : 0;
    mArr[i] = code;
    if (code !== 0) any = true;
  }
  maskAttr.needsUpdate = true;
  geo.userData.hasPaintMask = any;
  return any;
}

const DEEP_PAINT_VERT = /* glsl */ `
attribute float aPaintCode;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vCode;
void main() {
  vCode = aPaintCode;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewDir = -mvPos.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPos;
}
`;

const DEEP_PAINT_FRAG = /* glsl */ `
precision mediump float;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vCode;
void main() {
  if (vCode < 0.35) discard;
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewDir);
  // Iluminación direccional 3D (igual que escaner_v89.html) para que la pintura respete los polígonos y sombras
  float key = max(0.0, dot(N, normalize(vec3(-0.35, 0.72, 0.65))));
  float fill = max(0.0, dot(N, normalize(vec3(0.55, -0.22, -0.55)))) * 0.28;
  float k = 0.28 + 0.72 * key + fill;
  // Borde Fresnel sutil para dar profundidad en pliegues, esquinas y curvas
  float rim = pow(1.0 - max(0.0, dot(N, V)), 2.4);
  vec3 cPhys = vec3(0.14, 0.83, 0.93);
  vec3 cCol = vec3(0.98, 0.57, 0.24);
  vec3 cBoth = vec3(0.65, 0.54, 0.98);
  vec3 cExcl = vec3(0.96, 0.25, 0.37);
  vec3 tint = cPhys;
  if (vCode >= 3.5) tint = cExcl;
  else if (vCode >= 2.5) tint = cBoth;
  else if (vCode >= 1.5) tint = cCol;
  else if (vCode < 1.5) tint = mix(cPhys, cCol, clamp((vCode - 1.0), 0.0, 1.0));
  vec3 shaded = tint * k * (0.86 + rim * 0.34);
  gl_FragColor = vec4(shaded, clamp(0.76 + rim * 0.14, 0.0, 0.88));
}
`;

let sharedDeepPaintMat: THREE.ShaderMaterial | null = null;

/**
 * Material GLSL compartido que envuelve los polígonos exactos del modelo 3D con
 * iluminación direccional y profundidad Fresnel (sin manchas planas 2D ni sobrescribir texturas).
 */
export function getDeepPaintMaterial(): THREE.ShaderMaterial {
  if (!sharedDeepPaintMat) {
    sharedDeepPaintMat = new THREE.ShaderMaterial({
      vertexShader: DEEP_PAINT_VERT,
      fragmentShader: DEEP_PAINT_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
  }
  return sharedDeepPaintMat;
}

/** Adjunta o actualiza el overlay de pintura profunda sobre la geometría exacta de `mesh`. */
export function syncDeepPaintOverlay(mesh: THREE.Mesh, hasPaint: boolean): void {
  const existing = mesh.children.find((c) => c.userData?.isDeepPaintOverlay) as THREE.Mesh | undefined;
  if (!hasPaint) {
    if (existing) existing.visible = false;
    return;
  }
  if (!existing) {
    const overlay = new THREE.Mesh(mesh.geometry, getDeepPaintMaterial());
    overlay.name = '__deep_paint__';
    overlay.userData.isDeepPaintOverlay = true;
    overlay.userData.isPaintOverlay = true;
    overlay.renderOrder = 14;
    overlay.raycast = () => undefined;
    mesh.add(overlay);
  } else {
    if (existing.geometry !== mesh.geometry) existing.geometry = mesh.geometry;
    existing.visible = true;
  }
}

export interface ZonePhysicsCluster {
  x: number;
  y: number;
  z: number;
  radius: number;
  layer: PaintLayer;
  bounce: number;
  friction: number;
  count: number;
}

/**
 * Agrupa zonas pintadas cercanas en clústeres locales para crear sub-colisionadores
 * reales en Rapier con su propio rebote y fricción por zona (en vez de promediar todo).
 */
export function clusterPaintedZones(
  zones: PaintedZone[],
  fallbackBounce: number,
  fallbackFriction: number,
  maxClusters = 16,
): ZonePhysicsCluster[] {
  if (!zones.length) return [];
  const clusters: Array<{
    sx: number; sy: number; sz: number;
    maxR: number;
    sb: number; bf: number;
    sf: number; ff: number;
    layer: PaintLayer;
    points: PaintedZone[];
  }> = [];

  for (const z of zones) {
    const r = Math.max(0.06, z.r ?? 0.16);
    const mergeDist = Math.max(0.45, r * 3.0);
    const layer: PaintLayer = z.layer === 'physics' || z.layer === 'collision' || z.layer === 'both' ? z.layer : 'both';
    let best = -1;
    let bestD = mergeDist * mergeDist;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      if (c.layer !== layer) continue;
      const n = c.points.length;
      const cx = c.sx / n, cy = c.sy / n, cz = c.sz / n;
      const d2 = (z.x - cx) ** 2 + (z.y - cy) ** 2 + (z.z - cz) ** 2;
      if (d2 <= bestD) { bestD = d2; best = i; }
    }
    if (best >= 0) {
      const c = clusters[best];
      c.sx += z.x; c.sy += z.y; c.sz += z.z;
      c.maxR = Math.max(c.maxR, r);
      if (typeof z.bounce === 'number') { c.sb += z.bounce; c.bf += 1; }
      if (typeof z.friction === 'number') { c.sf += z.friction; c.ff += 1; }
      c.points.push(z);
    } else if (clusters.length < maxClusters) {
      clusters.push({
        sx: z.x, sy: z.y, sz: z.z,
        maxR: r,
        sb: typeof z.bounce === 'number' ? z.bounce : 0,
        bf: typeof z.bounce === 'number' ? 1 : 0,
        sf: typeof z.friction === 'number' ? z.friction : 0,
        ff: typeof z.friction === 'number' ? 1 : 0,
        layer,
        points: [z],
      });
    }
  }

  return clusters.map((c) => {
    const n = c.points.length;
    const cx = c.sx / n, cy = c.sy / n, cz = c.sz / n;
    let maxDist = c.maxR;
    for (const p of c.points) {
      const d = Math.hypot(p.x - cx, p.y - cy, p.z - cz) + (p.r ?? 0.14);
      if (d > maxDist) maxDist = d;
    }
    return {
      x: cx, y: cy, z: cz,
      radius: Math.max(0.08, Math.min(2.2, maxDist)),
      layer: c.layer,
      bounce: c.bf > 0 ? c.sb / c.bf : fallbackBounce,
      friction: c.ff > 0 ? c.sf / c.ff : fallbackFriction,
      count: n,
    };
  });
}
