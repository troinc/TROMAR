import * as THREE from 'three';
import type {
  AudioMixerSettings, EditorSessionState, GameEventRule, GameHudConfig, GameSceneSlot, Keyframe, LightType, MaterialDef, NodeKind, NpcBehavior, PaintedZone, PaintLayer, ParticleEmitterSpec, PhysicsType, PrefabDef, PrimitiveType, ProjectDoc, QualityPresetId, RenderSettings, ResourceItem, ScatterInstance, SceneNode, SubmeshOverride, ToneMappingMode, TransformState, Vec3, VertexPaintData, ViewMode, Workspace, WorldSettings,
} from '../types';
import { base64ToBytes, bytesToBase64, uid } from './assets';
import { defaultParams, geometryStatsForNode, PRIMITIVE_LABEL } from './geometry';
import { createDefaultMaterial } from './materials';
import { DEFAULT_WORLD_SETTINGS, normalizeWorldSettings } from './world';
import { DEFAULT_AUDIO_MIXER } from './audio';
import { DEFAULT_GAME_HUD } from './gameSystems';
import { decodeBinaryBundle, encodeBinaryBundle, hasTrmbHeader, packTrmb, unpackTrmb } from './crypto';

export const APP_VERSION = '0.5.0';
export const PROJECT_FORMAT = 'tromar-project';

export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  background: '#0b0e16',
  useCustomBg: false,
  exposure: 1.0,
  toneMapping: 'ACESFilmic',
  shadows: true,
  iblEnabled: true,
  hemiIntensity: 0.85,
  hemiSkyColor: '#dfe9ff',
  hemiGroundColor: '#222a3a',
  fogEnabled: false,
  fogColor: '#0b0e16',
  fogNear: 8,
  fogFar: 60,
  fpsUncapped: false,
  renderScale: 1,
  autoQuality: true,
  qualityPreset: 'medium',
  bloomEnabled: true,
  bloomStrength: 0.25,
  vignetteEnabled: true,
  vignetteStrength: 0.2,
  contrast: 1,
  saturation: 1,
  warmth: 0,
  ssaoEnabled: false,
  planarReflections: false,
};

const TONE_MAP_MODES: ToneMappingMode[] = ['ACESFilmic', 'Reinhard', 'Linear', 'None'];
const QUALITY_PRESETS: QualityPresetId[] = ['low', 'medium', 'high', 'ultra'];

export function normalizeRenderSettings(raw: unknown): RenderSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const near = Math.max(0.1, num(r.fogNear, DEFAULT_RENDER_SETTINGS.fogNear));
  return {
    background: normHex(r.background, DEFAULT_RENDER_SETTINGS.background),
    useCustomBg: r.useCustomBg === true,
    exposure: Math.max(0.01, num(r.exposure, DEFAULT_RENDER_SETTINGS.exposure)),
    toneMapping: TONE_MAP_MODES.includes(r.toneMapping as ToneMappingMode) ? (r.toneMapping as ToneMappingMode) : DEFAULT_RENDER_SETTINGS.toneMapping,
    shadows: r.shadows !== false,
    iblEnabled: r.iblEnabled !== false,
    hemiIntensity: Math.max(0, num(r.hemiIntensity, DEFAULT_RENDER_SETTINGS.hemiIntensity)),
    hemiSkyColor: normHex(r.hemiSkyColor, DEFAULT_RENDER_SETTINGS.hemiSkyColor),
    hemiGroundColor: normHex(r.hemiGroundColor, DEFAULT_RENDER_SETTINGS.hemiGroundColor),
    fogEnabled: r.fogEnabled === true,
    fogColor: normHex(r.fogColor, DEFAULT_RENDER_SETTINGS.fogColor),
    fogNear: near,
    fogFar: Math.max(near + 1, num(r.fogFar, DEFAULT_RENDER_SETTINGS.fogFar)),
    fpsUncapped: r.fpsUncapped === true,
    renderScale: Math.max(0.25, num(r.renderScale, 1)),
    autoQuality: r.autoQuality !== false,
    qualityPreset: QUALITY_PRESETS.includes(r.qualityPreset as QualityPresetId) ? (r.qualityPreset as QualityPresetId) : 'medium',
    bloomEnabled: r.bloomEnabled !== false,
    bloomStrength: Math.max(0, num(r.bloomStrength, 0.25)),
    vignetteEnabled: r.vignetteEnabled !== false,
    vignetteStrength: Math.max(0, num(r.vignetteStrength, 0.2)),
    contrast: Math.max(0, num(r.contrast, 1)),
    saturation: Math.max(0, num(r.saturation, 1)),
    warmth: num(r.warmth, 0),
    ssaoEnabled: r.ssaoEnabled === true,
    planarReflections: r.planarReflections === true,
  };
}

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function createEmptyProject(projectName = 'Escena_Principal'): ProjectDoc {
  return {
    version: 1, projectName, nodes: [], materials: [], resources: [], keyframes: [],
    render: { ...DEFAULT_RENDER_SETTINGS },
    world: { ...DEFAULT_WORLD_SETTINGS },
  };
}

export function uniqueNodeName(nodes: SceneNode[], base: string): string {
  const names = new Set(nodes.map((n) => n.name));
  if (!names.has(base)) return base;
  let i = 2;
  while (names.has(`${base} ${i}`)) i += 1;
  return `${base} ${i}`;
}

export function uniqueMaterialName(materials: MaterialDef[], base = 'Material'): string {
  const names = new Set(materials.map((m) => m.name));
  let i = 1;
  while (names.has(`${base}_${String(i).padStart(2, '0')}`)) i += 1;
  return `${base}_${String(i).padStart(2, '0')}`;
}

export function uniqueResourceName(resources: ResourceItem[], fileName: string): string {
  const names = new Set(resources.map((r) => r.name.toLowerCase()));
  if (!names.has(fileName.toLowerCase())) return fileName;
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : '';
  let i = 2;
  while (names.has(`${stem} (${i})${ext}`.toLowerCase())) i += 1;
  return `${stem} (${i})${ext}`;
}

