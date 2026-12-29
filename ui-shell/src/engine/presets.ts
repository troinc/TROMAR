import type { Keyframe, MaterialDef, ProjectDoc, RenderSettings, SceneNode, TerrainPresetId, TransformState, WorldSettings } from '../types';
import { uid } from './assets';
import { TIMELINE_DURATION } from './animation';
import { createDefaultMaterial } from './materials';
import {
  createCameraNode, createGroupNode, createLightNode, createPrimitiveNode, uniqueNodeName, v3, withGeometryParams,
} from './project';
import { localBounds, sampleTerrainHeight } from './geometry';
import { TERRAIN_PRESETS, buildWorldFromPreset, type TerrainPresetDef, type WorldPresetId } from './world';

/* ================= Presets de animación fáciles (1 clic) ================= */
export type AnimPresetId = 'bounce' | 'float' | 'spin' | 'sway' | 'pulse' | 'patrol' | 'wave';

export interface AnimPresetMeta {
  id: AnimPresetId;
  label: string;
  desc: string;
  samples: number;
}

export const ANIM_PRESETS: AnimPresetMeta[] = [
  { id: 'bounce', label: 'Rebotar', desc: 'Salto con compresión (squash & stretch).', samples: 17 },
  { id: 'float', label: 'Flotar / Respirar', desc: 'Subida y bajada suave estilo reposo.', samples: 13 },
  { id: 'spin', label: 'Girar 360°', desc: 'Rotación continua alrededor del eje Y.', samples: 9 },
  { id: 'sway', label: 'Balanceo', desc: 'Movimiento de péndulo suave (eje Z).', samples: 13 },
  { id: 'pulse', label: 'Pulso', desc: 'Latido rítmico de escala uniforme.', samples: 13 },
  { id: 'patrol', label: 'Patrulla', desc: 'Ida y vuelta horizontal en el eje X.', samples: 17 },
  { id: 'wave', label: 'Saludo', desc: 'Pivote y oscilación ideal para brazos.', samples: 17 },
];

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Genera keyframes reales para un nodo a partir de un preset procedural.
 * Mantiene compatibilidad total con la interpolación lineal del formato `.tromar` v1
 * muestreando curvas sinusoidales/parabólicas suaves (inspirado en escaner_v89).
 */
export function generatePresetKeyframes(
  node: SceneNode,
  preset: AnimPresetId,
  opts: { intensity?: number; cycles?: number; duration?: number } = {},
): Keyframe[] {
  const intensity = Math.max(0.1, Math.min(2.5, opts.intensity ?? 1));
  const cycles = Math.max(1, Math.round(opts.cycles ?? 1));
  const duration = opts.duration ?? TIMELINE_DURATION;
  const meta = ANIM_PRESETS.find((p) => p.id === preset) ?? ANIM_PRESETS[0];
  const basePos = { ...node.position };
  const baseRot = { ...node.rotation };
  const baseScale = { ...node.scale };
  const steps = Math.max(meta.samples, cycles * 8 + 1);
  const out: Keyframe[] = [];

  for (let i = 0; i < steps; i++) {
    const u = i / (steps - 1);
    const time = Math.round(u * duration * 100) / 100;
    const phase = u * Math.PI * 2 * cycles;
    const tr: TransformState = {
      position: { ...basePos },
      rotation: { ...baseRot },
      scale: { ...baseScale },
    };

    switch (preset) {
      case 'bounce': {
        const s = Math.abs(Math.sin(phase / 2));
        const lift = (1 - (1 - s) * (1 - s)) * 1.8 * intensity;
        const squash = s < 0.16 ? (1 - s / 0.16) * 0.22 * Math.min(1.4, intensity) : 0;
        const stretch = s > 0.72 ? ((s - 0.72) / 0.28) * 0.1 * Math.min(1.4, intensity) : 0;
        tr.position.y = r3(basePos.y + lift);
        tr.scale.y = r3(Math.max(0.2, baseScale.y * (1 - squash + stretch)));
        tr.scale.x = r3(baseScale.x * (1 + squash * 0.55 - stretch * 0.35));
        tr.scale.z = r3(baseScale.z * (1 + squash * 0.55 - stretch * 0.35));
        break;
      }
      case 'float': {
        tr.position.y = r3(basePos.y + Math.sin(phase) * 0.45 * intensity);
        tr.rotation.z = r3(baseRot.z + Math.sin(phase) * 4 * intensity);
        break;
      }
      case 'spin': {
        tr.rotation.y = r3(baseRot.y + u * 360 * cycles * Math.max(0.25, intensity));
        break;
      }
      case 'sway': {
        tr.rotation.z = r3(baseRot.z + Math.sin(phase) * 22 * intensity);
        tr.rotation.x = r3(baseRot.x + Math.sin(phase * 2) * 4 * intensity);
        break;
      }
      case 'pulse': {
        const f = 1 + Math.sin(phase) * 0.25 * Math.min(1.8, intensity);
        tr.scale.x = r3(Math.max(0.1, baseScale.x * f));
        tr.scale.y = r3(Math.max(0.1, baseScale.y * f));
        tr.scale.z = r3(Math.max(0.1, baseScale.z * f));
        break;
      }
      case 'patrol': {
        tr.position.x = r3(basePos.x + Math.sin(phase) * 2.2 * intensity);
        tr.rotation.y = r3(baseRot.y + Math.sin(phase) * 14 * intensity);
        break;
      }
      case 'wave': {
        tr.rotation.z = r3(baseRot.z + 25 * intensity + Math.sin(phase) * 28 * intensity);
        tr.rotation.x = r3(baseRot.x + Math.cos(phase) * 8 * intensity);
        break;
      }
    }

    out.push({ id: uid('kf'), nodeId: node.id, time, transform: tr });
  }
  return out;
}

