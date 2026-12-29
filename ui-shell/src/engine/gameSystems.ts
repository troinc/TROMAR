import type {
  AnimatorStateName, GameEventRule, GameHudConfig, GameSceneSlot, PrefabDef, ProjectDoc, SceneNode, Vec3,
} from '../types';
import { uid } from './assets';
import { collectSubtree, uniqueNodeName } from './project';

/* ============================================================================
 * Sistemas de Juego:
 * - HUD por defecto y Save/Load del jugador (separado del borrador del editor)
 * - IA de NPC con navegación por waypoints y evitación de obstáculos
 * - Máquina de estados de animación (Animator simple)
 * - Prefabs reutilizables (editar una plantilla actualiza sus instancias)
 * - Multi-escena dentro del mismo proyecto
 * ========================================================================== */

export const DEFAULT_GAME_HUD: GameHudConfig = {
  enabled: false,
  title: 'Mi Juego TROMAR',
  startMenuEnabled: false,
  showHealth: false,
  showStamina: false,
  showScore: false,
  showInventory: false,
  showActionButtons: false,
  showControlsHint: false,
  showCrosshair: true,
  victoryScore: 100,
  dialogueText: '',
  attackLabel: 'Atacar',
  grabLabel: 'Agarrar',
  attackColor: '#ea580c',
  grabColor: '#0891b2',
  buttonScale: 1,
  controlsHintText: 'WASD mover · Clic izq. golpear · Clic der. (mantener) agarrar · Doble clic lanzar · V cámara · Esc salir',
  mouseLeftAttack: true,
  mouseRightGrabHold: true,
  doubleClickThrow: true,
  customHudCode: '',
};

export interface PlayerSaveData {
  savedAt: number;
  projectName: string;
  activeSceneId?: string;
  hp: number;
  maxHp: number;
  stamina: number;
  score: number;
  inventory: string[];
  playerPos?: Vec3;
}

const SAVE_PREFIX = 'tromar-player-save:';

export function savePlayerState(projectName: string, data: Omit<PlayerSaveData, 'savedAt' | 'projectName'>): void {
  try {
    const payload: PlayerSaveData = { ...data, savedAt: Date.now(), projectName };
    window.localStorage.setItem(`${SAVE_PREFIX}${projectName}`, JSON.stringify(payload));
  } catch { /* sin almacenamiento */ }
}

export function loadPlayerState(projectName: string): PlayerSaveData | null {
  try {
    const raw = window.localStorage.getItem(`${SAVE_PREFIX}${projectName}`);
    if (!raw) return null;
    return JSON.parse(raw) as PlayerSaveData;
  } catch {
    return null;
  }
}

export function clearPlayerState(projectName: string): void {
  try { window.localStorage.removeItem(`${SAVE_PREFIX}${projectName}`); } catch { /* ignore */ }
}

