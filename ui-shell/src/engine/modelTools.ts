import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { SceneNode } from '../types';
import { createGroupNode, v3 } from './project';
import { countObjectStats, parseModelBytes } from './assets';
import { buildGeometry } from './geometry';

export interface ModelDiagnostics {
  vertices: number;
  triangles: number;
  meshes: number;
  uvs: number;
  bones: number;
  hasSkeleton: boolean;
  size: { x: number; y: number; z: number };
  center: { x: number; y: number; z: number };
  minY: number;
  openEdges: number;
  nonManifoldEdges: number;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Diagnóstico geométrico general para cualquier modelo 3D (GLB/GLTF/OBJ/primitiva).
 * Cuenta vértices, triángulos, huesos embebidos, bounding box y bordes abiertos/no-manifold.
 */
export function analyzeObject3D(root: THREE.Object3D): ModelDiagnostics {
  root.updateMatrixWorld(true);
  const stats = countObjectStats(root);
  const box = new THREE.Box3().setFromObject(root);
  const sizeVec = new THREE.Vector3();
  const centerVec = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(sizeVec);
    box.getCenter(centerVec);
  }

  let bones = 0;
  let hasSkeleton = false;
  const edgeCounts = new Map<string, number>();
  let totalTrisAnalyzed = 0;
  const MAX_EDGE_TRIS = 60000;

  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones += 1;
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) hasSkeleton = true;
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || totalTrisAnalyzed >= MAX_EDGE_TRIS) return;
    const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const idx = m.geometry.index;
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    if (totalTrisAnalyzed + triCount > MAX_EDGE_TRIS) return;
    totalTrisAnalyzed += triCount;

    const kOf = (vi: number) =>
      `${Math.round(pos.getX(vi) * 1000)},${Math.round(pos.getY(vi) * 1000)},${Math.round(pos.getZ(vi) * 1000)}`;

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      const ks = [kOf(i0), kOf(i1), kOf(i2)];
      for (let e = 0; e < 3; e++) {
        const a = ks[e], b = ks[(e + 1) % 3];
        if (a === b) continue;
        const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
        edgeCounts.set(ek, (edgeCounts.get(ek) ?? 0) + 1);
      }
    }
  });

  let openEdges = 0;
  let nonManifoldEdges = 0;
  for (const c of edgeCounts.values()) {
    if (c === 1) openEdges += 1;
    else if (c > 2) nonManifoldEdges += 1;
  }

  return {
    vertices: stats.vertices,
    triangles: stats.polygons,
    meshes: stats.meshes,
    uvs: stats.uvs,
    bones,
    hasSkeleton,
    size: { x: r3(sizeVec.x), y: r3(sizeVec.y), z: r3(sizeVec.z) },
    center: { x: r3(centerVec.x), y: r3(centerVec.y), z: r3(centerVec.z) },
    minY: box.isEmpty() ? 0 : r3(box.min.y),
    openEdges,
    nonManifoldEdges,
  };
}

/**
 * Reconstruye / simplifica una BufferGeometry mediante vertex clustering 3D.
 * Funciona para cualquier malla (GLB, GLTF, OBJ o primitiva).
 */
export function simplifyGeometry(
  source: THREE.BufferGeometry,
  ratio: number,
  smoothNormals: boolean,
): THREE.BufferGeometry {
  const clamped = Math.max(0.1, Math.min(1, ratio));
  const geo = source.clone();
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos || pos.count < 3) return geo;

  if (clamped >= 0.99) {
    if (smoothNormals) geo.computeVertexNormals();
    else {
      const nonIdx = geo.index ? geo.toNonIndexed() : geo;
      nonIdx.computeVertexNormals();
      return nonIdx;
    }
    return geo;
  }

  geo.computeBoundingBox();
  const box = geo.boundingBox ?? new THREE.Box3();
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(1e-4, size.x, size.y, size.z);
  // Menor ratio -> celdas más grandes -> menos polígonos
  const res = Math.max(4, Math.round(Math.pow(clamped, 0.58) * 64));
  const cell = maxDim / res;

  const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined;
  const idx = geo.index;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

  interface Bucket {
    sumX: number; sumY: number; sumZ: number;
    sumU: number; sumV: number;
    count: number;
    outIdx: number;
  }
  const buckets = new Map<string, Bucket>();
  const vertToBucket = new Int32Array(pos.count);
  const bucketList: Bucket[] = [];

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const gx = Math.floor((x - box.min.x) / cell);
    const gy = Math.floor((y - box.min.y) / cell);
    const gz = Math.floor((z - box.min.z) / cell);
    const key = `${gx},${gy},${gz}`;
    let b = buckets.get(key);
    if (!b) {
      b = { sumX: 0, sumY: 0, sumZ: 0, sumU: 0, sumV: 0, count: 0, outIdx: bucketList.length };
      buckets.set(key, b);
      bucketList.push(b);
    }
    b.sumX += x; b.sumY += y; b.sumZ += z;
    if (uvAttr) { b.sumU += uvAttr.getX(i); b.sumV += uvAttr.getY(i); }
    b.count += 1;
    vertToBucket[i] = b.outIdx;
  }

  const outIndices: number[] = [];
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const a = vertToBucket[i0], b = vertToBucket[i1], c = vertToBucket[i2];
    if (a !== b && b !== c && a !== c) outIndices.push(a, b, c);
  }

  if (outIndices.length < 3) {
    if (smoothNormals) geo.computeVertexNormals();
    return geo;
  }

  const positions = new Float32Array(bucketList.length * 3);
  const uvs = uvAttr ? new Float32Array(bucketList.length * 2) : null;
  for (let i = 0; i < bucketList.length; i++) {
    const b = bucketList[i];
    positions[i * 3] = b.sumX / b.count;
    positions[i * 3 + 1] = b.sumY / b.count;
    positions[i * 3 + 2] = b.sumZ / b.count;
    if (uvs) {
      uvs[i * 2] = b.sumU / b.count;
      uvs[i * 2 + 1] = b.sumV / b.count;
    }
  }

  let out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (uvs) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setIndex(outIndices);
  if (!smoothNormals) out = out.toNonIndexed();
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  geo.dispose();
  return out;
}

