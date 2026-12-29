export interface Vec3 { x: number; y: number; z: number }

export type NodeKind = 'group' | 'mesh' | 'camera' | 'light';
export type PrimitiveType =
  | 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule' | 'terrain'
  | 'icosphere' | 'tube' | 'torusknot' | 'wedge'
  | 'grass' | 'tree_pine' | 'tree_oak' | 'bush' | 'palm' | 'rock' | 'water' | 'spawn'
  | 'model';
export type LightType = 'directional' | 'point' | 'spot';
export type PhysicsType = 'Estática' | 'Dinámica' | 'Cinemática';
export type NpcBehavior = 'idle' | 'patrol' | 'wander' | 'follow';
export type EditSubMode = 'none' | 'vertices' | 'edges' | 'faces';
export type SculptBrush = 'none' | 'raise' | 'lower' | 'smooth' | 'flatten' | 'inflate';
export type ToolboxBrushMode = 'place' | 'scatter' | 'erase';
export type GrassPaintMode = 'none' | 'add' | 'raise' | 'erase';
export type GrabInteractionMode = 'touch' | 'carry';

/** Instancia ligera colocada con la Caja de herramientas (se dibuja en un único InstancedMesh). */
export interface ScatterInstance {
  x: number;
  y: number;
  z: number;
  ry: number;
  s: number;
  tilt?: number;
  hue?: number;
}

/** Sobreescrituras por submalla interna de un modelo importado (GLB/GLTF/OBJ). */
export interface SubmeshOverride {
  visible?: boolean;
  deleted?: boolean;
  physics?: boolean;
  color?: string;
}

/** Pintura 3D por vértice (compactada en base64: 0=nada, 1=física, 2=colisión, 3=ambas). */
export interface VertexPaintData {
  vertexCount: number;
  /** Uint8Array en base64: capa por vértice (0..3). */
  layersB64: string;
  /** Rebote promedio por vértice en 0..255 (base64, opcional). */
  bounceB64?: string;
  /** Fricción promedio por vértice en 0..255 (base64, opcional). */
  frictionB64?: string;
}

/** Especificación de auto-rig real (SkinnedMesh) generada sobre el modelo. */
export interface AutoRigSpec {
  enabled: boolean;
  height: number;
  width: number;
  centerX: number;
  centerZ: number;
  minY: number;
  showHelper?: boolean;
  pose?: 'idle' | 'walk' | 'run' | 'jump' | 'wave' | 'none';
}

export interface SceneNode {
  id: string;
  name: string;
  kind: NodeKind;
  parentId: string | null;
  visible: boolean;
  locked: boolean;
  tag: string;
  layer: string;
  /** Unidades de escena (metros). */
  position: Vec3;
  /** Grados Euler XYZ. */
  rotation: Vec3;
  scale: Vec3;

  /* Malla */
  primitive?: PrimitiveType;
  params?: Record<string, number>;
  modelResourceId?: string;
  vertices?: number;
  polygons?: number;
  uvs?: number;
  materialId?: string;

  /* Terreno por biomas (pasto / tierra / roca / arena / nieve según altura y pendiente) */
  biomeEnabled?: boolean;
  /** Instancias agrupadas para pasto, árboles, rocas o arbustos colocados desde Toolbox. */
  scatterItems?: ScatterInstance[];
  /** Sobreescrituras por submalla interna (para editar piezas dentro de un GLB/OBJ). */
  submeshOverrides?: Record<string, SubmeshOverride>;

  /* Cámara */
  fov?: number;
  near?: number;
  far?: number;

  /* Luz */
  lightType?: LightType;
  color?: string;
  intensity?: number;
  distance?: number;
  angle?: number;
  penumbra?: number;
  castShadow?: boolean;

  /* Físicas (Rapier) */
  physicsEnabled: boolean;
  physicsType: PhysicsType;
  collisionShape: string;
  mass: number;
  friction: number;
  restitution: number;
  /** Zonas pintadas en 3D (punto local + normal local + capa física/colisión). */
  paintedZones?: PaintedZone[];
  /** Pintura 3D real por vértice/color (como escaner_v89.html). */
  vertexPaint?: VertexPaintData;