function baseNode(kind: NodeKind, name: string): Omit<SceneNode, 'id'> {
  return {
    name, kind, parentId: null, visible: true, locked: false,
    tag: 'Sin etiqueta', layer: 'Default',
    position: v3(0, 0, 0), rotation: v3(0, 0, 0), scale: v3(1, 1, 1),
    // Por defecto las mallas tienen físicas, colisiones y rebote activos (sin huesos innecesarios)
    physicsEnabled: kind === 'mesh', physicsType: 'Dinámica', collisionShape: 'Caja',
    mass: 1, friction: 0.6, restitution: 0.28,
  };
}

export function createPrimitiveNode(nodes: SceneNode[], primitive: Exclude<PrimitiveType, 'model'>, materialId: string | null): SceneNode {
  const name = uniqueNodeName(nodes, PRIMITIVE_LABEL[primitive]);
  const params = defaultParams(primitive);
  const stats = geometryStatsForNode({ primitive, params });
  const isStaticEnv = primitive === 'plane' || primitive === 'terrain' || primitive === 'wedge';
  const isNonSolid = primitive === 'grass' || primitive === 'water' || primitive === 'spawn';
  const node: SceneNode = {
    ...baseNode('mesh', name), id: uid('node'), primitive, params,
    ...(materialId ? { materialId } : {}),
    ...stats, layer: primitive === 'terrain' ? 'Terreno' : 'Default',
    physicsEnabled: !isNonSolid,
    physicsType: isStaticEnv ? 'Estática' : 'Dinámica',
    collisionShape: primitive === 'sphere' || primitive === 'icosphere'
      ? 'Esfera'
      : primitive === 'capsule'
        ? 'Cápsula'
        : primitive === 'terrain' || primitive === 'torusknot' || primitive === 'wedge'
          ? 'Malla (trimesh)'
          : 'Caja',
    restitution: isStaticEnv ? 0.15 : 0.35,
    friction: isStaticEnv ? 0.8 : 0.55,
  };
  if (primitive === 'plane') node.layer = 'Escenario';
  return node;
}

export function createModelNode(nodes: SceneNode[], resource: ResourceItem): SceneNode {
  const base = resource.name.replace(/\.[^.]+$/, '') || 'Modelo';
  return {
    ...baseNode('mesh', uniqueNodeName(nodes, base)), id: uid('node'),
    primitive: 'model', modelResourceId: resource.id,
    physicsEnabled: true,
    physicsType: 'Dinámica',
    collisionShape: 'Malla (trimesh)',
    restitution: 0.25,
    friction: 0.6,
    vertices: resource.meta?.vertices ?? 0,
    polygons: resource.meta?.polygons ?? 0,
    uvs: resource.meta?.uvs ?? 0,
  };
}

export function createCameraNode(nodes: SceneNode[]): SceneNode {
  return {
    ...baseNode('camera', uniqueNodeName(nodes, 'Cámara')), id: uid('node'),
    position: v3(0, 1.6, 5), fov: 45, near: 0.1, far: 500,
    tag: 'Cámara', layer: 'Cámaras',
  };
}

export function createLightNode(nodes: SceneNode[], lightType: LightType): SceneNode {
  const label = lightType === 'directional' ? 'Luz direccional' : lightType === 'point' ? 'Luz puntual' : 'Foco';
  const base = baseNode('light', uniqueNodeName(nodes, label));
  const pos = lightType === 'directional' ? v3(4, 6, 3) : lightType === 'point' ? v3(0, 3, 0) : v3(2, 4, 2);
  return {
    ...base, id: uid('node'), position: pos,
    // Direccional y foco emiten a lo largo de su eje local -Z (igual que glTF); -90° en X apunta hacia abajo.
    rotation: lightType === 'point' ? v3(0, 0, 0) : v3(-90, 0, 0),
    lightType, color: '#ffffff',
    intensity: lightType === 'directional' ? 1.8 : lightType === 'point' ? 18 : 28,
    distance: lightType === 'point' ? 12 : 25, angle: 0.5, penumbra: 0.35, castShadow: true,
    tag: 'Iluminación', layer: 'Luces',
  };
}

export function createGroupNode(nodes: SceneNode[]): SceneNode {
  return { ...baseNode('group', uniqueNodeName(nodes, 'Grupo')), id: uid('node') };
}

/** Recalcula estadísticas reales de la malla tras cambiar parámetros. */
export function withGeometryParams(node: SceneNode, patch: Record<string, number>): SceneNode {
  const params = { ...(node.params ?? {}), ...patch };
  const stats = geometryStatsForNode({ primitive: node.primitive, params });
  return { ...node, params, ...stats };
}

/* ---------------- Validación / normalización de nodos ---------------- */
const KINDS: NodeKind[] = ['group', 'mesh', 'camera', 'light'];
const PRIMS: PrimitiveType[] = [
  'box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'capsule', 'terrain',
  'icosphere', 'tube', 'torusknot', 'wedge',
  'grass', 'tree_pine', 'tree_oak', 'bush', 'palm', 'rock', 'water', 'spawn',
  'model',
];
const PHYS: PhysicsType[] = ['Estática', 'Dinámica', 'Cinemática'];
const LIGHTS: LightType[] = ['directional', 'point', 'spot'];
const PAINT_LAYERS: PaintLayer[] = ['none', 'physics', 'collision', 'both'];
const NPC_BEHAVIORS: NpcBehavior[] = ['idle', 'patrol', 'wander', 'follow'];
const WORKSPACE_LIST: Workspace[] = ['Escena', 'Modelado 3D', 'Materiales', 'Animación', 'Físicas', 'Toolbox', 'Mundo', 'Juego', 'Exportar'];
const VIEW_MODE_LIST: ViewMode[] = ['Sólido', 'Alámbrico', 'Renderizado'];
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Normaliza una zona pintada (punto local + normal + radio + capa física/colisión). */
export function normalizePaintedZone(raw: unknown): PaintedZone | null {
  const p = (raw ?? {}) as Record<string, unknown>;
  if (typeof p.x !== 'number' || typeof p.y !== 'number' || typeof p.z !== 'number') return null;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return null;
  const nx = num(p.nx, 0), ny = num(p.ny, 1), nz = num(p.nz, 0);
  const len = Math.hypot(nx, ny, nz) || 1;
  const zone: PaintedZone = {
    x: p.x, y: p.y, z: p.z,
    nx: round4(nx / len), ny: round4(ny / len), nz: round4(nz / len),
    r: clampN(num(p.r, 0.14), 0.02, 3),
    layer: PAINT_LAYERS.includes(p.layer as PaintLayer) ? (p.layer as PaintLayer) : 'both',
  };
  if (typeof p.bounce === 'number' && Number.isFinite(p.bounce)) zone.bounce = clampN(p.bounce, 0, 1);
  if (typeof p.friction === 'number' && Number.isFinite(p.friction)) zone.friction = clampN(p.friction, 0, 1);
  return zone;
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

function normVec(v: unknown, fallback: Vec3): Vec3 {
  const o = (v ?? {}) as Partial<Vec3>;
  return { x: num(o.x, fallback.x), y: num(o.y, fallback.y), z: num(o.z, fallback.z) };
}

function normHex(v: unknown, fallback: string): string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
}