/* ================= Mundos / escenarios por defecto ================= */
/** Etiqueta que marca los nodos creados por un preset de mundo (para reemplazarlos sin tocar lo del usuario). */
export const WORLD_NODE_TAG = 'world-preset';

export interface WorldBuildResult {
  nodes: SceneNode[];
  materials: MaterialDef[];
  world: WorldSettings;
  render: Partial<RenderSettings>;
  terrainId: TerrainPresetId | null;
  /** Id del nodo de malla del terreno (para seleccionarlo al aplicar). */
  terrainNodeId: string;
  message: string;
}

export interface TerrainBuildResult {
  nodes: SceneNode[];
  materials: MaterialDef[];
  terrainId: TerrainPresetId;
  terrainNodeId: string;
  message: string;
}

/** Generador pseudoaleatorio determinista (mulberry32) para esparcir decoración siempre igual. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const w3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Construye los nodos 3D de un terreno con su decoración (árboles, rocas y, si aplica, agua).
 * Función pura: no modifica `existing`, solo reutiliza materiales por nombre.
 */
function buildTerrainNodes(terrainDef: TerrainPresetDef, groupLabel: string, existing: { nodes: SceneNode[]; materials: MaterialDef[] }): TerrainBuildResult {
  const nodes: SceneNode[] = [];
  const newMaterials: MaterialDef[] = [];

  const ensureMat = (name: string, patch: Partial<MaterialDef>): string => {
    const found = existing.materials.find((m) => m.name === name) ?? newMaterials.find((m) => m.name === name);
    if (found) return found.id;
    const m = makeMat(name, patch);
    newMaterials.push(m);
    return m.id;
  };

  let terrainNodeId = '';
  {
    const group = createGroupNode(nodes);
    group.name = uniqueNodeName(nodes, `Mundo: ${groupLabel}`);
    group.tag = WORLD_NODE_TAG;
    group.layer = 'Mundo';
    group.position = v3(0, 0, 0);
    nodes.push(group);

    const groundMat = ensureMat(`Terreno_${terrainDef.label}`, { color: terrainDef.color, roughness: terrainDef.roughness, metalness: 0.02 });
    const terrain = createPrimitiveNode(nodes, 'terrain', groundMat);
    terrain.name = uniqueNodeName(nodes, `Terreno ${terrainDef.label}`);
    terrain.params = { ...terrainDef.params };
    terrain.parentId = group.id;
    terrain.position = v3(0, 0, 0);
    terrain.tag = WORLD_NODE_TAG;
    terrain.layer = 'Mundo';
    terrain.biomeEnabled = terrainDef.id === 'meadow' || terrainDef.id === 'hills' || terrainDef.id === 'mountains';
    nodes.push(terrain);
    terrainNodeId = terrain.id;

    // Pasto realista instanciado (1 solo draw call con viento y LOD) en praderas y colinas
    if (terrainDef.id === 'meadow' || terrainDef.id === 'hills') {
      const grassMat = ensureMat('Pasto_Realista', { color: '#6cb545', roughness: 0.9, metalness: 0 });
      const grass = createPrimitiveNode(nodes, 'grass', grassMat);
      grass.name = uniqueNodeName(nodes, 'Pasto realista');
      grass.params = {
        radius: Math.round(terrainDef.params.size * 0.42),
        count: terrainDef.id === 'meadow' ? 1800 : 1200,
        bladeHeight: 0.48,
        seed: terrainDef.params.seed + 17,
      };
      grass.parentId = group.id;
      grass.position = v3(0, 0, 0);
      grass.tag = WORLD_NODE_TAG;
      grass.layer = 'Mundo';
      nodes.push(grass);
    }

    const P = terrainDef.params;
    const rnd = seededRandom(P.seed * 7919 + terrainDef.id.length * 131 + 17);
    const half = P.size / 2;
    const minR = half * 0.16;
    const maxR = half * 0.82;
    const scatter = (): { x: number; z: number; y: number } => {
      const ang = rnd() * Math.PI * 2;
      const rr = minR + (maxR - minR) * Math.sqrt(rnd());
      const x = Math.cos(ang) * rr;
      const z = Math.sin(ang) * rr;
      return { x: w3(x), z: w3(z), y: sampleTerrainHeight(x, z, P) };
    };

    /* Rocas: icoesferas achatadas y giradas (árboles procedurales eliminados) */
    const rockCount = Math.min(terrainDef.rocks, 12);
    if (rockCount > 0) {
      const rockMat = ensureMat('Roca', { color: terrainDef.rockColor ?? '#8d9199', roughness: 0.95, metalness: 0.02 });
      let placed = 0;
      let guard = 0;
      while (placed < rockCount && guard++ < rockCount * 8) {
        const p = scatter();
        if (terrainDef.water && p.y < 0.2) continue;
        const r = 0.2 + rnd() * 0.38;
        const rock = createPrimitiveNode(nodes, 'icosphere', rockMat);
        rock.name = uniqueNodeName(nodes, 'Roca');
        rock.params = { radius: w3(r), detail: 0 };
        rock.parentId = group.id;
        rock.position = v3(p.x, w3(p.y + r * 0.22), p.z);
        rock.rotation = v3(Math.round(rnd() * 50 - 25), Math.round(rnd() * 360), Math.round(rnd() * 50 - 25));
        rock.scale = v3(1 + rnd() * 0.5, 0.55 + rnd() * 0.35, 0.8 + rnd() * 0.4);
        rock.tag = WORLD_NODE_TAG;
        rock.layer = 'Mundo';
        nodes.push(rock);
        placed += 1;
      }
    }

    /* Lámina de agua para islas */
    if (terrainDef.water) {
      const waterMat = ensureMat('Agua_Mundo', {
        color: terrainDef.waterColor ?? '#2a8fbf', roughness: 0.08, metalness: 0.25, opacity: 0.82,
      });
      const water = createPrimitiveNode(nodes, 'plane', waterMat);
      water.name = uniqueNodeName(nodes, 'Agua del mundo');
      water.params = { width: Math.max(180, Math.round(P.size * 3)), height: Math.max(180, Math.round(P.size * 3)), widthSegments: 1, heightSegments: 1 };
      water.parentId = group.id;
      water.position = v3(0, 0.2, 0);
      water.tag = WORLD_NODE_TAG;
      water.layer = 'Mundo';
      nodes.push(water);
    }
  }

  return {
    nodes,
    materials: newMaterials,
    terrainId: terrainDef.id,
    terrainNodeId,
    message: `Terreno «${terrainDef.label}» creado con ${nodes.length - 2} pieza(s) de decoración`,
  };
}