/* ---------------- NPC Navigation (waypoints + evitación simple) ---------------- */
export function computeNpcStep(
  node: SceneNode,
  curPos: Vec3,
  playerPos: Vec3,
  obstacles: Array<{ x: number; z: number; r: number }>,
  dt: number,
  elapsed: number,
  stateRef: { wpIndex: number },
): { position: Vec3; rotationY: number; animState: AnimatorStateName } {
  const beh = node.npcBehavior ?? 'patrol';
  if (beh === 'idle') {
    return { position: { ...curPos }, rotationY: node.rotation.y, animState: 'idle' };
  }

  let tx = curPos.x;
  let tz = curPos.z;
  let speed = 2.6;

  if (node.waypoints && node.waypoints.length >= 2) {
    const wp = node.waypoints[stateRef.wpIndex % node.waypoints.length];
    const dx = wp.x - curPos.x;
    const dz = wp.z - curPos.z;
    if (Math.hypot(dx, dz) < 0.75) {
      stateRef.wpIndex = (stateRef.wpIndex + 1) % node.waypoints.length;
    }
    const nextWp = node.waypoints[stateRef.wpIndex % node.waypoints.length];
    tx = nextWp.x;
    tz = nextWp.z;
    speed = beh === 'follow' ? 3.8 : 2.8;
  } else if (beh === 'follow') {
    tx = playerPos.x;
    tz = playerPos.z;
    speed = 3.4;
  } else if (beh === 'patrol') {
    tx = node.position.x + Math.sin(elapsed * 0.9) * 3.5;
    tz = node.position.z;
    speed = 2.6;
  } else {
    tx = node.position.x + Math.sin(elapsed * 0.55) * 3.0;
    tz = node.position.z + Math.cos(elapsed * 0.42) * 3.0;
    speed = 2.2;
  }

  let dx = tx - curPos.x;
  let dz = tz - curPos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.25 || (beh === 'follow' && dist < 1.8)) {
    return { position: { ...curPos }, rotationY: node.rotation.y, animState: 'idle' };
  }

  dx /= dist;
  dz /= dist;

  // Evitación de obstáculos (fuerza de repulsión tangencial ligera)
  let avoidX = 0;
  let avoidZ = 0;
  for (const ob of obstacles) {
    const ox = curPos.x - ob.x;
    const oz = curPos.z - ob.z;
    const od = Math.hypot(ox, oz);
    const safe = ob.r + 1.1;
    if (od > 0.01 && od < safe) {
      const push = (safe - od) / safe;
      avoidX += (ox / od) * push * 1.6;
      avoidZ += (oz / od) * push * 1.6;
    }
  }

  let dirX = dx + avoidX;
  let dirZ = dz + avoidZ;
  const len = Math.hypot(dirX, dirZ) || 1;
  dirX /= len;
  dirZ /= len;

  const nx = curPos.x + dirX * speed * dt;
  const nz = curPos.z + dirZ * speed * dt;
  const rotationY = (Math.atan2(dirX, dirZ) * 180) / Math.PI;
  return {
    position: { x: nx, y: curPos.y, z: nz },
    rotationY,
    animState: speed > 3.2 ? 'run' : 'walk',
  };
}

/* ---------------- Prefabs ---------------- */
export function createPrefabFromNode(doc: ProjectDoc, rootId: string, name?: string): PrefabDef | null {
  const sub = collectSubtree(doc.nodes, rootId);
  if (!sub.length) return null;
  const root = sub[0];
  const clonedNodes = sub.map((n) => ({
    ...n,
    parentId: n.id === rootId ? null : n.parentId,
    position: n.id === rootId ? { x: 0, y: 0, z: 0 } : { ...n.position },
    rotation: { ...n.rotation },
    scale: { ...n.scale },
    ...(n.params ? { params: { ...n.params } } : {}),
  }));
  return {
    id: uid('prefab'),
    name: name?.trim() || `Prefab_${root.name}`,
    nodes: clonedNodes,
  };
}

export function instantiatePrefab(doc: ProjectDoc, prefab: PrefabDef, offset: Vec3 = { x: 0, y: 0, z: 0 }): { nodes: SceneNode[]; rootId: string } {
  const idMap = new Map<string, string>();
  for (const n of prefab.nodes) idMap.set(n.id, uid('node'));
  const acc = [...doc.nodes];
  let rootId = '';
  for (let i = 0; i < prefab.nodes.length; i++) {
    const src = prefab.nodes[i];
    const id = idMap.get(src.id)!;
    const isRoot = i === 0;
    const node: SceneNode = {
      ...src,
      id,
      name: uniqueNodeName(acc, src.name),
      parentId: isRoot ? null : (src.parentId ? idMap.get(src.parentId) ?? null : null),
      prefabId: prefab.id,
      position: isRoot
        ? { x: src.position.x + offset.x, y: src.position.y + offset.y, z: src.position.z + offset.z }
        : { ...src.position },
      rotation: { ...src.rotation },
      scale: { ...src.scale },
      ...(src.params ? { params: { ...src.params } } : {}),
    };
    if (isRoot) rootId = id;
    acc.push(node);
  }
  return { nodes: acc, rootId };
}

