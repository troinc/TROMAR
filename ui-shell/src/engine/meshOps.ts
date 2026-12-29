import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SculptBrush } from '../types';

/* ============================================================================
 * Operaciones reales de modelado estilo Blender sobre THREE.BufferGeometry:
 * - Soldar vértices (weld)
 * - Quitar / disolver bordes pequeños o coplanares (edge dissolve)
 * - Bisel / chaflán paramétrico en bordes duros (bevel/chamfer)
 * - Subdivisión 1→4 + suavizado Laplaciano
 * - Auto-smooth de normales por ángulo de pliegue (como Blender)
 * - Espejo X/Y/Z (opcionalmente unido en una malla simétrica)
 * - Unir varias mallas (merge) en 1 draw call
 * - Pivote al suelo (origin to bottom)
 * - Pinceles 3D de escultura (Elevar, Hundir, Suavizar, Aplanar, Inflar)
 * ========================================================================== */

function cloneCleanForOps(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = source.clone();
  // Eliminar atributos no estándar que podrían romper mergeVertices/mergeGeometries
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') {
      g.deleteAttribute(name);
    }
  }
  return g;
}

/** Suelda vértices coincidentes o dentro de `tolerance` (equiv. Blender Merge by Distance). */
export function weldVertices(source: THREE.BufferGeometry, tolerance = 0.005): THREE.BufferGeometry {
  const g = cloneCleanForOps(source);
  const welded = mergeVertices(g, Math.max(1e-5, tolerance));
  g.dispose();
  welded.computeVertexNormals();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

/**
 * Quita/disuelve bordes cortos y suaviza aristas coplanares ("quitar bordes"):
 * colapsa vértices cercanos en proporción al tamaño de la malla y elimina triángulos degenerados.
 */
export function dissolveEdges(source: THREE.BufferGeometry, strength = 0.03): THREE.BufferGeometry {
  const g = cloneCleanForOps(source);
  g.computeBoundingBox();
  const size = g.boundingBox ? g.boundingBox.getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1);
  const maxDim = Math.max(1e-4, size.x, size.y, size.z);
  const tol = Math.max(1e-4, maxDim * Math.max(0.002, Math.min(0.18, strength)));

  // Primero soldar vértices duplicados para construir adyacencia real
  const base = g.index ? g.toNonIndexed() : g;
  const welded = mergeVertices(base, tol);
  if (base !== g) base.dispose();
  g.dispose();

  // Filtrar triángulos degenerados (área ~ 0)
  const pos = welded.attributes.position as THREE.BufferAttribute;
  const idx = welded.index;
  if (idx) {
    const kept: number[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const ab = new THREE.Vector3(), ac = new THREE.Vector3();
    for (let i = 0; i < idx.count; i += 3) {
      const i0 = idx.getX(i), i1 = idx.getX(i + 1), i2 = idx.getX(i + 2);
      if (i0 === i1 || i1 === i2 || i0 === i2) continue;
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      if (ab.cross(ac).lengthSq() < 1e-10) continue;
      kept.push(i0, i1, i2);
    }
    if (kept.length >= 3) welded.setIndex(kept);
  }
  welded.computeVertexNormals();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

/**
 * Bisel / chaflán paramétrico (estilo Blender Bevel):
 * desplaza los vértices de cada cara ligeramente hacia el centro de su cara y
 * vuelve a soldar creando transiciones más suaves en las aristas duras.
 */
export function bevelChamferGeometry(source: THREE.BufferGeometry, amount = 0.08): THREE.BufferGeometry {
  const amt = Math.max(0.01, Math.min(0.32, amount));
  const nonIdx = source.index ? source.toNonIndexed() : cloneCleanForOps(source);
  const pos = nonIdx.attributes.position as THREE.BufferAttribute;
  const triCount = Math.floor(pos.count / 3);

  // Construir grafo de vértices compartidos (por clave redondeada) para suavizar bordes
  const keyOf = (x: number, y: number, z: number) =>
    `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
  const groups = new Map<string, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(pos.getX(i), pos.getY(i), pos.getZ(i));
    const arr = groups.get(k);
    if (arr) arr.push(i); else groups.set(k, [i]);
  }

  // Generar nuevas caras con inset + puentes de chaflán entre caras vecinas
  const outPos: number[] = [];
  const insetCenters: THREE.Vector3[] = [];
  const origVerts: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  const insetVerts: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];

  for (let t = 0; t < triCount; t++) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, t * 3);
    const b = new THREE.Vector3().fromBufferAttribute(pos, t * 3 + 1);
    const c = new THREE.Vector3().fromBufferAttribute(pos, t * 3 + 2);
    const center = new THREE.Vector3().add(a).add(b).add(c).multiplyScalar(1 / 3);
    const ia = a.clone().lerp(center, amt);
    const ib = b.clone().lerp(center, amt);
    const ic = c.clone().lerp(center, amt);
    origVerts.push([a, b, c]);
    insetVerts.push([ia, ib, ic]);
    insetCenters.push(center);
    // Cara interior
    outPos.push(ia.x, ia.y, ia.z, ib.x, ib.y, ib.z, ic.x, ic.y, ic.z);
  }

  // Construir puentes de bisel a lo largo de aristas compartidas
  const edgeMap = new Map<string, { t: number; e: number; v0: THREE.Vector3; v1: THREE.Vector3; iv0: THREE.Vector3; iv1: THREE.Vector3 }[]>();
  for (let t = 0; t < triCount; t++) {
    const ov = origVerts[t];
    const iv = insetVerts[t];
    for (let e = 0; e < 3; e++) {
      const n = (e + 1) % 3;
      const k0 = keyOf(ov[e].x, ov[e].y, ov[e].z);
      const k1 = keyOf(ov[n].x, ov[n].y, ov[n].z);
      const ek = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
      const list = edgeMap.get(ek) ?? [];
      list.push({ t, e, v0: ov[e], v1: ov[n], iv0: iv[e], iv1: iv[n] });
      edgeMap.set(ek, list);
    }
  }

  for (const sides of edgeMap.values()) {
    if (sides.length !== 2) continue;
    const s0 = sides[0], s1 = sides[1];
    const d0 = s0.v0.distanceToSquared(s1.v0) < s0.v0.distanceToSquared(s1.v1);
    const j0 = d0 ? s1.iv0 : s1.iv1;
    const j1 = d0 ? s1.iv1 : s1.iv0;
    // Quad de bisel (2 triángulos) conectando los bordes inset de ambas caras
    outPos.push(
      s0.iv0.x, s0.iv0.y, s0.iv0.z,
      s0.iv1.x, s0.iv1.y, s0.iv1.z,
      j1.x, j1.y, j1.z,
      s0.iv0.x, s0.iv0.y, s0.iv0.z,
      j1.x, j1.y, j1.z,
      j0.x, j0.y, j0.z,
    );
  }

  // Rellenar esquinas (unir vértices originales hacia el centro de sus vértices inset)
  for (const idxs of groups.values()) {
    if (idxs.length < 3) continue;
    const ring: THREE.Vector3[] = [];
    for (const vi of idxs) {
      const t = Math.floor(vi / 3);
      const c = vi % 3;
      ring.push(insetVerts[t][c]);
    }
    const avg = new THREE.Vector3();
    for (const p of ring) avg.add(p);
    avg.multiplyScalar(1 / ring.length);
    const orig = new THREE.Vector3().fromBufferAttribute(pos, idxs[0]);
    const nrm = avg.clone().sub(orig).normalize();
    // Ordenar radialmente alrededor de nrm
    const up = Math.abs(nrm.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tx = new THREE.Vector3().crossVectors(up, nrm).normalize();
    const ty = new THREE.Vector3().crossVectors(nrm, tx).normalize();
    ring.sort((p, q) => {
      const dp = p.clone().sub(avg);
      const dq = q.clone().sub(avg);
      return Math.atan2(dp.dot(ty), dp.dot(tx)) - Math.atan2(dq.dot(ty), dq.dot(tx));
    });
    for (let i = 1; i < ring.length - 1; i++) {
      outPos.push(
        ring[0].x, ring[0].y, ring[0].z,
        ring[i].x, ring[i].y, ring[i].z,
        ring[i + 1].x, ring[i + 1].y, ring[i + 1].z,
      );
    }
  }

  nonIdx.dispose();
  let out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  const welded = mergeVertices(out, 1e-4);
  out.dispose();
  welded.computeVertexNormals();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

/** Subdivisión real 1→4 triángulos con suavizado Laplaciano opcional (para moldear con más detalle). */
export function subdivideGeometry(source: THREE.BufferGeometry, smoothFactor = 0.25): THREE.BufferGeometry {
  const nonIdx = source.index ? source.toNonIndexed() : cloneCleanForOps(source);
  const pos = nonIdx.attributes.position as THREE.BufferAttribute;
  const uv = nonIdx.attributes.uv as THREE.BufferAttribute | undefined;
  const triCount = Math.floor(pos.count / 3);
  if (triCount > 45000) {
    nonIdx.dispose();
    throw new Error('Demasiados polígonos para subdividir en tiempo real (>45k tri). Simplifica primero.');
  }

  const outPos = new Float32Array(triCount * 4 * 9);
  const outUv = uv ? new Float32Array(triCount * 4 * 6) : null;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), bc = new THREE.Vector3(), ca = new THREE.Vector3();
  const pushTri = (idx: number, p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3) => {
    const o = idx * 9;
    outPos[o] = p0.x; outPos[o + 1] = p0.y; outPos[o + 2] = p0.z;
    outPos[o + 3] = p1.x; outPos[o + 4] = p1.y; outPos[o + 5] = p1.z;
    outPos[o + 6] = p2.x; outPos[o + 7] = p2.y; outPos[o + 8] = p2.z;
  };
  const pushUv = (idx: number, u0: [number, number], u1: [number, number], u2: [number, number]) => {
    if (!outUv) return;
    const o = idx * 6;
    outUv[o] = u0[0]; outUv[o + 1] = u0[1];
    outUv[o + 2] = u1[0]; outUv[o + 3] = u1[1];
    outUv[o + 4] = u2[0]; outUv[o + 5] = u2[1];
  };

  for (let t = 0; t < triCount; t++) {
    a.fromBufferAttribute(pos, t * 3);
    b.fromBufferAttribute(pos, t * 3 + 1);
    c.fromBufferAttribute(pos, t * 3 + 2);
    ab.addVectors(a, b).multiplyScalar(0.5);
    bc.addVectors(b, c).multiplyScalar(0.5);
    ca.addVectors(c, a).multiplyScalar(0.5);
    const o = t * 4;
    pushTri(o, a, ab, ca);
    pushTri(o + 1, ab, b, bc);
    pushTri(o + 2, ca, bc, c);
    pushTri(o + 3, ab, bc, ca);
    if (uv) {
      const ua: [number, number] = [uv.getX(t * 3), uv.getY(t * 3)];
      const ub: [number, number] = [uv.getX(t * 3 + 1), uv.getY(t * 3 + 1)];
      const uc: [number, number] = [uv.getX(t * 3 + 2), uv.getY(t * 3 + 2)];
      const uab: [number, number] = [(ua[0] + ub[0]) * 0.5, (ua[1] + ub[1]) * 0.5];
      const ubc: [number, number] = [(ub[0] + uc[0]) * 0.5, (ub[1] + uc[1]) * 0.5];
      const uca: [number, number] = [(uc[0] + ua[0]) * 0.5, (uc[1] + ua[1]) * 0.5];
      pushUv(o, ua, uab, uca);
      pushUv(o + 1, uab, ub, ubc);
      pushUv(o + 2, uca, ubc, uc);
      pushUv(o + 3, uab, ubc, uca);
    }
  }

  nonIdx.dispose();
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (outUv) geo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  const welded = mergeVertices(geo, 1e-4);
  geo.dispose();
  if (smoothFactor > 0.001) {
    const smoothed = laplacianSmoothGeometry(welded, smoothFactor, 1);
    welded.dispose();
    return smoothed;
  }
  welded.computeVertexNormals();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

/** Suavizado Laplaciano real de vértices (suaviza esquinas/figuras sin destruir la silueta). */
export function laplacianSmoothGeometry(source: THREE.BufferGeometry, factor = 0.35, iterations = 1): THREE.BufferGeometry {
  const g = source.index ? source.clone() : mergeVertices(cloneCleanForOps(source), 1e-4);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const idx = g.index;
  if (!idx) return g;

  const neighbors: number[][] = Array.from({ length: pos.count }, () => []);
  const seen = new Set<number>();
  const addEdge = (a: number, b: number) => {
    const key = a < b ? a * 1000003 + b : b * 1000003 + a;
    if (seen.has(key)) return;
    seen.add(key);
    neighbors[a].push(b);
    neighbors[b].push(a);
  };
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
    addEdge(a, b); addEdge(b, c); addEdge(c, a);
  }

  const next = new Float32Array(pos.count * 3);
  const f = Math.max(0.05, Math.min(0.85, factor));
  for (let it = 0; it < Math.max(1, iterations); it++) {
    for (let i = 0; i < pos.count; i++) {
      const nb = neighbors[i];
      if (!nb.length) {
        next[i * 3] = pos.getX(i);
        next[i * 3 + 1] = pos.getY(i);
        next[i * 3 + 2] = pos.getZ(i);
        continue;
      }
      let sx = 0, sy = 0, sz = 0;
      for (const j of nb) {
        sx += pos.getX(j); sy += pos.getY(j); sz += pos.getZ(j);
      }
      const inv = 1 / nb.length;
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      next[i * 3] = x + (sx * inv - x) * f;
      next[i * 3 + 1] = y + (sy * inv - y) * f;
      next[i * 3 + 2] = z + (sz * inv - z) * f;
    }
    (pos.array as Float32Array).set(next);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Auto-smooth por ángulo de pliegue (equivalente a Blender Shade Auto Smooth). */
export function autoSmoothNormals(source: THREE.BufferGeometry, angleDeg = 42): THREE.BufferGeometry {
  const nonIdx = source.index ? source.toNonIndexed() : cloneCleanForOps(source);
  nonIdx.computeVertexNormals();
  const pos = nonIdx.attributes.position as THREE.BufferAttribute;
  const nrm = nonIdx.attributes.normal as THREE.BufferAttribute;
  const cosThresh = Math.cos(Math.max(0, Math.min(180, angleDeg)) * (Math.PI / 180));

  const faceNormals: THREE.Vector3[] = [];
  const triCount = Math.floor(pos.count / 3);
  const buckets = new Map<string, number[]>();
  const keyOf = (x: number, y: number, z: number) =>
    `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;

  for (let t = 0; t < triCount; t++) {
    const fn = new THREE.Vector3().fromBufferAttribute(nrm, t * 3).normalize();
    faceNormals.push(fn);
    for (let c = 0; c < 3; c++) {
      const vi = t * 3 + c;
      const k = keyOf(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
      const arr = buckets.get(k);
      if (arr) arr.push(vi); else buckets.set(k, [vi]);
    }
  }

  const outNrm = new Float32Array(pos.count * 3);
  const sum = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const myFace = faceNormals[Math.floor(i / 3)];
    const k = keyOf(pos.getX(i), pos.getY(i), pos.getZ(i));
    const list = buckets.get(k) ?? [i];
    sum.set(0, 0, 0);
    for (const j of list) {
      const f = faceNormals[Math.floor(j / 3)];
      if (myFace.dot(f) >= cosThresh) sum.add(f);
    }
    if (sum.lengthSq() > 1e-8) sum.normalize(); else sum.copy(myFace);
    outNrm[i * 3] = sum.x;
    outNrm[i * 3 + 1] = sum.y;
    outNrm[i * 3 + 2] = sum.z;
  }
  nonIdx.setAttribute('normal', new THREE.BufferAttribute(outNrm, 3));
  nonIdx.computeBoundingBox();
  nonIdx.computeBoundingSphere();
  return nonIdx;
}

/** Espeja una geometría sobre un eje y opcionalmente une original + copia simétrica. */
export function mirrorGeometry(source: THREE.BufferGeometry, axis: 'x' | 'y' | 'z', combine = true): THREE.BufferGeometry {
  const base = source.index ? source.toNonIndexed() : cloneCleanForOps(source);
  const mirrored = base.clone();
  const pos = mirrored.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    pos.setXYZ(i, axis === 'x' ? -x : x, axis === 'y' ? -y : y, axis === 'z' ? -z : z);
  }
  // Invertir winding para mantener normales hacia afuera
  for (let i = 0; i < pos.count; i += 3) {
    const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
    const x2 = pos.getX(i + 2), y2 = pos.getY(i + 2), z2 = pos.getZ(i + 2);
    pos.setXYZ(i + 1, x2, y2, z2);
    pos.setXYZ(i + 2, x1, y1, z1);
  }
  pos.needsUpdate = true;
  mirrored.computeVertexNormals();
  if (!combine) {
    base.dispose();
    mirrored.computeBoundingBox();
    mirrored.computeBoundingSphere();
    return mirrored;
  }
  const merged = mergeGeometries([base, mirrored], false);
  base.dispose();
  mirrored.dispose();
  if (!merged) throw new Error('No se pudo combinar el espejo.');
  const welded = mergeVertices(merged, 1e-4);
  merged.dispose();
  welded.computeVertexNormals();
  welded.computeBoundingBox();
  welded.computeBoundingSphere();
  return welded;
}

/** Une varias geometrías ya transformadas al mismo espacio en 1 sola BufferGeometry. */
export function mergeWorldGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (!geometries.length) throw new Error('No hay geometrías para unir.');
  const clean = geometries.map((src) => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    return g;
  });
  const merged = mergeGeometries(clean, false);
  clean.forEach((g) => g.dispose());
  if (!merged) throw new Error('No se pudieron unir las mallas.');
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Aplica una pincelada 3D de escultura en vivo sobre `geo` (coordenadas locales).
 * Soporta: raise (elevar), lower (hundir), smooth (suavizar), flatten (aplanar), inflate (inflar).
 * Devuelve `true` si se movió al menos un vértice.
 */
