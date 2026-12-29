import * as THREE from 'three';

/* ============================================================================
 * Terreno realista con biomas por altura/pendiente + zonas de charcos húmedos
 * reflectantes (sin texturas pesadas: usa vertex colors + ruido procedural).
 * ========================================================================== */

const COL_SAND = new THREE.Color('#c8b07a');
const COL_MUD_WET = new THREE.Color('#473b2c');
const COL_GRASS = new THREE.Color('#5a983e');
const COL_GRASS_DRY = new THREE.Color('#7ca34a');
const COL_GRASS_DARK = new THREE.Color('#3c6e2c');
const COL_DIRT = new THREE.Color('#785b3f');
const COL_ROCK = new THREE.Color('#6c727a');
const COL_ROCK_DARK = new THREE.Color('#4b5058');
const COL_SNOW = new THREE.Color('#eef3f8');

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0 || 1e-5));
  return t * t * (3 - 2 * t);
}

/**
 * Escribe colores por vértice en el terreno (arena, pasto en 3 tonos, tierra,
 * estrato de roca por pendiente, nieve en cumbres y charcos húmedos en depresiones).
 */
export function applyBiomeVertexColors(geo: THREE.BufferGeometry, puddleAmount = 0.35): void {
  if (!geo.attributes.position) return;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  geo.computeBoundingBox();

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const box = geo.boundingBox ?? new THREE.Box3();
  const minY = box.min.y;
  const span = Math.max(0.5, box.max.y - minY);

  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ny = Math.abs(nrm.getY(i));
    const hNorm = clamp01((y - minY) / span);
    const slope = 1 - ny;

    // Variación orgánica multi-escala en el pasto
    const p1 = (Math.sin(x * 0.28 + z * 0.22) * Math.cos(z * 0.34 - x * 0.17) + 1) * 0.5;
    const p2 = (Math.sin(x * 0.85 - z * 0.72) + 1) * 0.5;
    c.lerpColors(COL_GRASS_DARK, COL_GRASS, p1);
    c.lerp(COL_GRASS_DRY, p2 * 0.32 * smoothstep(0.25, 0.7, hNorm));

    // Arena en zonas bajas
    const sandAmt = 1 - smoothstep(0.05, 0.2, hNorm);
    if (sandAmt > 0.001) c.lerp(COL_SAND, sandAmt * (1 - slope * 0.45));

    // Charcos / suelo húmedo en hondonadas planas
    if (puddleAmount > 0.01) {
      const puddleNoise = (Math.sin(x * 0.42 + 1.4) * Math.cos(z * 0.38 - 0.8) + 1) * 0.5;
      const flatMask = 1 - smoothstep(0.03, 0.16, slope);
      const lowMask = 1 - smoothstep(0.12 + puddleAmount * 0.18, 0.28 + puddleAmount * 0.2, hNorm);
      const wet = clamp01(flatMask * lowMask * smoothstep(0.55 - puddleAmount * 0.35, 0.85, puddleNoise));
      if (wet > 0.01) c.lerp(COL_MUD_WET, wet * 0.72);
    }

    // Tierra y estratos de roca en laderas
    const dirtAmt = smoothstep(0.16, 0.42, slope) * 0.7 + smoothstep(0.62, 0.8, hNorm) * 0.32;
    if (dirtAmt > 0.001) c.lerp(COL_DIRT, clamp01(dirtAmt));

    const rockAmt = smoothstep(0.28, 0.54, slope);
    if (rockAmt > 0.001) {
      const strata = (Math.sin(y * 3.8 + x * 0.15) + 1) * 0.5;
      const rCol = strata > 0.5 ? COL_ROCK : COL_ROCK_DARK;
      c.lerp(rCol, rockAmt);
    }

    // Nieve en cumbres altas
    if (span >= 3.0) {
      const snowAmt = smoothstep(0.72, 0.9, hNorm) * (1 - smoothstep(0.38, 0.68, slope));
      if (snowAmt > 0.001) c.lerp(COL_SNOW, snowAmt);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.attributes.color.needsUpdate = true;
}

/**
 * Construye una capa ligera de charcos planos reflectantes colocados en las
 * zonas bajas del terreno para reflejar cielo, nubes y rayos de sol.
 */
export function buildTerrainPuddles(
  terrainGeo: THREE.BufferGeometry,
  puddleAmount = 0.35,
  sunColor = '#fff1d6',
): THREE.Group | null {
  if (puddleAmount <= 0.03) return null;
  terrainGeo.computeBoundingBox();
  const box = terrainGeo.boundingBox;
  if (!box) return null;
  const size = box.getSize(new THREE.Vector3());
  const minY = box.min.y;
  const span = Math.max(0.5, size.y);
  const waterLevel = minY + span * (0.14 + puddleAmount * 0.14);

  const puddleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#27485c').lerp(new THREE.Color(sunColor), 0.18),
    roughness: 0.04,
    metalness: 0.88,
    transparent: true,
    opacity: Math.min(0.86, 0.48 + puddleAmount * 0.35),
    envMapIntensity: 1.85,
    depthWrite: false,
  });

  const group = new THREE.Group();
  group.name = '__puddles__';
  group.userData.isPuddleOverlay = true;
  const count = Math.max(1, Math.min(7, Math.round(1 + puddleAmount * 6)));
  for (let i = 0; i < count; i++) {
    const ang = i * 2.39996;
    const rad = Math.min(size.x, size.z) * (0.08 + (i / count) * 0.28);
    const rx = (2.2 + (i % 3) * 1.4) * (0.7 + puddleAmount * 0.6);
    const rz = (1.6 + ((i + 1) % 3) * 1.1) * (0.7 + puddleAmount * 0.6);
    const pGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(pGeo, puddleMat);
    m.position.set(Math.cos(ang) * rad, waterLevel + 0.03, Math.sin(ang) * rad);
    m.scale.set(rx, 1, rz);
    m.receiveShadow = true;
    m.raycast = () => undefined;
    group.add(m);
  }
  return group;
}