  /* Scripting (Play Mode) */
  scriptEnabled?: boolean;
  scriptCode?: string;

  /* Rig / Animaciones esqueléticas / Roles de juego */
  /** Activa huesos/piel embebidos del modelo (reproduce animaciones del GLB). */
  rigEnabled?: boolean;
  /** Clip esquelético seleccionado del GLB ('*' = todos, '' = primero). */
  activeClip?: string;
  /** Velocidad de reproducción de clips esqueléticos. */
  clipSpeed?: number;
  /** Auto-rig con SkinnedMesh real y pesos automáticos. */
  autoRig?: AutoRigSpec;
  /** Comportamiento simple si la etiqueta es NPC en Play Mode. */
  npcBehavior?: NpcBehavior;
  /** Waypoints editables para navegación de NPCs. */
  waypoints?: Vec3[];
  /** Prefab de origen (si se creó desde una plantilla reutilizable). */
  prefabId?: string;
  /** Emisor de partículas VFX adjunto al nodo. */
  particles?: ParticleEmitterSpec;
  /** Fuente de audio 3D espacial adjunta al nodo. */
  audioSource?: AudioSourceSpec;
  /** Estadísticas de combate / gameplay del objeto. */
  combat?: CombatStats;
  /** Máquina de estados de animación (Idle/Walk/Run/Jump/Attack/Hurt/Die). */
  animator?: AnimatorStateSpec;
}

export type ParticlePreset = 'sparks' | 'dust' | 'splash' | 'smoke' | 'fire' | 'rain' | 'snow';

export interface ParticleEmitterSpec {
  enabled: boolean;
  preset: ParticlePreset;
  count: number;
  rate: number;
  size: number;
  speed: number;
  spread: number;
  color: string;
}

export interface AudioSourceSpec {
  enabled: boolean;
  resourceId: string | null;
  volume: number;
  pitch: number;
  loop: boolean;
  autoplay: boolean;
  maxDistance: number;
  triggerOn?: 'none' | 'attack' | 'touch' | 'enter';
}

export interface AudioMixerSettings {
  master: number;
  music: number;
  sfx: number;
  ambient: number;
  muted?: boolean;
}

export interface CombatStats {
  hp: number;
  maxHp: number;
  stamina?: number;
  maxStamina?: number;
  damage?: number;
  scoreValue?: number;
  collectible?: boolean;
  itemName?: string;
}

export type AnimatorStateName = 'idle' | 'walk' | 'run' | 'jump' | 'attack' | 'hurt' | 'die';

export interface AnimatorStateSpec {
  enabled: boolean;
  state: AnimatorStateName;
  clips: Partial<Record<AnimatorStateName, string>>;
}

export type EventTriggerType = 'enter' | 'touch' | 'attack' | 'hit';
export type EventActionType = 'sound' | 'animate' | 'damage' | 'heal' | 'score' | 'scene' | 'dialogue' | 'push' | 'spawn' | 'script';

export interface GameEventRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: EventTriggerType;
  sourceNodeId?: string;
  targetTag?: string;
  radius: number;
  action: EventActionType;
  value?: string;
  amount?: number;
}

export interface GameHudConfig {
  enabled: boolean;
  title: string;
  startMenuEnabled: boolean;
  showHealth: boolean;
  showStamina: boolean;
  showScore: boolean;
  showInventory: boolean;
  showActionButtons?: boolean;
  showControlsHint?: boolean;
  showCrosshair?: boolean;
  victoryScore: number;
  dialogueText?: string;
  /* Personalización visual y de controles */
  attackLabel?: string;
  grabLabel?: string;
  attackColor?: string;
  grabColor?: string;
  buttonScale?: number;
  controlsHintText?: string;
  mouseLeftAttack?: boolean;
  mouseRightGrabHold?: boolean;
  doubleClickThrow?: boolean;
  /** Código JS opcional que personaliza acciones del HUD/controles en Play Mode. */
  customHudCode?: string;
}

export interface GameSceneSlot {
  id: string;
  name: string;
  nodes: SceneNode[];
  keyframes: Keyframe[];
  world?: WorldSettings;
  render?: RenderSettings;
}

