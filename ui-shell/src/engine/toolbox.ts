import type { PrimitiveType, SceneNode, Vec3 } from '../types';
import { createPrimitiveNode, uniqueNodeName, v3 } from './project';
import { defaultParams, localBounds } from './geometry';

/* ============================================================================
 * Catálogo de la Caja de herramientas tipo Roblox (Toolbox):
 * permite colocar o esparcir (scatter) pasto realista, árboles, arbustos,
 * rocas, agua, bloques constructivos y punto de aparición directamente sobre
 * el terreno sin borrar el resto de la escena.
 * ========================================================================== */

export type ToolboxCategory = 'naturaleza' | 'terreno' | 'bloques' | 'juego';

export interface ToolboxItemDef {
  id: string;
  label: string;
  desc: string;
  category: ToolboxCategory;
  primitive: Exclude<PrimitiveType, 'model'>;
  color: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  /** Parámetros por defecto sobrescritos. */
  params?: Record<string, number>;
  /** Si true, activa `biomeEnabled` al colocarse. */
  biome?: boolean;
  /** Si true, se activa física estática por defecto para caminar sobre ello. */
  solidStatic?: boolean;
  /** Tag asignado al nodo. */
  tag?: string;
  layer?: string;
  /** Acepta pincel scatter (colocar varias copias con separación aleatoria). */
  scatterable?: boolean;
  /** Escala mínima y máxima al usar scatter. */
  scatterScale?: [number, number];
}

export const TOOLBOX_CATEGORIES: { id: ToolboxCategory; label: string }[] = [
  { id: 'naturaleza', label: 'Naturaleza' },
  { id: 'terreno', label: 'Terreno' },
  { id: 'bloques', label: 'Bloques' },
  { id: 'juego', label: 'Juego' },
];

export const TOOLBOX_ITEMS: ToolboxItemDef[] = [
  /* Naturaleza (sin árboles procedurales; usa tus propios modelos en Modelos de comunidad) */
  {
    id: 'grass-patch', label: 'Pasto realista', desc: 'Parche de briznas instanciadas con viento y LOD.',
    category: 'naturaleza', primitive: 'grass', color: '#5fa83a', roughness: 0.9,
    params: { radius: 6, count: 900, bladeHeight: 0.45, seed: 1 },
    tag: 'Entorno', layer: 'Escenario', scatterable: true, scatterScale: [0.8, 1.3],
  },
  {
    id: 'grass-dense', label: 'Pradera densa', desc: 'Parche amplio de pasto alto para mundos abiertos.',
    category: 'naturaleza', primitive: 'grass', color: '#4d9633', roughness: 0.92,
    params: { radius: 11, count: 2200, bladeHeight: 0.58, seed: 7 },
    tag: 'Entorno', layer: 'Escenario', scatterable: false,
  },
  {
    id: 'rock', label: 'Roca natural', desc: 'Roca facetada orgánica con relieve.',
    category: 'naturaleza', primitive: 'rock', color: '#7d838c', roughness: 0.96,
    params: { radius: 0.85, seed: 3 },
    solidStatic: true, tag: 'Entorno', layer: 'Escenario', scatterable: true, scatterScale: [0.55, 1.65],
  },

  /* Terreno y agua */
  {
    id: 'terrain-biome-meadow', label: 'Pradera bioma', desc: 'Relieve suave coloreado por altura y pendiente.',
    category: 'terreno', primitive: 'terrain', color: '#6ca34e', roughness: 0.95, biome: true,
    params: { size: 52, height: 3.2, segments: 64, seed: 5, frequency: 1.15 },
    solidStatic: true, tag: 'Entorno', layer: 'Terreno',
  },
  {
    id: 'terrain-biome-mountain', label: 'Montaña bioma', desc: 'Picos con arena, pasto, roca y nieve automática.',
    category: 'terreno', primitive: 'terrain', color: '#8a9488', roughness: 0.92, biome: true,
    params: { size: 78, height: 14, segments: 80, seed: 21, frequency: 1.65 },
    solidStatic: true, tag: 'Entorno', layer: 'Terreno',
  },
  {
    id: 'water-lake', label: 'Lámina de agua', desc: 'Agua translúcida para lagos, ríos o costas.',
    category: 'terreno', primitive: 'water', color: '#1e88b8', roughness: 0.08, metalness: 0.3, opacity: 0.72,
    params: { width: 24, depth: 24 },
    tag: 'Entorno', layer: 'Escenario',
  },

  /* Bloques constructivos tipo Roblox */
  {
    id: 'block-floor', label: 'Plataforma', desc: 'Suelo sólido modular para escenarios.',
    category: 'bloques', primitive: 'box', color: '#64748b', roughness: 0.85,
    params: { width: 6, height: 0.4, depth: 6 },
    solidStatic: true, tag: 'Arquitectura', layer: 'Estructuras',
  },
  {
    id: 'block-wall', label: 'Muro', desc: 'Pared modular con colisión estática.',
    category: 'bloques', primitive: 'box', color: '#94a3b8', roughness: 0.82,
    params: { width: 5, height: 3, depth: 0.35 },
    solidStatic: true, tag: 'Arquitectura', layer: 'Estructuras',
  },
  {
    id: 'block-ramp', label: 'Rampa / cuña', desc: 'Cuña escalable para parkour o techos.',
    category: 'bloques', primitive: 'wedge', color: '#c28b5a', roughness: 0.78,
    params: { width: 3.5, height: 1.8, depth: 2.5 },
    solidStatic: true, tag: 'Arquitectura', layer: 'Estructuras',
  },
  {
    id: 'block-pillar', label: 'Pilar', desc: 'Columna cilíndrica de soporte.',
    category: 'bloques', primitive: 'cylinder', color: '#cbd5e1', roughness: 0.7,
    params: { radiusTop: 0.4, radiusBottom: 0.45, height: 3.6, radialSegments: 16 },
    solidStatic: true, tag: 'Arquitectura', layer: 'Estructuras',
  },
  {
    id: 'block-arch', label: 'Tubo / arco', desc: 'Sección hueca para túneles o tuberías.',
    category: 'bloques', primitive: 'tube', color: '#7c8aa0', roughness: 0.55, metalness: 0.35,
    params: { radius: 1.3, thickness: 0.25, height: 2.2, radialSegments: 24 },
    solidStatic: true, tag: 'Arquitectura', layer: 'Estructuras',
  },

  /* Juego */
  {
    id: 'spawn-point', label: 'Spawn jugador', desc: 'Punto inicial del jugador al entrar a Play Mode.',
    category: 'juego', primitive: 'spawn', color: '#38bdf8', roughness: 0.35, metalness: 0.45,
    params: { radius: 0.85 },
    tag: 'Spawn', layer: 'Escenario',
  },
  {
    id: 'phys-crate', label: 'Caja de cartón', desc: 'Caja de cartón corrugado con físicas activas lista para empujar.',
    category: 'juego', primitive: 'box', color: '#c99f6e', roughness: 0.9,
    params: { width: 1, height: 1, depth: 1 },
    tag: 'Física', layer: 'Física',
  },
];