/**
 * Reconstruye un modelo GLB/GLTF/OBJ (o primitiva) con un porcentaje objetivo de polígonos
 * y normales suavizadas o planas, devolviendo el binario GLB real y sus estadísticas.
 */
export async function rebuildNodeToGlb(
  node: SceneNode,
  resourceData: { data: Uint8Array; ext: string } | null,
  ratio: number,
  smoothNormals: boolean,
): Promise<{ bytes: Uint8Array; meta: { vertices: number; polygons: number; meshes: number; uvs: number } }> {
  const root = new THREE.Group();
  root.name = node.name;
  const disposables: THREE.BufferGeometry[] = [];

  if (node.primitive === 'model' && resourceData) {
    const parsed = await parseModelBytes(resourceData.data, resourceData.ext);
    parsed.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const rebuilt = simplifyGeometry(m.geometry, ratio, smoothNormals);
      disposables.push(rebuilt);
      m.geometry = rebuilt;
    });
    root.add(parsed.object);
  } else {
    const base = buildGeometry(node);
    if (!base) throw new Error('No se pudo construir la geometría de este objeto.');
    const rebuilt = simplifyGeometry(base, ratio, smoothNormals);
    base.dispose();
    disposables.push(rebuilt);
    const mat = new THREE.MeshStandardMaterial({ color: '#a7b0c0', roughness: 0.55, metalness: 0.05 });
    const mesh = new THREE.Mesh(rebuilt, mat);
    mesh.name = node.name;
    root.add(mesh);
  }

  try {
    const meta = countObjectStats(root);
    const exporter = new GLTFExporter();
    const res = await exporter.parseAsync(root, { binary: true });
    if (!(res instanceof ArrayBuffer)) throw new Error('No se pudo generar el binario GLB reconstruido.');
    return { bytes: new Uint8Array(res), meta };
  } finally {
    for (const g of disposables) g.dispose();
  }
}

/**
 * Extrae buffers unificados (vértices + índices) de cualquier Object3D para
 * construir un colisionador trimesh real en Rapier 3D.
 */
export function extractTrimeshBuffers(
  root: THREE.Object3D,
  worldScale: { x: number; y: number; z: number },
): { verts: Float32Array; indices: Uint32Array } | null {
  root.updateMatrixWorld(true);
  const vertChunks: number[] = [];
  const idxChunks: number[] = [];
  const tmp = new THREE.Vector3();
  let offset = 0;

  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos || pos.count === 0) return;

    for (let i = 0; i < pos.count; i++) {
      tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrixWorld);
      vertChunks.push(tmp.x * worldScale.x, tmp.y * worldScale.y, tmp.z * worldScale.z);
    }

    const idx = m.geometry.index;
    if (idx) {
      for (let i = 0; i < idx.count; i++) idxChunks.push(idx.getX(i) + offset);
    } else {
      for (let i = 0; i < pos.count; i++) idxChunks.push(i + offset);
    }
    offset += pos.count;
  });

  if (vertChunks.length < 9 || idxChunks.length < 3) return null;
  return {
    verts: new Float32Array(vertChunks),
    indices: new Uint32Array(idxChunks),
  };
}

/**
 * Crea una jerarquía de nodos-hueso editables adaptados al tamaño real del modelo
 * (sirve para cualquier modelo 3D, humanoide o no, para poder rotar y animar sus partes).
 */
export function createBoneRigNodes(
  existingNodes: SceneNode[],
  targetNode: SceneNode,
  diag: ModelDiagnostics,
): SceneNode[] {
  const acc = [...existingNodes];
  const created: SceneNode[] = [];
  const H = Math.max(0.4, diag.size.y);
  const W = Math.max(0.25, diag.size.x);
  const cx = diag.center.x;
  const cz = diag.center.z;
  const by = diag.minY;

  const mkBone = (name: string, parentId: string, x: number, y: number, z: number): SceneNode => {
    const g = createGroupNode(acc);
    g.name = name;
    g.parentId = parentId;
    g.position = v3(r3(x), r3(y), r3(z));
    g.tag = 'Hueso';
    acc.push(g);
    created.push(g);
    return g;
  };

  const rigRoot = mkBone(`Huesos_${targetNode.name}`, targetNode.id, cx, by + H * 0.5, cz);
  const hip = mkBone('Cadera', rigRoot.id, 0, -H * 0.02, 0);
  const spine = mkBone('Torso', hip.id, 0, H * 0.16, 0);
  mkBone('Cabeza', spine.id, 0, H * 0.24, 0);
  const shL = mkBone('Hombro_Izq', spine.id, -W * 0.24, H * 0.14, 0);
  mkBone('Mano_Izq', shL.id, -W * 0.16, -H * 0.18, 0);
  const shR = mkBone('Hombro_Der', spine.id, W * 0.24, H * 0.14, 0);
  mkBone('Mano_Der', shR.id, W * 0.16, -H * 0.18, 0);
  const legL = mkBone('Pierna_Izq', hip.id, -W * 0.11, -H * 0.06, 0);
  mkBone('Pie_Izq', legL.id, 0, -H * 0.4, 0);
  const legR = mkBone('Pierna_Der', hip.id, W * 0.11, -H * 0.06, 0);
  mkBone('Pie_Der', legR.id, 0, -H * 0.4, 0);

  return created;
}