/** Actualiza las propiedades clave (escala, físicas, material, script, combate, partículas) en todas las instancias de un prefab. */
export function syncPrefabInstances(doc: ProjectDoc, prefabId: string, sourceNodeId: string): ProjectDoc {
  const src = doc.nodes.find((n) => n.id === sourceNodeId);
  if (!src) return doc;
  const nextNodes = doc.nodes.map((n) => {
    if (n.prefabId !== prefabId || n.id === sourceNodeId) return n;
    return {
      ...n,
      scale: { ...src.scale },
      materialId: src.materialId,
      physicsEnabled: src.physicsEnabled,
      physicsType: src.physicsType,
      collisionShape: src.collisionShape,
      mass: src.mass,
      friction: src.friction,
      restitution: src.restitution,
      scriptEnabled: src.scriptEnabled,
      scriptCode: src.scriptCode,
      particles: src.particles ? { ...src.particles } : undefined,
      combat: src.combat ? { ...src.combat } : undefined,
      npcBehavior: src.npcBehavior,
    };
  });
  return { ...doc, nodes: nextNodes };
}

/* ---------------- Multi-escena ---------------- */
export function ensureSceneSlots(doc: ProjectDoc): { scenes: GameSceneSlot[]; activeSceneId: string } {
  if (doc.scenes && doc.scenes.length > 0) {
    const activeId = doc.activeSceneId && doc.scenes.some((s) => s.id === doc.activeSceneId)
      ? doc.activeSceneId
      : doc.scenes[0].id;
    return { scenes: doc.scenes, activeSceneId: activeId };
  }
  const initial: GameSceneSlot = {
    id: 'scene-main',
    name: doc.projectName || 'Nivel_1',
    nodes: doc.nodes,
    keyframes: doc.keyframes,
    world: doc.world,
    render: doc.render,
  };
  return { scenes: [initial], activeSceneId: initial.id };
}

export function createEmptyEventRule(): GameEventRule {
  return {
    id: uid('ev'),
    name: 'Nuevo evento',
    enabled: true,
    trigger: 'touch',
    radius: 2.5,
    action: 'score',
    value: '10',
    amount: 10,
  };
}

/* ---------------- Profiler ---------------- */
export interface ProfilerReport {
  nodes: number;
  meshes: number;
  physicsBodies: number;
  grassPatches: number;
  particles: number;
  audioSources: number;
  estGeometryBytes: number;
  estResourceBytes: number;
  budgetStatus: 'ok' | 'warn' | 'over';
}

export function computeProfilerReport(doc: ProjectDoc): ProfilerReport {
  let meshes = 0;
  let physicsBodies = 0;
  let grassPatches = 0;
  let particles = 0;
  let audioSources = 0;
  let totalVerts = 0;

  for (const n of doc.nodes) {
    if (n.kind === 'mesh') meshes += 1;
    if (n.physicsEnabled && n.visible) physicsBodies += 1;
    if (n.primitive === 'grass') grassPatches += 1;
    if (n.particles?.enabled) particles += 1;
    if (n.audioSource?.enabled) audioSources += 1;
    totalVerts += n.vertices ?? 0;
  }

  const estGeometryBytes = totalVerts * 48; // pos + normal + uv + color aprox
  const estResourceBytes = doc.resources.reduce((s, r) => s + r.bytes, 0);
  const budgetStatus = totalVerts > 350_000 || physicsBodies > 120
    ? 'over'
    : totalVerts > 120_000 || physicsBodies > 50
      ? 'warn'
      : 'ok';

  return {
    nodes: doc.nodes.length,
    meshes,
    physicsBodies,
    grassPatches,
    particles,
    audioSources,
    estGeometryBytes,
    estResourceBytes,
    budgetStatus,
  };
}