export function normalizeNode(raw: unknown, index: number): SceneNode {
  const r = (raw ?? {}) as Record<string, unknown>;
  const kind = KINDS.includes(r.kind as NodeKind) ? (r.kind as NodeKind) : 'group';
  const base = baseNode(kind, typeof r.name === 'string' && r.name.trim() ? r.name : `Objeto ${index + 1}`);
  const node: SceneNode = {
    ...base,
    id: typeof r.id === 'string' && r.id ? r.id : uid('node'),
    parentId: typeof r.parentId === 'string' && r.parentId ? r.parentId : null,
    visible: r.visible !== false,
    locked: r.locked === true,
    tag: typeof r.tag === 'string' ? r.tag : 'Sin etiqueta',
    layer: typeof r.layer === 'string' ? r.layer : 'Default',
    position: normVec(r.position, v3()),
    rotation: normVec(r.rotation, v3()),
    scale: normVec(r.scale, v3(1, 1, 1)),
    physicsEnabled: r.physicsEnabled === true,
    physicsType: PHYS.includes(r.physicsType as PhysicsType) ? (r.physicsType as PhysicsType) : 'Dinámica',
    collisionShape: typeof r.collisionShape === 'string' ? r.collisionShape : 'Caja',
    mass: Math.max(0.01, num(r.mass, 1)),
    friction: Math.max(0, num(r.friction, 0.5)),
    restitution: Math.max(0, num(r.restitution, 0.1)),
    scriptEnabled: r.scriptEnabled === true,
    scriptCode: typeof r.scriptCode === 'string' ? r.scriptCode : undefined,
    rigEnabled: r.rigEnabled === true ? true : undefined,
    activeClip: typeof r.activeClip === 'string' ? r.activeClip : undefined,
    clipSpeed: typeof r.clipSpeed === 'number' && Number.isFinite(r.clipSpeed) ? clampN(r.clipSpeed, 0.05, 5) : undefined,
    npcBehavior: NPC_BEHAVIORS.includes(r.npcBehavior as NpcBehavior) ? (r.npcBehavior as NpcBehavior) : undefined,
    biomeEnabled: r.biomeEnabled === true ? true : undefined,
    scatterItems: Array.isArray(r.scatterItems)
      ? (r.scatterItems.map((it) => {
        const o = (it ?? {}) as Record<string, unknown>;
        if (typeof o.x !== 'number' || typeof o.y !== 'number' || typeof o.z !== 'number') return null;
        return {
          x: num(o.x, 0), y: num(o.y, 0), z: num(o.z, 0),
          ry: num(o.ry, 0), s: Math.max(0.05, num(o.s, 1)),
          ...(typeof o.tilt === 'number' ? { tilt: o.tilt } : {}),
          ...(typeof o.hue === 'number' ? { hue: o.hue } : {}),
        } as ScatterInstance;
      }).filter((x): x is ScatterInstance => x !== null))
      : undefined,
    submeshOverrides: (r.submeshOverrides && typeof r.submeshOverrides === 'object')
      ? (r.submeshOverrides as Record<string, SubmeshOverride>)
      : undefined,
    vertexPaint: (r.vertexPaint && typeof r.vertexPaint === 'object' && typeof (r.vertexPaint as VertexPaintData).layersB64 === 'string')
      ? (r.vertexPaint as VertexPaintData)
      : undefined,
    autoRig: (r.autoRig && typeof r.autoRig === 'object' && (r.autoRig as { enabled?: boolean }).enabled)
      ? (r.autoRig as SceneNode['autoRig'])
      : undefined,
    waypoints: Array.isArray(r.waypoints)
      ? r.waypoints.map((w) => normVec(w, v3()))
      : undefined,
    prefabId: typeof r.prefabId === 'string' && r.prefabId ? r.prefabId : undefined,
    particles: (r.particles && typeof r.particles === 'object') ? (r.particles as ParticleEmitterSpec) : undefined,
    audioSource: (r.audioSource && typeof r.audioSource === 'object') ? (r.audioSource as SceneNode['audioSource']) : undefined,
    combat: (r.combat && typeof r.combat === 'object') ? (r.combat as SceneNode['combat']) : undefined,
    animator: (r.animator && typeof r.animator === 'object') ? (r.animator as SceneNode['animator']) : undefined,
    paintedZones: Array.isArray(r.paintedZones)
      ? (r.paintedZones.map((p) => normalizePaintedZone(p)).filter((p): p is PaintedZone => p !== null))
      : undefined,
  };
  if (!node.waypoints?.length) delete node.waypoints;
  if (!node.paintedZones?.length) delete node.paintedZones;
  if (!node.scatterItems?.length) delete node.scatterItems;
  if (node.submeshOverrides && !Object.keys(node.submeshOverrides).length) delete node.submeshOverrides;
  if (kind === 'mesh') {
    const prim = PRIMS.includes(r.primitive as PrimitiveType) ? (r.primitive as PrimitiveType) : 'box';
    node.primitive = prim;
    if (prim === 'model') {
      node.modelResourceId = typeof r.modelResourceId === 'string' ? r.modelResourceId : undefined;
      node.vertices = Math.max(0, Math.round(num(r.vertices, 0)));
      node.polygons = Math.max(0, Math.round(num(r.polygons, 0)));
      node.uvs = Math.max(0, Math.round(num(r.uvs, 0)));
    } else {
      const defaults = defaultParams(prim);
      const src = (r.params ?? {}) as Record<string, unknown>;
      const params: Record<string, number> = {};
      for (const k of Object.keys(defaults)) params[k] = num(src[k], defaults[k]);
      node.params = params;
      Object.assign(node, geometryStatsForNode({ primitive: prim, params }));
    }
    if (typeof r.materialId === 'string') node.materialId = r.materialId;
  }
  if (kind === 'camera') {
    node.fov = Math.min(150, Math.max(5, num(r.fov, 45)));
    node.near = Math.max(0.001, num(r.near, 0.1));
    node.far = Math.max(node.near + 1, num(r.far, 500));
  }
  if (kind === 'light') {
    node.lightType = LIGHTS.includes(r.lightType as LightType) ? (r.lightType as LightType) : 'directional';
    node.color = normHex(r.color, '#ffffff');
    node.intensity = Math.max(0, num(r.intensity, 2));
    node.distance = Math.max(0, num(r.distance, 15));
    node.angle = Math.max(0.02, Math.min(Math.PI / 2, num(r.angle, 0.5)));
    node.penumbra = Math.max(0, Math.min(1, num(r.penumbra, 0.35)));
    node.castShadow = r.castShadow !== false;
  }
  return node;
}