export interface PrefabDef {
  id: string;
  name: string;
  nodes: SceneNode[];
}

/** Capa de pintura física: excluir (sin física), solo física (masa/rebote), solo colisión o ambas. */
export type PaintLayer = 'none' | 'physics' | 'collision' | 'both';

export interface PaintedZone {
  /** Coordenadas locales del nodo (mismo espacio que la geometría). */
  x: number;
  y: number;
  z: number;
  /** Normal local de la superficie (orienta la mancha 3D). */
  nx?: number;
  ny?: number;
  nz?: number;
  /** Radio local de la mancha. */
  r?: number;
  layer?: PaintLayer;
  /** Rebote propio de la zona (0..1). */
  bounce?: number;
  /** Fricción propia de la zona (0..1). */
  friction?: number;
}

export type SurfaceType = 'cardboard' | 'metal' | 'wood' | 'rubber' | 'stone' | 'ceramic';

export interface MaterialDef {
  id: string;
  name: string;
  color: string;
  metalness: number;
  roughness: number;
  opacity: number;
  emissive: string;
  emissiveIntensity: number;
  mapResourceId: string | null;
  normalMapResourceId: string | null;
  roughnessMapResourceId?: string | null;
  metalnessMapResourceId?: string | null;
  aoMapResourceId?: string | null;
  displacementMapResourceId?: string | null;
  displacementScale?: number;
  tilingX?: number;
  tilingY?: number;
  triplanar?: boolean;
  /** Textura PBR procedural automática o personalizada. */
  proceduralTex?: 'none' | 'cardboard' | 'wood' | 'plaster' | 'concrete' | 'stone' | 'metal' | 'rubber' | 'ceramic';
  /** Tipo de superficie física (define sonido, deformación y si hay chispas al golpear). */
  surfaceType?: SurfaceType;
}

export type ResourceCategory = 'Modelos' | 'Texturas' | 'Audio' | 'Materiales';

export interface ResourceItem {
  id: string;
  name: string;
  category: 'Modelos' | 'Texturas' | 'Audio';
  ext: string;
  bytes: number;
  mime: string;
  data: Uint8Array;
  meta?: { vertices: number; polygons: number; meshes?: number; uvs?: number; width?: number; height?: number; durationSec?: number };
}