/** Construye solo el terreno (con su decoración) de un preset, sin tocar cielo ni atmósfera. */
export function buildTerrainPreset(id: TerrainPresetId, existing: { nodes: SceneNode[]; materials: MaterialDef[] }): TerrainBuildResult {
  const terrainDef = TERRAIN_PRESETS.find((t) => t.id === id) ?? TERRAIN_PRESETS[0];
  return buildTerrainNodes(terrainDef, terrainDef.label, existing);
}

/**
 * Construye el escenario completo de un preset de mundo: cielo/atmósfera (WorldSettings),
 * parche de render (niebla, hemisférica, exposición) y nodos 3D (terreno + árboles + rocas + agua).
 * Es una función pura: no modifica `existing`, solo reutiliza materiales por nombre.
 */
export function buildWorldPreset(id: WorldPresetId, existing: { nodes: SceneNode[]; materials: MaterialDef[] }): WorldBuildResult {
  const { world, def } = buildWorldFromPreset(id);
  const terrainDef = def.terrain ? TERRAIN_PRESETS.find((t) => t.id === def.terrain) ?? null : null;
  const terrainRes = terrainDef ? buildTerrainNodes(terrainDef, def.label, existing) : null;

  const render: Partial<RenderSettings> = {
    exposure: def.exposure,
    hemiSkyColor: def.hemi.sky,
    hemiGroundColor: def.hemi.ground,
    hemiIntensity: def.hemi.intensity,
    fogEnabled: !!def.fog,
    ...(def.fog ? { fogColor: def.fog.color, fogNear: def.fog.near, fogFar: def.fog.far } : {}),
  };

  return {
    nodes: terrainRes?.nodes ?? [],
    materials: terrainRes?.materials ?? [],
    world,
    render,
    terrainId: terrainRes?.terrainId ?? null,
    terrainNodeId: terrainRes?.terrainNodeId ?? '',
    message: `Mundo «${def.label}» aplicado: ${terrainDef ? `${terrainDef.label.toLowerCase()} con decoración` : 'sin terreno'}, cielo y atmósfera listos.`,
  };
}