export function normalizeMaterial(raw: unknown, index: number): MaterialDef {
  const r = (raw ?? {}) as Record<string, unknown>;
  const def = createDefaultMaterial(
    typeof r.id === 'string' && r.id ? r.id : uid('mat'),
    typeof r.name === 'string' && r.name ? r.name : `Material_${String(index + 1).padStart(2, '0')}`,
  );
  return {
    ...def,
    color: normHex(r.color, def.color),
    metalness: Math.max(0, Math.min(1, num(r.metalness, def.metalness))),
    roughness: Math.max(0, Math.min(1, num(r.roughness, def.roughness))),
    opacity: Math.max(0.05, Math.min(1, num(r.opacity, def.opacity))),
    emissive: normHex(r.emissive, '#000000'),
    emissiveIntensity: Math.max(0, num(r.emissiveIntensity, 0)),
    mapResourceId: typeof r.mapResourceId === 'string' ? r.mapResourceId : null,
    normalMapResourceId: typeof r.normalMapResourceId === 'string' ? r.normalMapResourceId : null,
    roughnessMapResourceId: typeof r.roughnessMapResourceId === 'string' ? r.roughnessMapResourceId : null,
    metalnessMapResourceId: typeof r.metalnessMapResourceId === 'string' ? r.metalnessMapResourceId : null,
    aoMapResourceId: typeof r.aoMapResourceId === 'string' ? r.aoMapResourceId : null,
    displacementMapResourceId: typeof r.displacementMapResourceId === 'string' ? r.displacementMapResourceId : null,
    displacementScale: num(r.displacementScale, 0.08),
    tilingX: Math.max(0.01, num(r.tilingX, 1)),
    tilingY: Math.max(0.01, num(r.tilingY, 1)),
    triplanar: r.triplanar === true,
    proceduralTex: (['none', 'cardboard', 'wood', 'plaster', 'concrete', 'stone', 'metal', 'rubber', 'ceramic'].includes(String(r.proceduralTex))
      ? (r.proceduralTex as MaterialDef['proceduralTex'])
      : undefined),
    surfaceType: (['cardboard', 'metal', 'wood', 'rubber', 'stone', 'ceramic'].includes(String(r.surfaceType))
      ? (r.surfaceType as MaterialDef['surfaceType'])
      : undefined),
  };
}

/* ---------------- Serialización .tromar ---------------- */
interface ProjectFileV1 {
  format: typeof PROJECT_FORMAT;
  version: 1;
  appVersion: string;
  savedAt: string;
  projectName: string;
  nodes: SceneNode[];
  materials: MaterialDef[];
  resources: Array<Omit<ResourceItem, 'data'> & { dataBase64: string }>;
  keyframes: Keyframe[];
  render?: RenderSettings;
  world?: WorldSettings;
  customRoles?: string[];
  audioMixer?: AudioMixerSettings;
  events?: GameEventRule[];
  hud?: GameHudConfig;
  scenes?: GameSceneSlot[];
  activeSceneId?: string;
  prefabs?: PrefabDef[];
  session?: EditorSessionState;
}

function normalizeSession(raw: unknown): EditorSessionState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: EditorSessionState = {};
  if (typeof r.gravity === 'number' && Number.isFinite(r.gravity)) out.gravity = clampN(r.gravity, -40, 40);
  if (typeof r.ground === 'boolean') out.ground = r.ground;
  if (WORKSPACE_LIST.includes(r.workspace as Workspace)) out.workspace = r.workspace as Workspace;
  if (VIEW_MODE_LIST.includes(r.viewMode as ViewMode)) out.viewMode = r.viewMode as ViewMode;
  if (typeof r.playhead === 'number' && Number.isFinite(r.playhead)) out.playhead = clampN(r.playhead, 0, 10);
  if (typeof r.introEnabled === 'boolean') out.introEnabled = r.introEnabled;
  if (typeof r.introDuration === 'number' && Number.isFinite(r.introDuration)) out.introDuration = clampN(r.introDuration, 0.5, 10);
  return Object.keys(out).length ? out : undefined;
}