export interface TransformState {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

export interface Keyframe {
  id: string;
  nodeId: string;
  time: number;
  transform: TransformState;
}

export type ToneMappingMode = 'ACESFilmic' | 'Reinhard' | 'Linear' | 'None';

export type QualityPresetId = 'low' | 'medium' | 'high' | 'ultra';

export interface RenderSettings {
  background: string;
  useCustomBg: boolean;
  exposure: number;
  toneMapping: ToneMappingMode;
  shadows: boolean;
  iblEnabled: boolean;
  hemiIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  fogEnabled: boolean;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  fpsUncapped?: boolean;
  renderScale?: number;
  /** Calidad adaptativa automática según el dispositivo (calculador de dispositivo). */
  autoQuality?: boolean;
  /** Preset global de render y post-procesado. */
  qualityPreset?: QualityPresetId;
  bloomEnabled?: boolean;
  bloomStrength?: number;
  vignetteEnabled?: boolean;
  vignetteStrength?: number;
  contrast?: number;
  saturation?: number;
  warmth?: number;
  ssaoEnabled?: boolean;
  planarReflections?: boolean;
}

/* ---------------- Mundo: cielo, atmósfera, nubes, sol ---------------- */
export type SkyPresetId = 'studio' | 'clear' | 'noon' | 'sunset' | 'dawn' | 'night' | 'overcast' | 'pastoral';
export type CloudPresetId = 'none' | 'sparse' | 'fluffy' | 'dense' | 'dramatic';
export type TerrainPresetId = 'meadow' | 'hills' | 'mountains' | 'dunes' | 'island';

export interface WorldSettings {
  /** Cielo procedural (esfera shader). 'studio' = fondo de editor/estudio sin domo. */
  skyPreset: SkyPresetId;
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  /** Sol procedural (luz direccional + disco en el shader). */
  sunEnabled: boolean;
  sunAzimuth: number;
  sunElevation: number;
  sunColor: string;
  sunIntensity: number;
  sunSize: number;
  /** Estrellas nocturnas (0..1). */
  stars: number;
  /** Nubes procedurales en el shader del cielo. */
  cloudsEnabled: boolean;
  cloudCoverage: number;
  cloudDensity: number;
  cloudSpeed: number;
  cloudColor: string;
  cloudShadow: string;
  cloudScale: number;
  /** Bruma en el horizonte (0..1). */
  horizonHaze: number;
  /** Rayos de sol / dispersión atmosférica (0..1). */
  sunShafts?: number;
  atmosphereScatter?: number;
  /** Intensidad de reflejos de cielo/sol sobre agua, charcos y PBR (0..2). */
  reflectionStrength?: number;
  /** Cantidad de charcos reflectantes en terrenos (0..1). */
  puddleAmount?: number;
  /** Viento físico para pasto y vegetación. */
  windDirection?: number;
  windStrength?: number;
  windSpeed?: number;
  windGusts?: number;
  /** Ciclo día/noche animado. */
  dayNightEnabled?: boolean;
  timeOfDay?: number;
  dayNightSpeed?: number;
  /** Nombre del último preset aplicado (informativo). */
  preset?: string;
}

/** Estado de sesión unificado en el mismo borrador (físicas, vista, sección e intro). */
export interface EditorSessionState {
  gravity?: number;
  ground?: boolean;
  workspace?: Workspace;
  viewMode?: ViewMode;
  playhead?: number;
  introEnabled?: boolean;
  introDuration?: number;
}

export interface ProjectDoc {
  version: 1;
  projectName: string;
  nodes: SceneNode[];
  materials: MaterialDef[];
  resources: ResourceItem[];
  keyframes: Keyframe[];
  render?: RenderSettings;
  /** Mundo / entorno: cielo, sol, nubes y atmósfera. */
  world?: WorldSettings;
  /** Roles personalizados creados por el usuario para los objetos de la escena. */
  customRoles?: string[];
  /** Mezclador global de audio (música, sfx, ambiente). */
  audioMixer?: AudioMixerSettings;
  /** Lógica visual sin código (triggers / eventos). */
  events?: GameEventRule[];
  /** Configuración de HUD / menús de Play Mode. */
  hud?: GameHudConfig;
  /** Escenas adicionales dentro del mismo proyecto. */
  scenes?: GameSceneSlot[];
  activeSceneId?: string;
  /** Plantillas Prefab reutilizables. */
  prefabs?: PrefabDef[];
  /** Estado de sesión guardado dentro del único borrador del proyecto. */
  session?: EditorSessionState;
}

export type Workspace = 'Escena' | 'Modelado 3D' | 'Materiales' | 'Animación' | 'Físicas' | 'Toolbox' | 'Mundo' | 'Juego' | 'Exportar';
export type UiMode = 'easy' | 'medium' | 'detailed';
export type GizmoTool = 'select' | 'move' | 'rotate' | 'scale';
export type ViewMode = 'Sólido' | 'Alámbrico' | 'Renderizado';
export type Projection = 'Perspectiva' | 'Ortográfica';
export type TransformSpace = 'Local' | 'Mundo';
export type BottomTab = 'timeline' | 'console' | 'curves' | 'files';
export type ConsoleLevel = 'info' | 'warn' | 'error';

export interface ConsoleEntry { id: number; level: ConsoleLevel; text: string; time: string }
export interface Toast { id: number; text: string; tone: 'default' | 'success' | 'warn' | 'error' }

export type PanelKey = 'left' | 'right' | 'bottom';
export type InfoModal = 'about' | 'shortcuts' | null;

export interface RenderStats {
  fps: number;
  ms: number;
  calls: number;
  triangles: number;
  /** Escala adaptativa aplicada por el motor (1 = sin reducción). */
  autoScale?: number;
  /** Relación de píxeles efectiva (DPR × escala). */
  pixelRatio?: number;
  /** Calidad efectiva: baja / media / alta. */
  tier?: string;
}

export interface FileNode {
  name: string;
  type: 'folder' | 'file';
  size?: number;
  children?: FileNode[];
}