/* ================= Escenas de prueba diagnósticas ================= */
export type TestSceneId = 'render' | 'animation' | 'physics';

export interface TestSceneResult {
  doc: ProjectDoc;
  selectId: string;
  workspace: 'Escena' | 'Animación' | 'Físicas';
  viewMode: 'Sólido' | 'Renderizado';
  message: string;
}

function makeMat(name: string, patch: Partial<MaterialDef>): MaterialDef {
  return { ...createDefaultMaterial(uid('mat'), name), ...patch };
}

function placeOnGround(node: SceneNode) {
  const b = localBounds(node);
  if (b) node.position = { x: node.position.x, y: r3(-b.min.y * node.scale.y), z: node.position.z };
}

function addStudioLights(nodes: SceneNode[], boost = 1): { dir: SceneNode; fill: SceneNode; cam: SceneNode } {
  const dir = createLightNode(nodes, 'directional');
  dir.name = 'Sol principal (sombras)';
  dir.position = v3(6, 12, 7);
  dir.rotation = v3(-56, 32, 0);
  dir.intensity = 2.0 * boost;
  dir.color = '#fff6ea';
  dir.castShadow = true;
  nodes.push(dir);

  // Rebote cálido sutil desde la plataforma hacia las caras inferiores
  const bounce = createLightNode(nodes, 'point');
  bounce.name = 'Rebote del suelo';
  bounce.position = v3(-2.5, 0.9, 2.5);
  bounce.intensity = 6 * boost;
  bounce.distance = 14;
  bounce.color = '#f0d8be';
  bounce.castShadow = false;
  nodes.push(bounce);

  // Recorte frío suave del cielo para separar siluetas sin quemar el blanco
  const rim = createLightNode(nodes, 'point');
  rim.name = 'Luz de recorte cielo';
  rim.position = v3(-5.5, 6.2, -5.5);
  rim.intensity = 10 * boost;
  rim.distance = 24;
  rim.color = '#bddcff';
  rim.castShadow = false;
  nodes.push(rim);

  const cam = createCameraNode(nodes);
  cam.name = 'Cámara principal';
  cam.position = v3(0, 2.6, 8.2);
  cam.rotation = v3(-14, 0, 0);
  cam.fov = 45;
  nodes.push(cam);

  return { dir, fill: bounce, cam };
}

