import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const outDir = resolve(root, '..', 'juegos-exportados');
const cacheFile = resolve(root, 'node_modules/.cache/build-demo-game.bundle.mjs');
mkdirSync(outDir, { recursive: true });
mkdirSync(resolve(root, 'node_modules/.cache'), { recursive: true });

// Empaqueta un generador que usa DIRECTAMENTE los módulos reales del motor TROMAR
const entrySource = `
import {
  createLightNode, createPrimitiveNode, parseProject, serializeProject, uniqueNodeName, v3, withGeometryParams,
} from '../../src/engine/project.ts';
import { createDefaultMaterial } from '../../src/engine/materials.ts';
import { generatePresetKeyframes } from '../../src/engine/presets.ts';
import { buildStandaloneGameHtml } from '../../src/engine/standaloneExporter.ts';
import { validateProject, zipExportFiles } from '../../src/engine/exporters.ts';
import { uid, textToBytes } from '../../src/engine/assets.ts';
import { buildWorldFromPreset } from '../../src/engine/world.ts';

function makeMat(name, patch) {
  return { ...createDefaultMaterial(uid('mat'), name), ...patch };
}

function buildLevel1(materials) {
  const nodes = [];
  const keyframes = [];

  const patioMat = makeMat('Patio_Concreto', { color: '#475569', roughness: 0.88, metalness: 0.04, proceduralTex: 'concrete', surfaceType: 'stone' });
  const wallMat = makeMat('Muro_Piedra', { color: '#64748b', roughness: 0.9, metalness: 0.02, proceduralTex: 'stone', surfaceType: 'stone' });
  const cartonMat = makeMat('Caja_Carton', { color: '#caa070', roughness: 0.92, metalness: 0.0, proceduralTex: 'cardboard', surfaceType: 'cardboard' });
  const metalMat = makeMat('Acero_Diana', { color: '#cbd5e1', roughness: 0.16, metalness: 0.96, proceduralTex: 'metal', surfaceType: 'metal' });
  const goldMat = makeMat('Nucleo_Dorado', { color: '#fbbf24', roughness: 0.2, metalness: 0.92, emissive: '#d97706', emissiveIntensity: 0.85, proceduralTex: 'metal', surfaceType: 'metal' });
  const rubberMat = makeMat('Bola_Goma_Roja', { color: '#ef4444', roughness: 0.55, metalness: 0.0, proceduralTex: 'rubber', surfaceType: 'rubber' });
  const rubberBlueMat = makeMat('Bola_Goma_Azul', { color: '#3b82f6', roughness: 0.52, metalness: 0.0, proceduralTex: 'rubber', surfaceType: 'rubber' });
  const woodMat = makeMat('Escalon_Madera', { color: '#b47a44', roughness: 0.78, metalness: 0.0, proceduralTex: 'wood', surfaceType: 'wood' });
  const beaconMat = makeMat('Baliza_Violeta', { color: '#a78bfa', roughness: 0.25, metalness: 0.3, emissive: '#7c3aed', emissiveIntensity: 1.9, proceduralTex: 'none', surfaceType: 'ceramic' });
  const droneMat = makeMat('Dron_Metal', { color: '#e2e8f0', roughness: 0.22, metalness: 0.9, emissive: '#0284c7', emissiveIntensity: 0.65, proceduralTex: 'metal', surfaceType: 'metal' });
  const grassMat = makeMat('Borde_Pasto', { color: '#5da83a', roughness: 0.9, metalness: 0.0 });
  const spawnMat = makeMat('Pad_Spawn', { color: '#38bdf8', roughness: 0.3, metalness: 0.5, emissive: '#0ea5e9', emissiveIntensity: 0.8 });
  materials.push(patioMat, wallMat, cartonMat, metalMat, goldMat, rubberMat, rubberBlueMat, woodMat, beaconMat, droneMat, grassMat, spawnMat);

  // Plataforma principal del patio
  const floor = withGeometryParams(createPrimitiveNode(nodes, 'box', patioMat.id), { width: 28, height: 0.4, depth: 28 });
  floor.name = 'Patio Principal';
  floor.position = v3(0, -0.2, 0);
  floor.physicsEnabled = true; floor.physicsType = 'Estática'; floor.collisionShape = 'Caja'; floor.friction = 0.85;
  nodes.push(floor);

  // Muros perimetrales
  const wallSpecs = [
    ['Muro Norte', 28, 2.2, 0.7, 0, 1.1, -13.65],
    ['Muro Sur', 28, 2.2, 0.7, 0, 1.1, 13.65],
    ['Muro Oeste', 0.7, 2.2, 28, -13.65, 1.1, 0],
    ['Muro Este', 0.7, 2.2, 28, 13.65, 1.1, 0],
  ];
  for (const [name, w, h, d, x, y, z] of wallSpecs) {
    const m = withGeometryParams(createPrimitiveNode(nodes, 'box', wallMat.id), { width: w, height: h, depth: d });
    m.name = name; m.position = v3(x, y, z);
    m.physicsEnabled = true; m.physicsType = 'Estática'; m.collisionShape = 'Caja';
    nodes.push(m);
  }

  // Balizas luminosas en las 4 esquinas
  for (const [i, [x, z]] of [[-12.8, -12.8], [12.8, -12.8], [-12.8, 12.8], [12.8, 12.8]].entries()) {
    const b = withGeometryParams(createPrimitiveNode(nodes, 'sphere', beaconMat.id), { radius: 0.42, widthSegments: 20, heightSegments: 14 });
    b.name = 'Baliza_' + (i + 1); b.position = v3(x, 2.6, z);
    b.physicsEnabled = false;
    nodes.push(b);
  }

  // Punto de Spawn orientado hacia el patio
  const spawn = withGeometryParams(createPrimitiveNode(nodes, 'spawn', spawnMat.id), { radius: 0.9 });
  spawn.name = 'Spawn_Jugador'; spawn.position = v3(0, 0.06, 9.5); spawn.tag = 'Spawn';
  nodes.push(spawn);

  // Escalones de madera hacia el balcón elevado
  const stepSpecs = [
    ['Escalon_1', 4.4, 0.55, 2.2, 8.2, 0.275, 2.2],
    ['Escalon_2', 4.4, 1.1, 2.2, 8.2, 0.55, 0.1],
    ['Escalon_3', 4.4, 1.65, 2.2, 8.2, 0.825, -2.0],
    ['Balcon_Mirador', 7.2, 2.2, 6.2, 8.2, 1.1, -6.2],
  ];
  for (const [name, w, h, d, x, y, z] of stepSpecs) {
    const st = withGeometryParams(createPrimitiveNode(nodes, 'box', woodMat.id), { width: w, height: h, depth: d });
    st.name = name; st.position = v3(x, y, z);
    st.physicsEnabled = true; st.physicsType = 'Estática'; st.collisionShape = 'Caja'; st.friction = 0.85;
    nodes.push(st);
  }

  // Pirámide de cajas de cartón corrugado (abollables, sin chispas, lanzables)
  const boxCoords = [
    [-4.8, 0.52, -1.2], [-3.65, 0.52, -1.2], [-2.5, 0.52, -1.2],
    [-4.22, 1.56, -1.2], [-3.08, 1.56, -1.2],
    [-3.65, 2.6, -1.2],
  ];
  for (const [i, [x, y, z]] of boxCoords.entries()) {
    const bx = withGeometryParams(createPrimitiveNode(nodes, 'box', cartonMat.id), { width: 1.04, height: 1.04, depth: 1.04 });
    bx.name = 'Caja_Carton_' + (i + 1); bx.position = v3(x, y, z);
    bx.physicsEnabled = true; bx.physicsType = 'Dinámica'; bx.collisionShape = 'Caja';
    bx.mass = 0.72; bx.friction = 0.72; bx.restitution = 0.14;
    nodes.push(bx);
  }

  // Dianas de acero (golpear da CHISPAS metálicas brillantes + sonido metálico + puntos)
  const metalSpecs = [
    ['Gong_Metal_Central', 'torus', 0, 1.8, -6.5, 25],
    ['Diana_Metal_1', 'sphere', 2.6, 0.75, -2.6, 10],
    ['Diana_Metal_2', 'sphere', -8.0, 0.75, -4.5, 10],
    ['Barril_Acero', 'cylinder', 4.6, 0.85, 2.4, 10],
  ];
  let gongId = '';
  for (const [name, prim, x, y, z, pts] of metalSpecs) {
    const params = prim === 'torus'
      ? { radius: 1.25, tube: 0.24, radialSegments: 16, tubularSegments: 42 }
      : prim === 'cylinder'
        ? { radiusTop: 0.52, radiusBottom: 0.52, height: 1.6, radialSegments: 24 }
        : { radius: 0.68, widthSegments: 28, heightSegments: 18 };
    const m = withGeometryParams(createPrimitiveNode(nodes, prim, metalMat.id), params);
    m.name = name; m.position = v3(x, y, z);
    if (prim === 'torus') { m.rotation = v3(90, 0, 0); gongId = m.id; }
    m.physicsEnabled = true; m.physicsType = prim === 'torus' ? 'Cinemática' : 'Dinámica';
    m.collisionShape = prim === 'sphere' ? 'Esfera' : prim === 'cylinder' ? 'Cápsula' : 'Malla (trimesh)';
    m.mass = prim === 'cylinder' ? 4.5 : 3.2; m.restitution = 0.28; m.friction = 0.55;
    m.combat = { hp: 100, maxHp: 100, scoreValue: pts, collectible: false };
    nodes.push(m);
  }
  const gong = nodes.find((n) => n.id === gongId);
  if (gong) keyframes.push(...generatePresetKeyframes(gong, 'sway', { intensity: 0.35, cycles: 2 }));

  // Esferas de goma rebotonas (sin chispas, sin abolladura, alto rebote)
  const balls = [
    ['Bola_Goma_1', rubberMat.id, -1.0, 2.4, 2.2, 0.52],
    ['Bola_Goma_2', rubberBlueMat.id, 1.8, 3.1, 3.6, 0.46],
    ['Bola_Goma_3', rubberMat.id, -6.4, 2.2, 3.4, 0.56],
  ];
  for (const [name, matId, x, y, z, r] of balls) {
    const sp = withGeometryParams(createPrimitiveNode(nodes, 'sphere', matId), { radius: r, widthSegments: 24, heightSegments: 16 });
    sp.name = name; sp.position = v3(x, y, z);
    sp.physicsEnabled = true; sp.physicsType = 'Dinámica'; sp.collisionShape = 'Esfera';
    sp.mass = 0.9; sp.restitution = 0.9; sp.friction = 0.35;
    nodes.push(sp);
  }

  // 5 Reliquias / Núcleos Dorados coleccionables (meta: 100 pts)
  const relics = [
    ['Nucleo_1', 0, 1.25, 3.6],
    ['Nucleo_2', -3.65, 3.9, -1.2],
    ['Nucleo_3', 8.2, 3.25, -6.2],
    ['Nucleo_4', -9.2, 1.3, -8.8],
    ['Nucleo_5', 1.5, 1.3, -9.8],
  ];
  for (const [i, [name, x, y, z]] of relics.entries()) {
    const rel = withGeometryParams(createPrimitiveNode(nodes, 'icosphere', goldMat.id), { radius: 0.42, detail: 1 });
    rel.name = name; rel.position = v3(x, y, z);
    rel.physicsEnabled = false;
    rel.combat = { hp: 10, maxHp: 10, scoreValue: 20, collectible: true, itemName: 'Núcleo #' + (i + 1) };
    nodes.push(rel);
    keyframes.push(...generatePresetKeyframes(rel, 'float', { intensity: 0.65, cycles: 3 }));
  }

  // NPC Dron Centinela patrullando con waypoints
  const drone = withGeometryParams(createPrimitiveNode(nodes, 'torusknot', droneMat.id), { radius: 0.48, tube: 0.14, p: 2, q: 3 });
  drone.name = 'Dron_Centinela'; drone.tag = 'NPC'; drone.npcBehavior = 'patrol';
  drone.position = v3(-6, 1.8, -5.5); drone.physicsEnabled = false;
  drone.waypoints = [v3(-9.5, 1.8, -5.5), v3(-1.5, 1.8, -5.5), v3(-1.5, 1.8, -10.5), v3(-9.5, 1.8, -10.5)];
  nodes.push(drone);

  // Parches de pasto decorativo junto a las paredes
  for (const [i, [x, z]] of [[-10.2, 8.8], [10.4, 8.6], [-10.0, -9.8]].entries()) {
    const g = withGeometryParams(createPrimitiveNode(nodes, 'grass', grassMat.id), { radius: 2.8, count: 240, bladeHeight: 0.44, seed: 10 + i * 7 });
    g.name = 'Pasto_' + (i + 1); g.position = v3(x, 0, z); g.physicsEnabled = false;
    nodes.push(g);
  }

  // Luz principal cálida de atardecer + recorte suave
  const key = createLightNode(nodes, 'directional');
  key.name = 'Sol_Atardecer'; key.position = v3(12, 16, 10); key.rotation = v3(-48, 38, 0);
  key.intensity = 2.4; key.color = '#ffeed6'; key.castShadow = true;
  nodes.push(key);

  const rim = createLightNode(nodes, 'point');
  rim.name = 'Recorte_Frio'; rim.position = v3(-10, 6, -10);
  rim.intensity = 14; rim.distance = 32; rim.color = '#93c5fd'; rim.castShadow = false;
  nodes.push(rim);

  const { world } = buildWorldFromPreset('sunset');
  return {
    id: 'scene-patio',
    name: 'Patio de Impactos',
    nodes,
    keyframes,
    world: { ...world, sunElevation: 22, sunAzimuth: 155, sunIntensity: 2.2, cloudCoverage: 0.42 },
    render: {
      background: '#1e293b', useCustomBg: false, exposure: 1.0, toneMapping: 'ACESFilmic',
      shadows: true, iblEnabled: true, hemiIntensity: 0.65, hemiSkyColor: '#dbeafe', hemiGroundColor: '#6d5e52',
      fogEnabled: true, fogColor: '#c0846c', fogNear: 28, fogFar: 130, autoQuality: true,
      qualityPreset: 'medium', bloomEnabled: false, vignetteEnabled: false, ssaoEnabled: false,
    },
    gongId,
    spawnId: spawn.id,
  };
}

function buildLevel2(materials) {
  const nodes = [];
  const keyframes = [];
  const floorMat = materials.find((m) => m.name === 'Patio_Concreto');
  const metalMat = materials.find((m) => m.name === 'Acero_Diana');
  const goldMat = materials.find((m) => m.name === 'Nucleo_Dorado');
  const spawnMat = materials.find((m) => m.name === 'Pad_Spawn');

  const floor = withGeometryParams(createPrimitiveNode(nodes, 'box', floorMat.id), { width: 22, height: 0.4, depth: 22 });
  floor.name = 'Arena_Nocturna'; floor.position = v3(0, -0.2, 0);
  floor.physicsEnabled = true; floor.physicsType = 'Estática'; floor.collisionShape = 'Caja';
  nodes.push(floor);

  const spawn = withGeometryParams(createPrimitiveNode(nodes, 'spawn', spawnMat.id), { radius: 0.9 });
  spawn.name = 'Spawn_Arena'; spawn.position = v3(0, 0.06, 8); spawn.tag = 'Spawn';
  nodes.push(spawn);

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const sp = withGeometryParams(createPrimitiveNode(nodes, 'sphere', metalMat.id), { radius: 0.62, widthSegments: 24, heightSegments: 16 });
    sp.name = 'Esfera_Metal_' + (i + 1); sp.position = v3(Math.cos(ang) * 4.5, 0.7, Math.sin(ang) * 4.5);
    sp.physicsEnabled = true; sp.physicsType = 'Dinámica'; sp.collisionShape = 'Esfera';
    sp.mass = 2.5; sp.restitution = 0.35; sp.combat = { hp: 100, maxHp: 100, scoreValue: 15, collectible: false };
    nodes.push(sp);
  }

  const core = withGeometryParams(createPrimitiveNode(nodes, 'icosphere', goldMat.id), { radius: 0.6, detail: 1 });
  core.name = 'Nucleo_Final'; core.position = v3(0, 1.8, 0); core.physicsEnabled = false;
  core.combat = { hp: 10, maxHp: 10, scoreValue: 40, collectible: true, itemName: 'Núcleo Estelar' };
  nodes.push(core);
  keyframes.push(...generatePresetKeyframes(core, 'spin', { intensity: 1, cycles: 2 }));

  const moon = createLightNode(nodes, 'directional');
  moon.name = 'Luz_Luna'; moon.position = v3(-8, 14, 6); moon.intensity = 1.6; moon.color = '#bfdbfe'; moon.castShadow = true;
  nodes.push(moon);

  const { world } = buildWorldFromPreset('night');
  return {
    id: 'scene-arena',
    name: 'Arena Nocturna',
    nodes,
    keyframes,
    world,
    render: {
      background: '#050a1c', useCustomBg: false, exposure: 1.05, toneMapping: 'ACESFilmic',
      shadows: true, iblEnabled: true, hemiIntensity: 0.55, hemiSkyColor: '#93c5fd', hemiGroundColor: '#1e293b',
      fogEnabled: true, fogColor: '#0f172a', fogNear: 20, fogFar: 95, autoQuality: true,
      qualityPreset: 'medium', bloomEnabled: false, vignetteEnabled: false, ssaoEnabled: false,
    },
  };
}

const materials = [];
const level1 = buildLevel1(materials);
const level2 = buildLevel2(materials);

const doc = {
  version: 1,
  projectName: 'Patio_de_Impactos',
  nodes: level1.nodes,
  materials,
  resources: [],
  keyframes: level1.keyframes,
  world: level1.world,
  render: level1.render,
  activeSceneId: level1.id,
  scenes: [
    { id: level1.id, name: level1.name, nodes: level1.nodes, keyframes: level1.keyframes, world: level1.world, render: level1.render },
    { id: level2.id, name: level2.name, nodes: level2.nodes, keyframes: level2.keyframes, world: level2.world, render: level2.render },
  ],
  events: [
    {
      id: 'ev-welcome', name: 'Bienvenida', enabled: true, trigger: 'enter',
      sourceNodeId: level1.spawnId, radius: 5, action: 'dialogue',
      value: '¡Golpea el cartón y el metal! Recoge 5 Núcleos Dorados para ganar.',
    },
    {
      id: 'ev-gong', name: 'Bonus Gong de Acero', enabled: true, trigger: 'attack',
      sourceNodeId: level1.gongId, radius: 3, action: 'dialogue',
      value: '¡CLANG metálico! +25 puntos por golpear el Gong.',
    },
  ],
  hud: {
    enabled: true,
    title: 'Patio de Impactos',
    startMenuEnabled: true,
    showHealth: false,
    showStamina: false,
    showScore: true,
    showInventory: true,
    showActionButtons: false,
    showControlsHint: true,
    showCrosshair: true,
    victoryScore: 100,
    attackLabel: 'Golpear',
    grabLabel: 'Agarrar',
    attackColor: '#ea580c',
    grabColor: '#0891b2',
    buttonScale: 1,
    controlsHintText: 'WASD mover · Clic izq. golpear · Clic der. (mantener) agarrar · Doble clic lanzar · Espacio saltar',
    mouseLeftAttack: true,
    mouseRightGrabHold: true,
    doubleClickThrow: true,
  },
};

const tromarJson = serializeProject(doc, false);
// Validación de ida y vuelta con el parser real del motor
const roundTrip = parseProject(tromarJson);
const checks = validateProject(roundTrip, ['project']);
const html = buildStandaloneGameHtml(roundTrip);
const readme = [
  'TROMAR Engine — Juego exportado: Patio de Impactos',
  '=================================================',
  '',
  'Archivos incluidos:',
  '1) Patio_de_Impactos_jugable.html -> Abre en Chrome/Edge para jugar al instante (sin UI del editor).',
  '2) Patio_de_Impactos.tromar       -> Ábrelo dentro del motor TROMAR (Archivo -> Abrir proyecto) para editarlo.',
  '',
  'Controles PC:',
  '- WASD / Flechas: moverse (Shift correr, Espacio saltar)',
  '- Clic izquierdo: fijar mira y golpear (metal saca chispas brillantes + sonido metálico; cartón se abolla)',
  '- Mantener clic derecho: agarrar un objeto y soltarlo para lanzarlo',
  '- Doble clic rápido: agarrar y lanzar',
  '- G: recoger/soltar · Esc: pausa / cambiar de nivel',
  '',
  'Objetivo: Consigue 100 puntos recogiendo Núcleos Dorados o golpeando las dianas metálicas.',
].join('\\n');

const zipBytes = zipExportFiles([
  { path: 'Patio_de_Impactos.tromar', data: textToBytes(tromarJson) },
  { path: html.filename, data: html.bytes },
  { path: 'LEEME.txt', data: textToBytes(readme) },
]);

export const RESULT = {
  tromarJson,
  htmlFilename: html.filename,
  htmlBytes: Array.from(html.bytes),
  zipBytes: Array.from(zipBytes),
  checks,
  stats: {
    nodesL1: roundTrip.nodes.length,
    keyframesL1: roundTrip.keyframes.length,
    materials: roundTrip.materials.length,
    scenes: roundTrip.scenes?.length ?? 1,
    events: roundTrip.events?.length ?? 0,
  },
};
`;