export function serializeProject(doc: ProjectDoc, pretty = false): string {
  const payload: ProjectFileV1 = {
    format: PROJECT_FORMAT,
    version: 1,
    appVersion: APP_VERSION,
    savedAt: new Date().toISOString(),
    projectName: doc.projectName,
    nodes: doc.nodes,
    materials: doc.materials,
    resources: doc.resources.map((r) => {
      const { data, ...rest } = r;
      return { ...rest, dataBase64: bytesToBase64(data) };
    }),
    keyframes: doc.keyframes,
    render: doc.render ?? DEFAULT_RENDER_SETTINGS,
    world: doc.world ?? DEFAULT_WORLD_SETTINGS,
    customRoles: doc.customRoles?.length ? doc.customRoles : undefined,
    audioMixer: doc.audioMixer ?? DEFAULT_AUDIO_MIXER,
    events: doc.events?.length ? doc.events : undefined,
    hud: doc.hud ?? DEFAULT_GAME_HUD,
    scenes: doc.scenes?.length ? doc.scenes : undefined,
    activeSceneId: doc.activeSceneId,
    prefabs: doc.prefabs?.length ? doc.prefabs : undefined,
    session: doc.session,
  };
  return pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
}

/** Separa metadata JSON (compacta, sin base64) y buffers binarios crudos para IndexedDB / TRMB. */
export function packProjectDoc(doc: ProjectDoc): {
  metaJson: string;
  resources: Array<{ meta: Record<string, unknown>; data: Uint8Array }>;
  rawBytes: number;
} {
  const metaPayload = {
    format: PROJECT_FORMAT,
    version: 1,
    appVersion: APP_VERSION,
    savedAt: new Date().toISOString(),
    projectName: doc.projectName,
    nodes: doc.nodes,
    materials: doc.materials,
    keyframes: doc.keyframes,
    render: doc.render ?? DEFAULT_RENDER_SETTINGS,
    world: doc.world ?? DEFAULT_WORLD_SETTINGS,
    customRoles: doc.customRoles?.length ? doc.customRoles : undefined,
    audioMixer: doc.audioMixer ?? DEFAULT_AUDIO_MIXER,
    events: doc.events?.length ? doc.events : undefined,
    hud: doc.hud ?? DEFAULT_GAME_HUD,
    scenes: doc.scenes?.length ? doc.scenes : undefined,
    activeSceneId: doc.activeSceneId,
    prefabs: doc.prefabs?.length ? doc.prefabs : undefined,
    session: doc.session,
  };
  const metaJson = JSON.stringify(metaPayload);
  let rawBytes = new TextEncoder().encode(metaJson).byteLength;
  const resources = doc.resources.map((r) => {
    const { data, ...rest } = r;
    rawBytes += data.byteLength;
    return { meta: rest as unknown as Record<string, unknown>, data };
  });
  return { metaJson, resources, rawBytes };
}

/** Reconstruye un ProjectDoc desde metadata JSON + recursos binarios crudos (sin base64). */
export function unpackProjectDoc(
  metaJson: string,
  rawResources: Array<{ meta: Record<string, unknown>; data: Uint8Array }>,
): ProjectDoc {
  const r = JSON.parse(metaJson) as Record<string, unknown>;
  if (r.format !== PROJECT_FORMAT) throw new Error('Formato no reconocido: se esperaba un proyecto TROMAR.');
  if (r.version !== 1) throw new Error(`Versión de proyecto no soportada: ${String(r.version)}.`);
  const withBase = {
    ...r,
    resources: [],
  };
  const doc = parseProject(JSON.stringify(withBase));
  const resources: ResourceItem[] = [];
  const resIds = new Set<string>();
  for (const item of rawResources) {
    const rr = item.meta;
    if (typeof rr.id !== 'string' || typeof rr.name !== 'string') continue;
    if (resIds.has(rr.id)) continue;
    resIds.add(rr.id);
    resources.push({
      id: rr.id,
      name: rr.name,
      category: rr.category === 'Texturas' ? 'Texturas' : rr.category === 'Audio' ? 'Audio' : 'Modelos',
      ext: typeof rr.ext === 'string' ? rr.ext : (rr.name.split('.').pop() ?? '').toUpperCase(),
      bytes: item.data.byteLength,
      mime: typeof rr.mime === 'string' ? rr.mime : 'application/octet-stream',
      data: item.data,
      meta: (rr.meta && typeof rr.meta === 'object') ? rr.meta as ResourceItem['meta'] : undefined,
    });
  }
  const origNodes = Array.isArray(r.nodes) ? r.nodes.map((n, i) => normalizeNode(n, i)) : doc.nodes;
  const origMats = (Array.isArray(r.materials) ? r.materials : []).map((m, i) => normalizeMaterial(m, i));
  const origById = new Map(origNodes.map((n) => [n.id, n]));
  const origMatById = new Map(origMats.map((m) => [m.id, m]));
  // Restaura referencias a recursos que parseProject([], ...) limpió
  const nodes = doc.nodes.map((n) => {
    if (n.kind === 'mesh' && n.primitive === 'model' && !n.modelResourceId) {
      const orig = origById.get(n.id);
      if (orig?.modelResourceId && resIds.has(orig.modelResourceId)) return { ...n, modelResourceId: orig.modelResourceId };
    }
    return n;
  });
  const keepRes = (id: string | null | undefined) => (id && resIds.has(id) ? id : null);
  const materials = doc.materials.map((m) => {
    const orig = origMatById.get(m.id);
    return {
      ...m,
      mapResourceId: keepRes(orig?.mapResourceId) ?? m.mapResourceId,
      normalMapResourceId: keepRes(orig?.normalMapResourceId) ?? m.normalMapResourceId,
      roughnessMapResourceId: keepRes(orig?.roughnessMapResourceId) ?? m.roughnessMapResourceId,
      metalnessMapResourceId: keepRes(orig?.metalnessMapResourceId) ?? m.metalnessMapResourceId,
      aoMapResourceId: keepRes(orig?.aoMapResourceId) ?? m.aoMapResourceId,
      displacementMapResourceId: keepRes(orig?.displacementMapResourceId) ?? m.displacementMapResourceId,
    };
  });
  return { ...doc, nodes, materials, resources, session: normalizeSession(r.session) };
}