export function buildTestScene(id: TestSceneId): TestSceneResult {
  const nodes: SceneNode[] = [];
  const materials: MaterialDef[] = [];
  const keyframes: Keyframe[] = [];

  if (id === 'render') {
    const floorMat = makeMat('Plataforma_Gris', { color: '#2b3342', roughness: 0.88, metalness: 0.04, proceduralTex: 'none', surfaceType: 'stone' });
    const chromeMat = makeMat('Cromo_Espejo', { color: '#f1f5f9', roughness: 0.07, metalness: 1.0, proceduralTex: 'metal', surfaceType: 'metal' });
    const goldMat = makeMat('Oro_Satinado', { color: '#f5b942', roughness: 0.2, metalness: 0.96, proceduralTex: 'metal', surfaceType: 'metal' });
    const plasticMat = makeMat('Rojo_Goma', { color: '#e11d48', roughness: 0.45, metalness: 0.0, proceduralTex: 'rubber', surfaceType: 'rubber' });
    const glassMat = makeMat('Cristal_Azul', { color: '#60a5fa', roughness: 0.06, metalness: 0.0, opacity: 0.48, proceduralTex: 'none', surfaceType: 'ceramic' });
    const neonMat = makeMat('Neon_Violeta', { color: '#a78bfa', roughness: 0.28, metalness: 0.08, emissive: '#7c3aed', emissiveIntensity: 3.0, proceduralTex: 'none', surfaceType: 'ceramic' });
    const ceramicMat = makeMat('Ceramica_Mate', { color: '#e2e8f0', roughness: 0.52, metalness: 0.0, proceduralTex: 'ceramic', surfaceType: 'ceramic' });
    materials.push(floorMat, chromeMat, goldMat, plasticMat, glassMat, neonMat, ceramicMat);

    const floor = withGeometryParams(createPrimitiveNode(nodes, 'plane', floorMat.id), { width: 24, height: 24, widthSegments: 1, heightSegments: 1 });
    floor.name = 'Plataforma gris de render';
    floor.position = v3(0, 0, 0);
    floor.physicsEnabled = true;
    floor.physicsType = 'Estática';
    floor.collisionShape = 'Caja';
    floor.friction = 0.85;
    floor.restitution = 0.2;
    nodes.push(floor);

    const spheres: [string, string, number][] = [
      ['Esfera cromo', chromeMat.id, -3.2],
      ['Esfera oro', goldMat.id, -1.6],
      ['Esfera plástico', plasticMat.id, 0],
      ['Esfera cristal', glassMat.id, 1.6],
      ['Esfera neón', neonMat.id, 3.2],
    ];
    let firstId = '';
    for (const [name, matId, x] of spheres) {
      const s = withGeometryParams(createPrimitiveNode(nodes, 'sphere', matId), { radius: 0.62, widthSegments: 40, heightSegments: 24 });
      s.name = name;
      s.position = v3(x, 0, 0);
      placeOnGround(s);
      s.physicsEnabled = true;
      s.physicsType = 'Dinámica';
      s.collisionShape = 'Esfera';
      s.mass = 1.4;
      s.friction = 0.45;
      s.restitution = 0.55;
      nodes.push(s);
      if (!firstId) firstId = s.id;
    }

    const torus = withGeometryParams(createPrimitiveNode(nodes, 'torus', goldMat.id), { radius: 0.85, tube: 0.24, radialSegments: 24, tubularSegments: 64 });
    torus.name = 'Toro metálico';
    torus.position = v3(-2.1, 1.5, -2.4);
    torus.rotation = v3(65, 22, 0);
    torus.physicsEnabled = true;
    torus.physicsType = 'Cinemática';
    torus.collisionShape = 'Malla (trimesh)';
    torus.restitution = 0.35;
    nodes.push(torus);
    keyframes.push(...generatePresetKeyframes(torus, 'spin', { cycles: 1, intensity: 1 }));

    const cube = withGeometryParams(createPrimitiveNode(nodes, 'box', ceramicMat.id), { width: 1.4, height: 1.4, depth: 1.4 });
    cube.name = 'Cubo cerámica';
    cube.position = v3(2.2, 0, -2.3);
    cube.rotation = v3(0, 28, 0);
    placeOnGround(cube);
    cube.physicsEnabled = true;
    cube.physicsType = 'Dinámica';
    cube.collisionShape = 'Caja';
    cube.mass = 2.0;
    cube.friction = 0.6;
    cube.restitution = 0.25;
    nodes.push(cube);

    addStudioLights(nodes, 1.0);

    return {
      doc: {
        version: 1, projectName: 'Prueba_Render_PBR', nodes, materials, resources: [], keyframes,
        render: {
          background: '#0b0e16', useCustomBg: false, exposure: 0.96, toneMapping: 'ACESFilmic',
          shadows: true, iblEnabled: true, hemiIntensity: 0.52, hemiSkyColor: '#dbe8ff', hemiGroundColor: '#9e8e7b',
          fogEnabled: false, fogColor: '#0b0e16', fogNear: 20, fogFar: 90, autoQuality: true,
          qualityPreset: 'medium', bloomEnabled: false, ssaoEnabled: false, vignetteEnabled: false,
        },
      },
      selectId: firstId,
      workspace: 'Escena',
      viewMode: 'Renderizado',
      message: 'Plataforma blanca PBR cargada con físicas y colisiones activas en todos los objetos.',
    };
  }

  if (id === 'animation') {
    const floorMat = makeMat('Plataforma_Anim_Gris', { color: '#2d3546', roughness: 0.88, metalness: 0.04, proceduralTex: 'none', surfaceType: 'stone' });
    const bodyMat = makeMat('Cuerpo_Robot', { color: '#6366f1', roughness: 0.34, metalness: 0.45, proceduralTex: 'metal' });
    const headMat = makeMat('Cabeza_Robot', { color: '#f8fafc', roughness: 0.26, metalness: 0.15, proceduralTex: 'ceramic' });
    const limbMat = makeMat('Extremidad', { color: '#38bdf8', roughness: 0.32, metalness: 0.35, proceduralTex: 'metal' });
    const ballMat = makeMat('Pelota_Naranja', { color: '#fb923c', roughness: 0.35, metalness: 0.05, proceduralTex: 'rubber' });
    const ringMat = makeMat('Aro_Neon', { color: '#a78bfa', roughness: 0.25, metalness: 0.3, emissive: '#7c3aed', emissiveIntensity: 1.6, proceduralTex: 'none' });
    materials.push(floorMat, bodyMat, headMat, limbMat, ballMat, ringMat);

    const floor = createPrimitiveNode(nodes, 'plane', floorMat.id);
    floor.name = 'Escenario gris';
    floor.params = { width: 22, height: 22, widthSegments: 1, heightSegments: 1 };
    floor.physicsEnabled = true;
    floor.physicsType = 'Estática';
    floor.collisionShape = 'Caja';
    floor.friction = 0.85;
    floor.restitution = 0.2;
    nodes.push(floor);

    /* Muñeco articulado jerárquico (prueba de padres/hijos + presets + colisiones) */
    const hero = createGroupNode(nodes);
    hero.name = 'Personaje_Prueba';
    hero.position = v3(-1.2, 0, 0);
    nodes.push(hero);

    const mkPhys = (n: SceneNode, shape: string, mass = 1.0, rest = 0.35) => {
      n.physicsEnabled = true;
      n.physicsType = 'Cinemática';
      n.collisionShape = shape;
      n.mass = mass;
      n.friction = 0.5;
      n.restitution = rest;
      return n;
    };

    const torso = mkPhys(createPrimitiveNode(nodes, 'box', bodyMat.id), 'Caja', 2.0, 0.25);
    torso.name = 'Torso';
    torso.parentId = hero.id;
    torso.params = { width: 0.85, height: 1.05, depth: 0.45 };
    torso.position = v3(0, 1.4, 0);
    nodes.push(torso);

    const head = mkPhys(createPrimitiveNode(nodes, 'sphere', headMat.id), 'Esfera', 0.8, 0.3);
    head.name = 'Cabeza';
    head.parentId = torso.id;
    head.params = { radius: 0.36, widthSegments: 28, heightSegments: 18 };
    head.position = v3(0, 0.92, 0);
    nodes.push(head);

    const armR = mkPhys(createPrimitiveNode(nodes, 'capsule', limbMat.id), 'Cápsula', 0.6, 0.3);
    armR.name = 'Brazo derecho';
    armR.parentId = torso.id;
    armR.params = { radius: 0.14, length: 0.62, radialSegments: 16, capSegments: 6 };
    armR.position = v3(0.62, 0.18, 0);
    nodes.push(armR);

    const armL = mkPhys(createPrimitiveNode(nodes, 'capsule', limbMat.id), 'Cápsula', 0.6, 0.3);
    armL.name = 'Brazo izquierdo';
    armL.parentId = torso.id;
    armL.params = { radius: 0.14, length: 0.62, radialSegments: 16, capSegments: 6 };
    armL.position = v3(-0.62, 0.18, 0);
    nodes.push(armL);

    const legR = mkPhys(createPrimitiveNode(nodes, 'capsule', limbMat.id), 'Cápsula', 0.8, 0.3);
    legR.name = 'Pierna derecha';
    legR.parentId = hero.id;
    legR.params = { radius: 0.16, length: 0.62, radialSegments: 16, capSegments: 6 };
    legR.position = v3(0.24, 0.48, 0);
    nodes.push(legR);

    const legL = mkPhys(createPrimitiveNode(nodes, 'capsule', limbMat.id), 'Cápsula', 0.8, 0.3);
    legL.name = 'Pierna izquierda';
    legL.parentId = hero.id;
    legL.params = { radius: 0.16, length: 0.62, radialSegments: 16, capSegments: 6 };
    legL.position = v3(-0.24, 0.48, 0);
    nodes.push(legL);

    const ball = mkPhys(createPrimitiveNode(nodes, 'sphere', ballMat.id), 'Esfera', 1.0, 0.85);
    ball.name = 'Pelota_Rebote';
    ball.params = { radius: 0.48, widthSegments: 28, heightSegments: 18 };
    ball.position = v3(1.8, 0.48, 0.2);
    nodes.push(ball);

    const ring = mkPhys(createPrimitiveNode(nodes, 'torus', ringMat.id), 'Malla (trimesh)', 1.2, 0.4);
    ring.name = 'Aro_Flotante';
    ring.params = { radius: 0.72, tube: 0.14, radialSegments: 16, tubularSegments: 48 };
    ring.position = v3(1.8, 2.2, -1.5);
    ring.rotation = v3(30, 0, 0);
    nodes.push(ring);

    keyframes.push(
      ...generatePresetKeyframes(torso, 'float', { intensity: 0.35, cycles: 3 }),
      ...generatePresetKeyframes(armR, 'wave', { intensity: 1.0, cycles: 4 }),
      ...generatePresetKeyframes(armL, 'sway', { intensity: 0.6, cycles: 3 }),
      ...generatePresetKeyframes(head, 'sway', { intensity: 0.35, cycles: 2 }),
      ...generatePresetKeyframes(ball, 'bounce', { intensity: 1.0, cycles: 4 }),
      ...generatePresetKeyframes(ring, 'spin', { intensity: 1.0, cycles: 2 }),
    );

    addStudioLights(nodes, 1.0);

    return {
      doc: {
        version: 1, projectName: 'Prueba_Animacion', nodes, materials, resources: [], keyframes,
        render: {
          background: '#0b0e16', useCustomBg: false, exposure: 0.96, toneMapping: 'ACESFilmic',
          shadows: true, iblEnabled: true, hemiIntensity: 0.52, hemiSkyColor: '#dbe8ff', hemiGroundColor: '#9e8e7b',
          fogEnabled: false, fogColor: '#0b0e16', fogNear: 20, fogFar: 90, autoQuality: true,
          qualityPreset: 'medium', bloomEnabled: false, ssaoEnabled: false, vignetteEnabled: false,
        },
      },
      selectId: armR.id,
      workspace: 'Animación',
      viewMode: 'Renderizado',
      message: 'Escena de animación cargada con plataforma blanca, físicas y colisiones activas.',
    };
  }

  /* physics: entorno oscuro y plataforma gris mate equilibrada */
  const floorMat = makeMat('Plataforma_Fisicas', { color: '#323b4c', roughness: 0.88, metalness: 0.04, proceduralTex: 'none', surfaceType: 'stone' });
  const boxMat = makeMat('Caja_Carton', { color: '#caa070', roughness: 0.9, metalness: 0.0, proceduralTex: 'cardboard', surfaceType: 'cardboard' });
  const ballRedMat = makeMat('Bola_Rebote_Goma', { color: '#dc2626', roughness: 0.62, metalness: 0.0, proceduralTex: 'rubber', surfaceType: 'rubber' });
  const ballBlueMat = makeMat('Bola_Acero_Pesada', { color: '#94a3b8', roughness: 0.16, metalness: 0.96, proceduralTex: 'metal', surfaceType: 'metal' });
  const capsuleMat = makeMat('Capsula_Ceramica', { color: '#10b981', roughness: 0.3, metalness: 0.08, proceduralTex: 'ceramic', surfaceType: 'ceramic' });
  materials.push(floorMat, boxMat, ballRedMat, ballBlueMat, capsuleMat);

  const physFloor = createPrimitiveNode(nodes, 'plane', floorMat.id);
  physFloor.name = 'Plataforma de físicas';
  physFloor.params = { width: 26, height: 26, widthSegments: 1, heightSegments: 1 };
  physFloor.position = v3(0, 0, 0);
  physFloor.physicsEnabled = true;
  physFloor.physicsType = 'Estática';
  physFloor.collisionShape = 'Caja';
  physFloor.friction = 0.82;
  physFloor.restitution = 0.25;
  nodes.push(physFloor);

  let firstId = '';
  for (let i = 0; i < 3; i++) {
    const b = createPrimitiveNode(nodes, 'box', boxMat.id);
    b.name = `Caja_Carton_${i + 1}`;
    b.params = { width: 1.0, height: 1.0, depth: 1.0 };
    b.position = v3(-0.8 + i * 0.04, 0.52 + i * 1.06, 0);
    b.physicsEnabled = true;
    b.physicsType = 'Dinámica';
    b.collisionShape = 'Caja';
    b.mass = 0.75;
    b.friction = 0.72;
    b.restitution = 0.14;
    nodes.push(b);
    if (!firstId) firstId = b.id;
  }

  const bouncy = createPrimitiveNode(nodes, 'sphere', ballRedMat.id);
  bouncy.name = 'Esfera_Rebotona';
  bouncy.params = { radius: 0.5, widthSegments: 32, heightSegments: 16 };
  bouncy.position = v3(1.5, 4.5, 0.1);
  bouncy.physicsEnabled = true;
  bouncy.physicsType = 'Dinámica';
  bouncy.collisionShape = 'Esfera';
  bouncy.mass = 1.0;
  bouncy.restitution = 0.88;
  bouncy.friction = 0.35;
  nodes.push(bouncy);

  const heavy = createPrimitiveNode(nodes, 'sphere', ballBlueMat.id);
  heavy.name = 'Esfera_Pesada';
  heavy.params = { radius: 0.55, widthSegments: 32, heightSegments: 16 };
  heavy.position = v3(-0.82, 5.8, 0.12);
  heavy.physicsEnabled = true;
  heavy.physicsType = 'Dinámica';
  heavy.collisionShape = 'Esfera';
  heavy.mass = 6.0;
  heavy.restitution = 0.32;
  heavy.friction = 0.5;
  nodes.push(heavy);

  const cap = createPrimitiveNode(nodes, 'capsule', capsuleMat.id);
  cap.name = 'Capsula_Prueba';
  cap.params = { radius: 0.35, length: 0.9, radialSegments: 24, capSegments: 8 };
  cap.position = v3(0.4, 3.4, -1.0);
  cap.rotation = v3(18, 0, 22);
  cap.physicsEnabled = true;
  cap.physicsType = 'Dinámica';
  cap.collisionShape = 'Cápsula';
  cap.mass = 1.8;
  cap.restitution = 0.45;
  nodes.push(cap);

  addStudioLights(nodes, 1.05);

  return {
    doc: {
      version: 1, projectName: 'Prueba_Fisicas_Rapier', nodes, materials, resources: [], keyframes,
      render: {
        background: '#0b0e16', useCustomBg: false, exposure: 0.96, toneMapping: 'ACESFilmic',
        shadows: true, iblEnabled: true, hemiIntensity: 0.52, hemiSkyColor: '#dbe8ff', hemiGroundColor: '#a89680',
        fogEnabled: false, fogColor: '#0b0e16', fogNear: 20, fogFar: 90, autoQuality: true,
        qualityPreset: 'medium', bloomEnabled: false, ssaoEnabled: false, vignetteEnabled: false,
      },
    },
    selectId: firstId,
    workspace: 'Físicas',
    viewMode: 'Renderizado',
    message: 'Escena de físicas cargada con iluminación potente, suelo blanco y texturas realistas.',
  };
}