const tmpEntry = resolve(root, 'node_modules/.cache/demo-entry.mjs');
writeFileSync(tmpEntry, entrySource, 'utf8');

await build({
  entryPoints: [tmpEntry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: cacheFile,
  external: ['three', 'fflate', '@dimforge/rapier3d-compat'],
});

const { RESULT } = await import(`file://${cacheFile.replace(/\\/g, '/')}`);

writeFileSync(resolve(outDir, 'Patio_de_Impactos.tromar'), RESULT.tromarJson, 'utf8');
writeFileSync(resolve(outDir, RESULT.htmlFilename), Uint8Array.from(RESULT.htmlBytes));
writeFileSync(resolve(outDir, 'Patio_de_Impactos.zip'), Uint8Array.from(RESULT.zipBytes));

// También copia a public/ para poder abrirlo y probarlo directo en localhost
writeFileSync(resolve(root, 'public', RESULT.htmlFilename), Uint8Array.from(RESULT.htmlBytes));

console.log('Juego generado y exportado con TROMAR Engine:');
console.log(' - Stats:', RESULT.stats);
console.log(' - Checks:', RESULT.checks.map((c) => `${c.status.toUpperCase()}: ${c.label}`).join(' | '));
console.log(' - .tromar bytes:', RESULT.tromarJson.length);
console.log(' - .html bytes:', RESULT.htmlBytes.length);
console.log(' - .zip bytes:', RESULT.zipBytes.length);
console.log(' - Carpeta:', outDir);