/** Exporta un proyecto en formato binario TRMB (fflate deflate + AES-256-GCM opcional). */
export async function serializeProjectBinary(doc: ProjectDoc, password?: string): Promise<Uint8Array> {
  const { metaJson, resources } = packProjectDoc(doc);
  const bundle = encodeBinaryBundle(metaJson, resources);
  return packTrmb(bundle, password);
}

/** Abre tanto archivos .tromar JSON clásicos como binarios TRMB comprimidos/cifrados. */
export async function parseProjectBytesAuto(bytes: Uint8Array, password?: string): Promise<ProjectDoc> {
  if (hasTrmbHeader(bytes)) {
    const plain = await unpackTrmb(bytes, password);
    const bundle = decodeBinaryBundle(plain);
    return unpackProjectDoc(bundle.metaJson, bundle.resources);
  }
  return parseProject(new TextDecoder().decode(bytes));
}

export function parseProject(text: string): ProjectDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un proyecto TROMAR válido (JSON ilegible).');
  }
  const r = (raw ?? {}) as Record<string, unknown>;
  if (r.format !== PROJECT_FORMAT) throw new Error('Formato no reconocido: se esperaba un proyecto TROMAR (.tromar).');
  if (r.version !== 1) throw new Error(`Versión de proyecto no soportada: ${String(r.version)}.`);
  const projectName = typeof r.projectName === 'string' && r.projectName.trim() ? r.projectName.trim() : 'Escena_Principal';
  const rawNodes = Array.isArray(r.nodes) ? r.nodes : [];
  const nodes = rawNodes.map((n, i) => normalizeNode(n, i));
  const ids = new Set<string>();
  for (const n of nodes) {
    if (!n.id || ids.has(n.id)) n.id = uid('node');
    ids.add(n.id);
  }
  // Padres inexistentes o autorreferencias
  for (const n of nodes) {
    if (n.parentId && (!ids.has(n.parentId) || n.parentId === n.id)) n.parentId = null;
  }
  // Rompe ciclos de jerarquía
  for (const n of nodes) {
    const seen = new Set<string>([n.id]);
    let cur: string | null = n.parentId;
    while (cur) {
      if (seen.has(cur)) { n.parentId = null; break; }
      seen.add(cur);
      cur = nodes.find((x) => x.id === cur)?.parentId ?? null;
    }
  }
  const materials = (Array.isArray(r.materials) ? r.materials : []).map((m, i) => normalizeMaterial(m, i));
  const matIds = new Set(materials.map((m) => m.id));
  // ids de materiales duplicados
  for (const m of materials) {
    if (matIds.has(m.id) && materials.filter((x) => x.id === m.id).length > 1) {
      let newId = uid('mat');
      while (matIds.has(newId)) newId = uid('mat');
      m.id = newId; matIds.add(newId);
    }
  }
  for (const n of nodes) {
    if (n.kind === 'mesh' && n.primitive !== 'model') {
      if (!n.materialId || !matIds.has(n.materialId)) {
        if (materials.length) n.materialId = materials[0].id;
        else {
          const m = createDefaultMaterial(uid('mat'), 'Material_01');
          materials.push(m); matIds.add(m.id); n.materialId = m.id;
        }
      }
    }
  }
  const resources: ResourceItem[] = [];
  const resIds = new Set<string>();
  for (const rawRes of Array.isArray(r.resources) ? r.resources : []) {
    const rr = rawRes as Record<string, unknown>;
    if (typeof rr.id !== 'string' || typeof rr.name !== 'string' || typeof rr.dataBase64 !== 'string') continue;
    if (resIds.has(rr.id)) continue;
    const category: ResourceItem['category'] = rr.category === 'Texturas' ? 'Texturas' : rr.category === 'Audio' ? 'Audio' : 'Modelos';
    let data: Uint8Array;
    try { data = base64ToBytes(rr.dataBase64); } catch { continue; }
    resIds.add(rr.id);
    resources.push({
      id: rr.id, name: rr.name, category,
      ext: typeof rr.ext === 'string' ? rr.ext : (rr.name.split('.').pop() ?? '').toUpperCase(),
      bytes: data.byteLength,
      mime: typeof rr.mime === 'string' ? rr.mime : 'application/octet-stream',
      data,
      meta: (rr.meta && typeof rr.meta === 'object') ? rr.meta as ResourceItem['meta'] : undefined,
    });
  }
  // Limpia referencias rotas
  for (const n of nodes) {
    if (n.kind === 'mesh' && n.primitive === 'model' && n.modelResourceId && !resIds.has(n.modelResourceId)) n.modelResourceId = undefined;
  }
  for (const m of materials) {
    if (m.mapResourceId && !resIds.has(m.mapResourceId)) m.mapResourceId = null;
    if (m.normalMapResourceId && !resIds.has(m.normalMapResourceId)) m.normalMapResourceId = null;
    if (m.roughnessMapResourceId && !resIds.has(m.roughnessMapResourceId)) m.roughnessMapResourceId = null;
    if (m.metalnessMapResourceId && !resIds.has(m.metalnessMapResourceId)) m.metalnessMapResourceId = null;
    if (m.aoMapResourceId && !resIds.has(m.aoMapResourceId)) m.aoMapResourceId = null;
    if (m.displacementMapResourceId && !resIds.has(m.displacementMapResourceId)) m.displacementMapResourceId = null;
  }
  const nodeIds = new Set(nodes.map((n) => n.id));
  const keyframes: Keyframe[] = [];
  for (const rawK of Array.isArray(r.keyframes) ? r.keyframes : []) {
    const k = rawK as Record<string, unknown>;
    if (typeof k.nodeId !== 'string' || !nodeIds.has(k.nodeId)) continue;
    const time = num(k.time, NaN);
    if (!Number.isFinite(time) || time < 0 || time > 3600) continue;
    const tr = (k.transform ?? {}) as Record<string, unknown>;
    keyframes.push({
      id: typeof k.id === 'string' && k.id ? k.id : uid('kf'),
      nodeId: k.nodeId,
      time,
      transform: {
        position: normVec(tr.position, v3()),
        rotation: normVec(tr.rotation, v3()),
        scale: normVec(tr.scale, v3(1, 1, 1)),
      },
    });
  }
  return {
    version: 1, projectName, nodes, materials, resources, keyframes,
    render: normalizeRenderSettings(r.render),
    world: normalizeWorldSettings(r.world),
    customRoles: Array.isArray(r.customRoles)
      ? r.customRoles.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : undefined,
    audioMixer: (r.audioMixer && typeof r.audioMixer === 'object')
      ? { ...DEFAULT_AUDIO_MIXER, ...(r.audioMixer as Partial<AudioMixerSettings>) }
      : { ...DEFAULT_AUDIO_MIXER },
    events: Array.isArray(r.events) ? (r.events as GameEventRule[]) : undefined,
    hud: (r.hud && typeof r.hud === 'object')
      ? { ...DEFAULT_GAME_HUD, ...(r.hud as Partial<GameHudConfig>), showHealth: false, showStamina: false }
      : { ...DEFAULT_GAME_HUD },
    scenes: Array.isArray(r.scenes) ? (r.scenes as GameSceneSlot[]) : undefined,
    activeSceneId: typeof r.activeSceneId === 'string' ? r.activeSceneId : undefined,
    prefabs: Array.isArray(r.prefabs) ? (r.prefabs as PrefabDef[]) : undefined,
    session: normalizeSession(r.session),
  };
}

