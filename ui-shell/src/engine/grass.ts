import * as THREE from 'three';
import type { ScatterInstance, SceneNode } from '../types';
import { sampleTerrainHeight } from './geometry';

/* ============================================================================
 * Pasto realista ligero (InstancedMesh + shader de viento + LOD por distancia)
 * y mallas estilizadas compuestas para la Caja de herramientas (pino, roble,
 * arbusto, palmera, agua y spawn). Todo usa mínimos draw calls para ir fluido
 * en PCs de oficina de pocos recursos.
 * ========================================================================== */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Construye una brizna de pasto curvada con punta fina (solo 5 triángulos por brizna). */
export function buildGrassBladeGeometry(height = 0.45, width = 0.085): THREE.BufferGeometry {
  const segs = 3;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const rootCol = new THREE.Color('#1f4b1a');
  const tipCol = new THREE.Color('#8cd94a');
  const tmpCol = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = width * (1 - t * 0.88);
    const y = t * height;
    const bend = t * t * height * 0.24;
    tmpCol.lerpColors(rootCol, tipCol, Math.pow(t, 0.85));

    if (i < segs) {
      positions.push(-w / 2, y, bend, w / 2, y, bend);
      uvs.push(0, t, 1, t);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b, tmpCol.r, tmpCol.g, tmpCol.b);
    } else {
      // Punta triangular
      positions.push(0, y, bend * 1.15);
      uvs.push(0.5, 1);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  for (let i = 0; i < segs - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const lastBase = (segs - 1) * 2;
  const tip = segs * 2;
  indices.push(lastBase, lastBase + 1, tip);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export interface GrassUniforms {
  uTime: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uWindStrength: { value: number };
  uWindSpeed: { value: number };
  uWindGusts: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uLodDist: { value: number };
  uCamPos: { value: THREE.Vector3 };
}

/** Material de pasto físico con viento direccional, ráfagas, translucidez solar y LOD por distancia. */
export function createGrassMaterial(baseColor = '#5fa83a'): { material: THREE.MeshStandardMaterial; uniforms: GrassUniforms } {
  const uniforms: GrassUniforms = {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.82, 0.57) },
    uWindStrength: { value: 0.24 },
    uWindSpeed: { value: 1.0 },
    uWindGusts: { value: 0.45 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5) },
    uSunColor: { value: new THREE.Color('#fff1d6') },
    uLodDist: { value: 64 },
    uCamPos: { value: new THREE.Vector3() },
  };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseColor),
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindSpeed = uniforms.uWindSpeed;
    shader.uniforms.uWindGusts = uniforms.uWindGusts;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.uniforms.uLodDist = uniforms.uLodDist;
    shader.uniforms.uCamPos = uniforms.uCamPos;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform float uWindStrength;
        uniform float uWindSpeed;
        uniform float uWindGusts;
        uniform float uLodDist;
        uniform vec3 uCamPos;
        varying float vBladeTip;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBladeTip = uv.y;
        vec4 _wInst = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          _wInst = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          _wInst = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        float _dist = length(_wInst.xyz - uCamPos);
        float _lod = 1.0 - smoothstep(uLodDist * 0.62, uLodDist, _dist);
        float _bend = uv.y * uv.y;
        float _proj = dot(_wInst.xz, normalize(uWindDir + vec2(0.0001)));
        float _t = uTime * max(0.05, uWindSpeed);
        float _gust = sin(_t * 1.4 - _proj * 0.22) * 0.5 + 0.5;
        float _gustBoost = mix(1.0, 0.45 + 1.65 * _gust * _gust, uWindGusts);
        float _flutter = sin(_t * 4.2 + _wInst.x * 2.1 + _wInst.z * 1.7) * 0.24;
        float _lean = (0.35 + 0.65 * _gust + _flutter) * uWindStrength * _gustBoost * _bend;
        vec2 _wd = normalize(uWindDir + vec2(0.0001));
        transformed.x += _wd.x * _lean;
        transformed.z += _wd.y * _lean;
        transformed.y = max(0.01, transformed.y * (1.0 - min(0.32, abs(_lean) * 0.42)) * _lod);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying float vBladeTip;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Translucidez cálida del sol atravesando las puntas de las briznas
        totalEmissiveRadiance += uSunColor * (0.04 + 0.14 * vBladeTip * vBladeTip) * clamp(uSunDir.y * 1.5, 0.0, 1.0);`,
      );
  };
  mat.customProgramCacheKey = () => 'tromar-grass-wind-v2';
  return { material: mat, uniforms };
}

/**
 * Genera el InstancedMesh de un nodo `grass` (si tiene `scatterItems` usa esas posiciones,
 * si no genera un parche procedural determinista según `radius`, `count`, `seed`).
 */
export function buildGrassMesh(
  node: SceneNode,
  densityScale = 1,
  terrainNodes?: SceneNode[],
  baseColor?: string,
): { mesh: THREE.InstancedMesh; uniforms: GrassUniforms } {
  const p = node.params ?? {};
  const radius = Math.max(1, p.radius ?? 6);
  const rawCount = Math.max(40, Math.round((p.count ?? 900) * Math.max(0.25, densityScale)));
  const bladeH = Math.max(0.12, p.bladeHeight ?? 0.45);
  const seed = Math.round(p.seed ?? 1);

  const items: ScatterInstance[] = [];
  if (node.scatterItems?.length) {
    const stride = densityScale < 0.7 ? 2 : 1;
    for (let i = 0; i < node.scatterItems.length; i += stride) items.push(node.scatterItems[i]);
  } else {
    const rnd = mulberry32(seed * 48271 + 13);
    const activeTerrain = terrainNodes?.find((t) => t.primitive === 'terrain' && t.visible);
    for (let i = 0; i < rawCount; i++) {
      const ang = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * radius;
      const lx = Math.cos(ang) * rr;
      const lz = Math.sin(ang) * rr;
      let ly = 0;
      if (activeTerrain) {
        const wx = node.position.x + lx - activeTerrain.position.x;
        const wz = node.position.z + lz - activeTerrain.position.z;
        ly = activeTerrain.position.y + sampleTerrainHeight(wx, wz, activeTerrain.params) - node.position.y;
      }
      items.push({
        x: lx,
        y: ly,
        z: lz,
        ry: rnd() * Math.PI * 2,
        s: 0.65 + rnd() * 0.75,
        tilt: (rnd() - 0.5) * 0.25,
        hue: (rnd() - 0.5) * 0.14,
      });
    }
  }

  const geo = buildGrassBladeGeometry(bladeH, Math.max(0.055, bladeH * 0.21));
  const { material, uniforms } = createGrassMaterial(baseColor ?? '#6eb846');
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, items.length));
  mesh.name = node.name;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = true;

  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  const bMin = new THREE.Vector3(Infinity, Infinity, Infinity);
  const bMax = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(it.tilt ?? 0, it.ry, (it.tilt ?? 0) * 0.5);
    dummy.scale.set(it.s * 1.15, it.s, it.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const hShift = it.hue ?? 0;
    c.setHSL(0.26 + hShift * 0.18, 0.45, 0.75 + hShift * 0.4);
    mesh.setColorAt(i, c);
    const topY = it.y + bladeH * it.s * 1.25;
    if (it.x < bMin.x) bMin.x = it.x;
    if (it.y < bMin.y) bMin.y = it.y;
    if (it.z < bMin.z) bMin.z = it.z;
    if (it.x > bMax.x) bMax.x = it.x;
    if (topY > bMax.y) bMax.y = topY;
    if (it.z > bMax.z) bMax.z = it.z;
  }
  if (items.length > 0 && Number.isFinite(bMin.x)) {
    const pad = Math.max(0.5, bladeH * 1.5);
    mesh.boundingBox = new THREE.Box3(
      new THREE.Vector3(bMin.x - pad, bMin.y - 0.2, bMin.z - pad),
      new THREE.Vector3(bMax.x + pad, bMax.y + pad, bMax.z + pad),
    );
    mesh.boundingSphere = new THREE.Sphere();
    mesh.boundingBox.getBoundingSphere(mesh.boundingSphere);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.userData.isGrassMesh = true;
  return { mesh, uniforms };
}

/** Construye un grupo compuesto estilizado para árboles, arbustos, palmeras, agua y spawn. */
export function buildToolboxPropGroup(node: SceneNode): THREE.Group | null {
  const prim = node.primitive;
  if (!prim) return null;
  const p = node.params ?? {};

  if (prim === 'tree_pine') {
    const g = new THREE.Group();
    const h = Math.max(1.2, p.height ?? 3.8);
    const r = Math.max(0.5, p.radius ?? 1.35);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.92 });
    const leafMat1 = new THREE.MeshStandardMaterial({ color: '#245834', roughness: 0.84 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: '#2f6d3e', roughness: 0.84 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.08, r * 0.14, h * 0.42, 7), trunkMat);
    trunk.position.y = h * 0.21;
    trunk.castShadow = true; trunk.receiveShadow = true;
    g.add(trunk);
    const tiers = 3;
    for (let i = 0; i < tiers; i++) {
      const f = i / tiers;
      const tierH = h * (0.42 - f * 0.07);
      const tierR = r * (1 - f * 0.28);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tierR, tierH, 8), i % 2 === 0 ? leafMat1 : leafMat2);
      cone.position.y = h * 0.36 + i * (h * 0.21) + tierH * 0.2;
      cone.rotation.y = i * 0.4;
      cone.castShadow = true; cone.receiveShadow = true;
      g.add(cone);
    }
    return g;
  }

  if (prim === 'tree_oak') {
    const g = new THREE.Group();
    const h = Math.max(1.2, p.height ?? 3.6);
    const r = Math.max(0.5, p.radius ?? 1.5);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b472b', roughness: 0.92 });
    const leafA = new THREE.MeshStandardMaterial({ color: '#3f7d34', roughness: 0.86 });
    const leafB = new THREE.MeshStandardMaterial({ color: '#54963f', roughness: 0.86 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.1, r * 0.17, h * 0.52, 8), trunkMat);
    trunk.position.y = h * 0.26;
    trunk.castShadow = true; trunk.receiveShadow = true;
    g.add(trunk);
    const puffs: Array<[number, number, number, number]> = [
      [0, h * 0.72, 0, r * 0.62],
      [-r * 0.38, h * 0.62, r * 0.22, r * 0.45],
      [r * 0.36, h * 0.64, -r * 0.18, r * 0.46],
      [0.05 * r, h * 0.61, -r * 0.38, r * 0.42],
      [-0.12 * r, h * 0.88, 0.1 * r, r * 0.38],
    ];
    puffs.forEach(([x, y, z, pr], i) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(pr, 1), i % 2 === 0 ? leafA : leafB);
      m.position.set(x, y, z);
      m.scale.set(1.06, 0.86, 1.02);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    });
    return g;
  }

  if (prim === 'bush') {
    const g = new THREE.Group();
    const r = Math.max(0.2, p.radius ?? 0.75);
    const matA = new THREE.MeshStandardMaterial({ color: '#356b2e', roughness: 0.9 });
    const matB = new THREE.MeshStandardMaterial({ color: '#4b8a3b', roughness: 0.9 });
    const blobs: Array<[number, number, number, number]> = [
      [0, r * 0.42, 0, r * 0.68],
      [-r * 0.45, r * 0.32, r * 0.18, r * 0.46],
      [r * 0.42, r * 0.3, -r * 0.16, r * 0.44],
      [r * 0.08, r * 0.32, r * 0.4, r * 0.4],
    ];
    blobs.forEach(([x, y, z, br], i) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(br, 1), i % 2 === 0 ? matA : matB);
      m.position.set(x, y, z);
      m.scale.set(1.08, 0.78, 1);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    });
    return g;
  }

  if (prim === 'palm') {
    const g = new THREE.Group();
    const h = Math.max(1.8, p.height ?? 4.6);
    const r = Math.max(0.8, p.radius ?? 1.9);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#8a6642', roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#4a963f', roughness: 0.8, side: THREE.DoubleSide });
    const segs = 5;
    let cx = 0, cy = 0;
    for (let i = 0; i < segs; i++) {
      const sh = h / segs;
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09 + (1 - i / segs) * 0.05, 0.11 + (1 - i / segs) * 0.06, sh * 1.05, 7),
        trunkMat,
      );
      seg.position.set(cx + i * 0.06, cy + sh * 0.5, 0);
      seg.rotation.z = -0.06 * (i + 1);
      seg.castShadow = true; seg.receiveShadow = true;
      g.add(seg);
      cx += i * 0.06;
      cy += sh;
    }
    const frondCount = 7;
    const frondGeo = new THREE.BoxGeometry(r, 0.05, r * 0.24);
    frondGeo.translate(r * 0.48, 0, 0);
    for (let i = 0; i < frondCount; i++) {
      const ang = (i / frondCount) * Math.PI * 2;
      const frond = new THREE.Mesh(frondGeo.clone(), leafMat);
      frond.position.set(cx, cy - 0.1, 0);
      frond.rotation.y = ang;
      frond.rotation.z = -0.35 - (i % 2) * 0.12;
      frond.castShadow = true;
      g.add(frond);
    }
    frondGeo.dispose();
    return g;
  }

  if (prim === 'water') {
    const g = new THREE.Group();
    const w = Math.max(1, p.width ?? 16);
    const d = Math.max(1, p.depth ?? 16);
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#1b6d94',
      roughness: 0.04,
      metalness: 0.82,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 1.85,
      depthWrite: false,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 16, 16).rotateX(-Math.PI / 2), waterMat);
    plane.receiveShadow = true;
    plane.userData.isWaterSurface = true;
    g.add(plane);
    return g;
  }

  if (prim === 'spawn') {
    const g = new THREE.Group();
    const r = Math.max(0.3, p.radius ?? 0.8);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r * 1.08, 0.12, 24),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.5 }),
    );
    base.position.y = 0.06;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(r * 0.72, 0.05, 10, 28).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 1.4, roughness: 0.25 }),
    );
    ring.position.y = 0.13;
    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(r * 0.24, r * 0.52, 4).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#34d399', emissive: '#10b981', emissiveIntensity: 0.9 }),
    );
    arrow.position.set(0, 0.28, -r * 0.3);
    g.add(base, ring, arrow);
    return g;
  }

  return null;
}

/** Calcula una lista de posiciones de pasto / scatter sobre una zona alrededor de (cx, cz). */
export function generateScatterInstances(
  centerLocal: { x: number; y: number; z: number },
  radius: number,
  count: number,
  seed: number,
  terrainHeightFn?: (wx: number, wz: number) => number,
  nodeWorldOrigin?: { x: number; y: number; z: number },
): ScatterInstance[] {
  const rnd = mulberry32(seed * 7919 + 31);
  const out: ScatterInstance[] = [];
  const ox = nodeWorldOrigin?.x ?? 0;
  const oy = nodeWorldOrigin?.y ?? 0;
  const oz = nodeWorldOrigin?.z ?? 0;
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * radius;
    const x = centerLocal.x + Math.cos(a) * rr;
    const z = centerLocal.z + Math.sin(a) * rr;
    const y = terrainHeightFn ? terrainHeightFn(ox + x, oz + z) - oy : centerLocal.y;
    out.push({
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000,
      z: Math.round(z * 1000) / 1000,
      ry: Math.round(rnd() * Math.PI * 200) / 100,
      s: Math.round((0.68 + rnd() * 0.72) * 100) / 100,
      tilt: Math.round((rnd() - 0.5) * 24) / 100,
      hue: Math.round((rnd() - 0.5) * 16) / 100,
    });
  }
  return out;
}