/** Crea un SceneNode a partir de un ítem del Toolbox colocado en `worldPos`. */
export function buildToolboxNode(
  existingNodes: SceneNode[],
  item: ToolboxItemDef,
  worldPos: Vec3,
  materialId: string | null,
  scaleFactor = 1,
  rotationY = 0,
): SceneNode {
  const node = createPrimitiveNode(existingNodes, item.primitive, materialId);
  node.name = uniqueNodeName(existingNodes, item.label);
  node.params = { ...defaultParams(item.primitive), ...(item.params ?? {}) };
  if (item.primitive === 'rock') {
    node.params.seed = Math.floor(Math.random() * 9999) + 1;
  }
  if (item.primitive === 'grass') {
    node.params.seed = Math.floor(Math.random() * 9999) + 1;
  }
  if (item.biome) node.biomeEnabled = true;
  if (item.tag) node.tag = item.tag;
  if (item.layer) node.layer = item.layer;
  node.scale = v3(scaleFactor, scaleFactor, scaleFactor);
  node.rotation = v3(0, Math.round(rotationY), 0);

  // Apoya la base del objeto sobre `worldPos.y`
  let offsetY = 0;
  if (item.primitive === 'box' || item.primitive === 'wedge' || item.primitive === 'cylinder' || item.primitive === 'tube' || item.primitive === 'rock') {
    const b = localBounds(node);
    if (b) offsetY = -b.min.y * scaleFactor;
  }
  node.position = v3(
    Math.round(worldPos.x * 1000) / 1000,
    Math.round((worldPos.y + offsetY) * 1000) / 1000,
    Math.round(worldPos.z * 1000) / 1000,
  );

  if (item.solidStatic) {
    node.physicsEnabled = true;
    node.physicsType = 'Estática';
    node.collisionShape = item.primitive === 'terrain' ? 'Malla (trimesh)' : 'Caja';
  } else if (item.id === 'phys-crate') {
    node.physicsEnabled = true;
    node.physicsType = 'Dinámica';
    node.collisionShape = 'Caja';
    node.mass = 2.0;
    node.restitution = 0.2;
  }
  return node;
}