/* ---------------- Jerarquía, geometría y portapapeles ---------------- */

export function collectSubtree(nodes: SceneNode[], rootId: string): SceneNode[] {
  const root = nodes.find((n) => n.id === rootId);
  if (!root) return [];
  const out: SceneNode[] = [];
  const visit = (node: SceneNode) => {
    out.push(node);
    for (const child of nodes) if (child.parentId === node.id) visit(child);
  };
  visit(root);
  return out;
}

export function isDescendantId(nodes: SceneNode[], ancestorId: string, candidateId: string): boolean {
  let cur = nodes.find((n) => n.id === candidateId);
  let guard = 0;
  while (cur && guard++ < 10000) {
    if (cur.parentId === ancestorId) return true;
    cur = nodes.find((n) => n.id === cur?.parentId);
  }
  return false;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export function localMatrix(n: Pick<SceneNode, 'position' | 'rotation' | 'scale'>): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(n.rotation.x * DEG, n.rotation.y * DEG, n.rotation.z * DEG, 'XYZ'));
  return new THREE.Matrix4().compose(
    new THREE.Vector3(n.position.x, n.position.y, n.position.z),
    q,
    new THREE.Vector3(n.scale.x || 1e-4, n.scale.y || 1e-4, n.scale.z || 1e-4),
  );
}

export function worldMatrixOf(nodes: SceneNode[], id: string): THREE.Matrix4 {
  const chain: SceneNode[] = [];
  let cur = nodes.find((n) => n.id === id) ?? null;
  let guard = 0;
  while (cur && guard++ < 10000) {
    chain.push(cur);
    cur = cur.parentId ? (nodes.find((n) => n.id === cur?.parentId) ?? null) : null;
  }
  const m = new THREE.Matrix4();
  for (let i = chain.length - 1; i >= 0; i--) m.multiply(localMatrix(chain[i]));
  return m;
}

export function matrixToTransform(m: THREE.Matrix4): TransformState {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  m.decompose(p, q, s);
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  return {
    position: { x: r4(p.x), y: r4(p.y), z: r4(p.z) },
    rotation: { x: r3(e.x * RAD), y: r3(e.y * RAD), z: r3(e.z * RAD) },
    scale: { x: r4(s.x), y: r4(s.y), z: r4(s.z) },
  };
}

export function worldPoseOf(nodes: SceneNode[], id: string): TransformState | null {
  if (!nodes.some((n) => n.id === id)) return null;
  return matrixToTransform(worldMatrixOf(nodes, id));
}

function poseMatrix(tr: TransformState): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(tr.position.x, tr.position.y, tr.position.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(tr.rotation.x * DEG, tr.rotation.y * DEG, tr.rotation.z * DEG, 'XYZ')),
    new THREE.Vector3(tr.scale.x || 1e-4, tr.scale.y || 1e-4, tr.scale.z || 1e-4),
  );
}

/** Convierte una pose mundial en la pose local del nodo respecto de su padre actual. */
export function localPoseFromWorld(nodes: SceneNode[], id: string, world: TransformState): TransformState {
  const node = nodes.find((n) => n.id === id);
  if (!node || !node.parentId || !nodes.some((n) => n.id === node.parentId)) {
    return { position: { ...world.position }, rotation: { ...world.rotation }, scale: { ...world.scale } };
  }
  const parentWorld = worldMatrixOf(nodes, node.parentId);
  return matrixToTransform(parentWorld.clone().invert().multiply(poseMatrix(world)));
}

/** Aplica poses mundiales (p. ej. desde Rapier) a los nodos respetando la jerarquía. */
export function applyWorldPoses(nodes: SceneNode[], poses: { id: string; position: Vec3; rotation: Vec3 }[]): SceneNode[] {
  if (!poses.length) return nodes;
  const map = new Map(poses.map((p) => [p.id, p]));
  let changed = false;
  const next = nodes.map((n) => {
    const pose = map.get(n.id);
    if (!pose) return n;
    const tr: TransformState = { position: pose.position, rotation: pose.rotation, scale: n.scale };
    const local = n.parentId ? localPoseFromWorld(nodes, n.id, { ...tr, scale: worldPoseOf(nodes, n.id)?.scale ?? n.scale }) : tr;
    const p = {
      x: Math.round(local.position.x * 10000) / 10000,
      y: Math.round(local.position.y * 10000) / 10000,
      z: Math.round(local.position.z * 10000) / 10000,
    };
    const r = {
      x: Math.round(local.rotation.x * 1000) / 1000,
      y: Math.round(local.rotation.y * 1000) / 1000,
      z: Math.round(local.rotation.z * 1000) / 1000,
    };
    if (Math.abs(p.x - n.position.x) < 1e-5 && Math.abs(p.y - n.position.y) < 1e-5 && Math.abs(p.z - n.position.z) < 1e-5
      && Math.abs(r.x - n.rotation.x) < 1e-4 && Math.abs(r.y - n.rotation.y) < 1e-4 && Math.abs(r.z - n.rotation.z) < 1e-4) return n;
    changed = true;
    return { ...n, position: p, rotation: r };
  });
  return changed ? next : nodes;
}