export function applySculptBrush(
  geo: THREE.BufferGeometry,
  localCenter: THREE.Vector3,
  localNormal: THREE.Vector3,
  brush: SculptBrush,
  radius: number,
  strength: number,
  symmetryX = false,
): boolean {
  if (brush === 'none') return false;
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return false;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const r = Math.max(0.05, radius);
  const r2 = r * r;
  const s = Math.max(0.01, Math.min(1, strength));
  const dirN = localNormal.clone().normalize();
  if (dirN.lengthSq() < 1e-6) dirN.set(0, 1, 0);

  const centers = symmetryX
    ? [
      { c: localCenter, n: dirN },
      { c: new THREE.Vector3(-localCenter.x, localCenter.y, localCenter.z), n: new THREE.Vector3(-dirN.x, dirN.y, dirN.z) },
    ]
    : [{ c: localCenter, n: dirN }];

  // Calcular promedio local si el pincel es smooth o flatten
  const avg = new THREE.Vector3();
  let avgCount = 0;
  if (brush === 'smooth' || brush === 'flatten') {
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - localCenter.x;
      const dy = pos.getY(i) - localCenter.y;
      const dz = pos.getZ(i) - localCenter.z;
      if (dx * dx + dy * dy + dz * dz <= r2) {
        avg.x += pos.getX(i); avg.y += pos.getY(i); avg.z += pos.getZ(i);
        avgCount += 1;
      }
    }
    if (avgCount > 0) avg.multiplyScalar(1 / avgCount);
  }

  let moved = false;
  const step = s * r * 0.22;
  const tmp = new THREE.Vector3();
  const vn = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    for (let ci = 0; ci < centers.length; ci++) {
      const { c, n } = centers[ci];
      const dx = x - c.x, dy = y - c.y, dz = z - c.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) / r;
      const falloff = 0.5 * (1 + Math.cos(Math.PI * d)); // suavizado cosenoidal
      if (falloff <= 0.0001) continue;
      moved = true;

      if (brush === 'raise') {
        x += n.x * step * falloff;
        y += n.y * step * falloff;
        z += n.z * step * falloff;
      } else if (brush === 'lower') {
        x -= n.x * step * falloff;
        y -= n.y * step * falloff;
        z -= n.z * step * falloff;
      } else if (brush === 'inflate') {
        vn.fromBufferAttribute(nrm, i).normalize();
        x += vn.x * step * falloff * 0.85;
        y += vn.y * step * falloff * 0.85;
        z += vn.z * step * falloff * 0.85;
      } else if (brush === 'smooth' && avgCount > 0) {
        const ax = ci === 1 ? -avg.x : avg.x;
        const t = falloff * s * 0.35;
        x += (ax - x) * t;
        y += (avg.y - y) * t;
        z += (avg.z - z) * t;
      } else if (brush === 'flatten' && avgCount > 0) {
        const ax = ci === 1 ? -avg.x : avg.x;
        tmp.set(x - ax, y - avg.y, z - avg.z);
        const distPlane = tmp.dot(n);
        const t = falloff * s * 0.45;
        x -= n.x * distPlane * t;
        y -= n.y * distPlane * t;
        z -= n.z * distPlane * t;
      }
    }
    if (moved) pos.setXYZ(i, x, y, z);
  }

  if (moved) {
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
  return moved;
}

/** Convierte una BufferGeometry modificada a bytes GLB reales para guardarla en Recursos y el borrador único. */
export async function geometryToGlbBytes(
  geo: THREE.BufferGeometry,
  name: string,
  color = '#a7b0c0',
): Promise<{ bytes: Uint8Array; meta: { vertices: number; polygons: number; meshes: number; uvs: number } }> {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  const root = new THREE.Group();
  root.add(mesh);
  const exporter = new GLTFExporter();
  const res = await exporter.parseAsync(root, { binary: true });
  mat.dispose();
  if (!(res instanceof ArrayBuffer)) throw new Error('No se pudo serializar la geometría a GLB.');
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  const vertices = pos ? pos.count : 0;
  const polygons = geo.index ? Math.floor(geo.index.count / 3) : Math.floor(vertices / 3);
  const uvs = geo.attributes.uv ? geo.attributes.uv.count : 0;
  return { bytes: new Uint8Array(res), meta: { vertices, polygons, meshes: 1, uvs } };
}