/** Cambia el padre de un nodo conservando su transformación mundial. Devuelve null si no es válido. */
export function reparentNode(nodes: SceneNode[], id: string, newParentId: string | null): SceneNode[] | null {
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;
  if (newParentId === id) return null;
  if (newParentId !== null) {
    if (!nodes.some((n) => n.id === newParentId)) return null;
    if (isDescendantId(nodes, id, newParentId)) return null;
  }
  if (node.parentId === newParentId) return null;
  const oldWorld = worldMatrixOf(nodes, id);
  const parentWorld = newParentId ? worldMatrixOf(nodes, newParentId) : new THREE.Matrix4();
  const local = parentWorld.clone().invert().multiply(oldWorld);
  const tr = matrixToTransform(local);
  return nodes.map((n) => (n.id === id ? { ...n, parentId: newParentId, position: tr.position, rotation: tr.rotation, scale: tr.scale } : n));
}

export interface ClipboardPayload {
  nodes: SceneNode[];
  keyframes: Keyframe[];
  /** Pose mundial del nodo raíz en el momento de copiar. */
  rootWorld: TransformState;
}

/** Copia un subárbol (nodos + keyframes) listo para pegar en otro lugar o proyecto. */
export function makeClipboard(doc: ProjectDoc, rootId: string): ClipboardPayload | null {
  const subtree = collectSubtree(doc.nodes, rootId);
  if (!subtree.length) return null;
  const rootWorld = worldPoseOf(doc.nodes, rootId)!;
  const ids = new Set(subtree.map((n) => n.id));
  const nodes = subtree.map((n, idx) => (
    idx === 0
      ? { ...n, parentId: null, position: { ...rootWorld.position }, rotation: { ...rootWorld.rotation }, scale: { ...rootWorld.scale } }
      : { ...n, position: { ...n.position }, rotation: { ...n.rotation }, scale: { ...n.scale } }
  ));
  const keyframes = doc.keyframes
    .filter((k) => ids.has(k.nodeId))
    .map((k) => ({ ...k, transform: { position: { ...k.transform.position }, rotation: { ...k.transform.rotation }, scale: { ...k.transform.scale } } }));
  return { nodes, keyframes, rootWorld };
}

/** Pega un portapapeles bajo `parentId` (null = raíz), con desplazamiento local opcional. */
export function pasteClipboard(
  doc: ProjectDoc,
  payload: ClipboardPayload,
  parentId: string | null,
  offset: Vec3 | null,
): { doc: ProjectDoc; newRootId: string } | null {
  const rootSrc = payload.nodes[0];
  if (!rootSrc) return null;
  if (parentId !== null && !doc.nodes.some((n) => n.id === parentId)) parentId = null;

  const idMap = new Map<string, string>();
  for (const n of payload.nodes) idMap.set(n.id, uid('node'));

  const nodesAcc = [...doc.nodes];
  let newRootId = '';
  for (const src of payload.nodes) {
    const id = idMap.get(src.id)!;
    const isRoot = src.id === rootSrc.id;
    let clone: SceneNode = {
      ...src,
      id,
      parentId: isRoot ? parentId : (src.parentId ? idMap.get(src.parentId) ?? null : null),
      position: { ...src.position }, rotation: { ...src.rotation }, scale: { ...src.scale },
      ...(src.params ? { params: { ...src.params } } : {}),
    };
    if (isRoot) {
      const parentWorld = parentId ? worldMatrixOf(doc.nodes, parentId) : new THREE.Matrix4();
      const rootM = new THREE.Matrix4().compose(
        new THREE.Vector3(payload.rootWorld.position.x, payload.rootWorld.position.y, payload.rootWorld.position.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(payload.rootWorld.rotation.x * DEG, payload.rootWorld.rotation.y * DEG, payload.rootWorld.rotation.z * DEG, 'XYZ')),
        new THREE.Vector3(payload.rootWorld.scale.x || 1e-4, payload.rootWorld.scale.y || 1e-4, payload.rootWorld.scale.z || 1e-4),
      );
      const tr = matrixToTransform(parentWorld.clone().invert().multiply(rootM));
      clone.position = tr.position;
      clone.rotation = tr.rotation;
      clone.scale = tr.scale;
      if (offset) {
        clone.position = {
          x: Math.round((clone.position.x + offset.x) * 10000) / 10000,
          y: Math.round((clone.position.y + offset.y) * 10000) / 10000,
          z: Math.round((clone.position.z + offset.z) * 10000) / 10000,
        };
      }
      newRootId = id;
    }
    clone.name = uniqueNodeName(nodesAcc, src.name);
    nodesAcc.push(clone);
  }
  const keyframes = payload.keyframes.map((k) => ({
    id: uid('kf'),
    nodeId: idMap.get(k.nodeId) ?? k.nodeId,
    time: k.time,
    transform: { position: { ...k.transform.position }, rotation: { ...k.transform.rotation }, scale: { ...k.transform.scale } },
  }));
  return {
    doc: { ...doc, nodes: nodesAcc, keyframes: [...doc.keyframes, ...keyframes] },
    newRootId,
  };
}

/** Elimina uno o varios subárboles y sus keyframes. */
export function deleteSubtrees(doc: ProjectDoc, rootIds: string[]): { doc: ProjectDoc; removedIds: Set<string> } {
  const removed = new Set<string>();
  for (const rootId of rootIds) for (const n of collectSubtree(doc.nodes, rootId)) removed.add(n.id);
  if (!removed.size) return { doc, removedIds: removed };
  return {
    doc: {
      ...doc,
      nodes: doc.nodes.filter((n) => !removed.has(n.id)),
      keyframes: doc.keyframes.filter((k) => !removed.has(k.nodeId)),
    },
    removedIds: removed,
  };
}
