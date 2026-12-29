import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  EditSubMode, GizmoTool, MaterialDef, NodeKind, PaintLayer, ProjectDoc, RenderSettings, RenderStats, SceneNode, SculptBrush, TransformSpace, TransformState, Vec3, ViewMode, Projection, WorldSettings,
} from '../types';
import { cloneModelObject, loadModelObject, loadTextureFromBytes, type RiggedObject } from './assets';
import { buildGeometry, geometrySignature } from './geometry';
import { applyStandardMaterial, createDefaultMaterial, makeStandardMaterial } from './materials';
import { DEFAULT_RENDER_SETTINGS } from './project';
import { detectDeviceProfile, type DeviceLimits, type DeviceProfile } from './device';
import { normalizeWorldSettings, sunDirection } from './world';
import { buildGrassMesh, buildToolboxPropGroup, type GrassUniforms } from './grass';
import { applyBiomeVertexColors, buildTerrainPuddles } from './terrainShader';
import { applySculptBrush } from './meshOps';
import { applyAutoRigPose, attachAutoRig, type AutoRigRuntime } from './rig';
import { PostFxPipeline } from './postfx';
import { buildEmitterPoints, ParticleBurstManager, stepEmitterPoints } from './particles';
import { getProceduralTexture, inferProceduralTex, inferSurfaceType } from './proceduralTextures';
import { computeDeformationForSurface, MetalSparkManager } from './impactSystem';
import type { ParticlePreset, SurfaceType } from '../types';
import {
  applyVertexPaintColors, decodeVertexPaint, encodeVertexPaint, layerToCode, PAINT_CODE_NONE, paintVerticesSphere, syncDeepPaintOverlay, type PaintUndoItem, type VertexPaintBuffers,
} from './vertexPaint';

export interface HardwareInfo {
  gpu: string;
  cpuCores: number;
  memoryGb: number | null;
  webgl2: boolean;
}

/** Punto de pintura 3D devuelto por el motor: coordenadas locales + normal + radio sugerido. */
export interface PaintHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  r: number;
  vertexPaint?: import('../types').VertexPaintData;
}

export interface SubmeshInfo {
  key: string;
  name: string;
  vertices: number;
  triangles: number;
  visible: boolean;
}

export interface SculptOptions {
  brush: SculptBrush;
  radius: number;
  strength: number;
  symmetryX: boolean;
  targetId: string;
}

export type PaintCallback = (nodeId: string, hit: PaintHit) => void;
export type ToolboxHitCallback = (worldPos: Vec3, normal: Vec3) => void;

/* ---------------- Shader del domo de cielo procedural ---------------- */
const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */`
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunSize;
uniform float uSunOn;
uniform float uStars;
uniform float uClouds;
uniform float uCoverage;
uniform float uDensity;
uniform float uCloudScale;
uniform vec3 uCloudColor;
uniform vec3 uCloudShadow;
uniform float uTime;
uniform float uHaze;
uniform float uCloudOct;
uniform float uSunShafts;
uniform float uScatter;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float hash31(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float cloudFbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    float on = step(float(i) + 0.5, uCloudOct);
    sum += vnoise(p) * amp * on;
    p = p * 2.03 + vec2(17.3, 9.1);
    amp *= 0.5;
  }
  return sum;
}

void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;
  vec3 col;
  if (y >= 0.0) {
    float t = pow(clamp(y, 0.0, 1.0), 0.55);
    col = mix(uHorizon, uTop, t);
  } else {
    float t = pow(clamp(-y, 0.0, 1.0), 0.5);
    col = mix(uHorizon, uBottom, t);
  }

  // Estrellas titilantes
  if (uStars > 0.001 && y > 0.0) {
    vec3 cell = floor(dir * 150.0);
    float h = hash31(cell);
    float star = pow(h, 34.0) * 9.0;
    float tw = 0.65 + 0.35 * sin(uTime * 2.2 + h * 140.0);
    col += vec3(0.85, 0.9, 1.0) * star * tw * uStars * smoothstep(0.02, 0.22, y);
  }

  // Sol / luna + dispersión atmosférica (Mie) + rayos de sol dinámicos según altura del sol
  vec3 sunD = normalize(uSunDir);
  float sunElev = clamp(sunD.y, -0.2, 1.0);
  float sunsetFactor = clamp(1.0 - sunElev * 2.2, 0.0, 1.0);
  float sd = max(dot(dir, sunD), 0.0);
  float disc = smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.55, sd);
  float glow = pow(sd, 360.0) * 0.72 + pow(sd, 22.0) * (0.28 + 0.35 * uScatter) + pow(sd, 4.5) * (0.12 + 0.26 * sunsetFactor * uScatter);
  // Rayos crepusculares (god-rays radiales) desde la posición del sol
  float rayAng = atan(dir.y - sunD.y, (dir.x - sunD.x) + 0.0001);
  float shafts = (pow(max(0.0, sin(rayAng * 9.0 + uTime * 0.06)), 4.0) * 0.55
                + pow(max(0.0, cos(rayAng * 5.0 - uTime * 0.04)), 3.0) * 0.45);
  float shaftMask = pow(sd, 5.0) * smoothstep(-0.08, 0.2, y) * uSunShafts * (0.45 + 0.85 * sunsetFactor);
  vec3 sunWarm = mix(uSunColor, vec3(1.0, 0.52, 0.22), sunsetFactor * 0.55);
  col += sunWarm * (disc * 2.6 + glow + shafts * shaftMask * 0.45) * uSunOn;

  // Nubes procedurales con borde iluminado por el sol (en perfiles básico/medio usa 1 FBM para evitar doble coste)
  if (uClouds > 0.001 && y > 0.005) {
    vec2 cuv = dir.xz / (y + 0.14) * uCloudScale;
    cuv += vec2(uTime * 0.035, uTime * 0.014);
    float n = cloudFbm(cuv * 1.15);
    if (uCloudOct >= 2.5) {
      float detail = cloudFbm(cuv * 2.6 + 5.7);
      n = n * 0.78 + detail * 0.22;
    }
    float lo = 0.74 - uCoverage * 0.52;
    float c = smoothstep(lo, lo + 0.24, n) * smoothstep(0.0, 0.14, y);
    float op = mix(0.52, 1.0, uDensity);
    float lit = clamp(n * (1.1 + 0.4 * uDensity) + 0.12, 0.0, 1.0);
    vec3 warmLit = mix(uCloudColor, sunWarm, sunsetFactor * 0.48);
    vec3 coolShadow = mix(uCloudShadow, mix(uHorizon, uTop, 0.4), 0.25);
    vec3 ccol = mix(coolShadow, warmLit, lit);
    float silver = pow(sd, 10.0) * (1.0 - c * 0.55) * (0.55 + 0.65 * uScatter);
    ccol += sunWarm * (silver + pow(sd, 2.2) * 0.12) * uSunOn;
    col = mix(col, ccol, clamp(c * op, 0.0, 1.0) * uClouds);
  }

  // Bruma en el horizonte teñida dinámicamente por el sol
  float haze = exp(-abs(y) * 9.0) * uHaze;
  vec3 hazeTint = mix(uHorizon, sunWarm, sunsetFactor * 0.35 * pow(sd, 1.8) * uSunOn);
  col = mix(col, mix(hazeTint, uCloudColor, 0.2), clamp(haze * 0.52, 0.0, 0.8));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const PAINT_COLORS: Record<PaintLayer, number> = {
  none: 0xf43f5e,
  physics: 0x22d3ee,
  collision: 0xfb923c,
  both: 0xa78bfa,
};

/** Sondea la GPU con un contexto temporal antes de crear el renderer real. */
function probeHardware(): HardwareInfo {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  const base: HardwareInfo = {
    gpu: 'GPU WebGL estándar',
    cpuCores: typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 0,
    memoryGb: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null,
    webgl2: false,
  };
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) { base.gpu = 'Sin WebGL'; return base; }
    base.webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const raw = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof raw === 'string' && raw.trim()) base.gpu = raw.trim();
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* sin sonda: usar valores por defecto */ }
  return base;
}

/** Textura radial suave para las manchas de pintura 3D (blanco con alfa). */
function makePaintTexture(): THREE.DataTexture {
  const S = 64;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x + 0.5) / S * 2 - 1;
      const dy = (y + 0.5) / S * 2 - 1;
      const d = Math.hypot(dx, dy);
      // Centro sólido, borde suave y un anillo exterior para que se lea como pintura proyectada.
      let a = 1 - Math.max(0, Math.min(1, (d - 0.42) / 0.36));
      a = a * a * (3 - 2 * a);
      const ring = Math.exp(-Math.pow((d - 0.82) / 0.055, 2)) * 0.9;
      const alpha = Math.max(a * 0.82, ring) * (d <= 1 ? 1 : 0);
      const i = (y * S + x) * 4;
      data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface PhysicsDragHandler {
  canGrab: (id: string) => boolean;
  onGrab: (id: string, worldPos: Vec3) => void;
  onMove: (id: string, worldPos: Vec3) => void;
  onRelease: (id: string) => void;
}

export interface EngineCallbacks {
  onSelect: (id: string) => void;
  onTransformStart: (id: string) => void;
  onTransformChange: (id: string, transform: TransformState) => void;
  onTransformEnd: (id: string) => void;
  onStats: (stats: RenderStats) => void;
  onTriad: (axes: { x: [number, number]; y: [number, number]; z: [number, number] }) => void;
  /** Doble clic sobre un objeto del viewport (id vacío = clic en vacío). */
  onDoubleClick?: (id: string) => void;
}

interface Entry {
  id: string;
  kind: NodeKind;
  node: SceneNode;
  obj: THREE.Object3D;
  mesh?: THREE.Mesh;
  material?: THREE.MeshStandardMaterial;
  geoSignature?: string;
  modelSig?: string;
  modelGroup?: THREE.Group;
  helper?: THREE.Object3D;
  helperType?: string;
  helperColor?: string;
  target?: THREE.Object3D;
  light?: THREE.Light;
  cam?: THREE.PerspectiveCamera;
  importedMaterials?: THREE.Material[];
  /** Grupo local con las manchas de pintura 3D (hijo del objeto de la entrada). */
  paintRoot?: THREE.Group;
  paintSignature?: string;
  /** Claves de las zonas ya dibujadas (permite añadir solo las nuevas al pintar). */
  paintKeys?: string[];
  /** Mezclador de animaciones esqueléticas del modelo importado (rig) y si está activo. */
  mixer?: THREE.AnimationMixer;
  clips?: THREE.AnimationClip[];
  activeClipName?: string;
  clipSpeed?: number;
  rigOn?: boolean;
  /** Auto-rig SkinnedMesh real (12 huesos + SkeletonHelper). */
  autoRig?: AutoRigRuntime;
  autoRigSig?: string;
  /** Uniforms de pasto instanciado animado por viento. */
  grassUniforms?: GrassUniforms;
  /** Grupo compuesto para props de Toolbox (pino, roble, arbusto, palmera, agua, spawn). */
  propGroup?: THREE.Group;
  propSig?: string;
  /** Sobreescrituras de submallas internas en modelos importados. */
  submeshSig?: string;
  /** Flag de coloreado por biomas aplicado al terreno. */
  biomeSig?: boolean;
  /** Pintura 3D real por vértice/color. */
  vpaintSig?: string;
  vpaintBuf?: VertexPaintBuffers;
  /** Emisor de partículas VFX adjunto al nodo. */
  particlePoints?: THREE.Points;
  particleVels?: Float32Array;
  particleSig?: string;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const round = (n: number, p = 4) => { const f = 10 ** p; return Math.round(n * f) / f; };
const vec = (v: THREE.Vector3): Vec3 => ({ x: round(v.x), y: round(v.y), z: round(v.z) });

const FALLBACK_MATERIAL: MaterialDef = createDefaultMaterial('fallback', 'Material');

export class SceneEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private contentRoot = new THREE.Group();
  private helpersRoot = new THREE.Group();
  private gridRoot = new THREE.Group();
  private perspCam: THREE.PerspectiveCamera;
  private orthoCam: THREE.OrthographicCamera;
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  private orbit: OrbitControls;
  private transform: TransformControls;
  private raycaster = new THREE.Raycaster();
  private entries = new Map<string, Entry>();
  private doc: ProjectDoc | null = null;
  private selectedId = '';
  private tool: GizmoTool = 'move';
  private space: TransformSpace = 'Mundo';
  private viewMode: ViewMode = 'Sólido';
  private projection: Projection = 'Perspectiva';
  private draggingId: string | null = null;
  private simActiveIds = new Set<string>();
  private scratchMat = new THREE.Matrix4();
  private scratchInvParent = new THREE.Matrix4();
  private scratchPos = new THREE.Vector3();
  private scratchQuat = new THREE.Quaternion();
  private scratchScale = new THREE.Vector3();
  private scratchEuler = new THREE.Euler();
  private scratchTriX = new THREE.Vector3();
  private scratchTriY = new THREE.Vector3();
  private scratchTriZ = new THREE.Vector3();
  private scratchSunCol = new THREE.Color();
  private scratchNightCol = new THREE.Color('#8ab4ff');
  private scratchDayCol = new THREE.Color('#fff6e5');
  private scratchSunsetCol = new THREE.Color('#ff8438');
  private scratchSunDir = new THREE.Vector3();
  private scratchWindDir = new THREE.Vector2();
  private materialById = new Map<string, MaterialDef>();
  private cachedSunDir: Vec3 = { x: 0.4, y: 0.7, z: 0.5 };
  private lightHelperDirty = true;
  private aspect = 1;
  private orthoHalfHeight = 4;
  private raf = 0;
  private uncapped = false;
  private loopGen = 0;
  private channel: MessageChannel | null = null;
  private activeCamNodeId: string | null = null;
  private povActive = false;
  private povExternalPhysics = false;
  private povCam: THREE.PerspectiveCamera;
  private povYaw = 0;
  private povPitch = 0;
  private povVelY = 0;
  private povDragging = false;
  private povLookPtrId: number | null = null;
  private povLastPtr = { x: 0, y: 0 };
  private povDownPtr = { x: 0, y: 0 };
  private povLastLeftClickAt = 0;
  private povRightGrabActive = false;
  private povDblGrab: { id: string; plane: THREE.Plane; offset: THREE.Vector3 } | null = null;
  private povMouseCallbacks: {
    onAttack?: () => void;
    onGrabStart?: () => void;
    onGrabEnd?: () => void;
    onPartGrabStart?: (id: string, worldPos: Vec3) => boolean;
    onPartGrabMove?: (id: string, worldPos: Vec3) => void;
    onPartGrabEnd?: (id: string) => void;
    leftAttack?: boolean;
    rightGrabHold?: boolean;
    doubleClickThrow?: boolean;
  } | null = null;
  private povKeys = new Set<string>();
  private povStick = { fwd: 0, right: 0 };
  private povLastTime = 0;
  private povAnchor = new THREE.Vector3(0, 1.7, 5);
  private povThirdPerson = false;
  private povDist = 4.4;
  /** Placeholder «óvulo» del jugador en Play Mode (visible en 3.ª persona). */
  private playAvatar: THREE.Group | null = null;
  private playAvatarOn = false;
  /** Nodo del modelo importado que actúa como personaje jugable durante Play Mode. */
  private playCharId: string | null = null;
  private playCharBottomOffset = 0;
  private povCameraRaycaster: ((origin: Vec3, dir: Vec3, maxDist: number) => number) | null = null;
  /* Rendimiento adaptativo y render bajo demanda */
  private frameDirty = true;
  private outlineDirty = true;
  private lastCamMat = new Float32Array(16);
  private lastTriadVec = [0, 0, 0, 0, 0, 0];
  private loadedModelSources = new Map<string, THREE.Object3D>();
  private device: DeviceProfile;
  private limits: DeviceLimits;
  private lastDprApplied = -1;
  private lastUserScale = 1;
  private renderScaleUser = 1;
  private autoScale = 1;
  private autoQualityOn = true;
  private perfCooldown = 0;
  private perfLowStreak = 0;
  private perfHighStreak = 0;
  /* Mundo / cielo procedural */
  private world: WorldSettings = normalizeWorldSettings(undefined);
  private skyDome: THREE.Mesh | null = null;
  private skyUniforms: Record<string, { value: unknown }> | null = null;
  private sunFlare: THREE.Sprite | null = null;
  private sunFlareMat: THREE.SpriteMaterial | null = null;
  private scratchCamDir = new THREE.Vector3();
  private worldTime = 0;
  private dayNightTime = 14;
  private skyFollowPos = new THREE.Vector3();
  private postFx: PostFxPipeline | null = null;
  private particleBursts: ParticleBurstManager;
  private metalSparks: MetalSparkManager;
  private sunLight: THREE.DirectionalLight;
  private sunTarget = new THREE.Object3D();
  private sunCasting = false;
  /* Pintura 3D / Escultura / Toolbox / Edit Mode */
  private physicsDrag: PhysicsDragHandler | null = null;
  private grabbedPhysics: { id: string; plane: THREE.Plane; offset: THREE.Vector3 } | null = null;
  private paintMode = false;
  private paintCallback: PaintCallback | null = null;
  private paintLayerActive: PaintLayer = 'both';
  private paintRadius = 0.25;
  private paintErase = false;
  private paintBounceVal = 0.35;
  private paintFrictionVal = 0.7;
  private paintDown = false;
  private paintLast: { x: number; y: number } | null = null;
  private paintUndoStack: Array<{ nodeId: string; items: PaintUndoItem[] }> = [];
  private activeStrokeUndo: { nodeId: string; items: PaintUndoItem[] } | null = null;
  private paintCursorMesh: THREE.Mesh;
  private sculptOpts: SculptOptions | null = null;
  private sculptOnCommit: ((nodeId: string, geo: THREE.BufferGeometry) => void) | null = null;
  private sculptDown = false;
  private sculptChanged = false;
  private sculptActiveEntry: Entry | null = null;
  private toolboxPlaceCb: ToolboxHitCallback | null = null;
  private grassPaintMode: import('../types').GrassPaintMode = 'none';
  private grassPaintCb: ((mode: import('../types').GrassPaintMode, worldPos: Vec3) => void) | null = null;
  private editSubMode: EditSubMode = 'none';
  private editOverlay: THREE.Object3D | null = null;
  private grassTime = 0;
  private rigTime = 0;
  private hasGrassVisible = false;
  private shadowDirty = true;
  private shadowAnimAccum = 0;
  private ambientAnimAccum = 0;
  private paintMarkersRoot = new THREE.Group();
  private paintGeo = new THREE.CircleGeometry(1, 28);
  private paintTex = makePaintTexture();
  private paintMats: Record<PaintLayer, THREE.MeshBasicMaterial> = {
    none: new THREE.MeshBasicMaterial({ map: this.paintTex, color: PAINT_COLORS.none, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }),
    physics: new THREE.MeshBasicMaterial({ map: this.paintTex, color: PAINT_COLORS.physics, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }),
    collision: new THREE.MeshBasicMaterial({ map: this.paintTex, color: PAINT_COLORS.collision, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }),
    both: new THREE.MeshBasicMaterial({ map: this.paintTex, color: PAINT_COLORS.both, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }),
  };
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private lastFrame = 0;
  private frames = 0;
  private statAccum = 0;
  private msSmooth = 16.7;
  private outlineBox = new THREE.Box3();
  private outline: THREE.Box3Helper;
  private hemi: THREE.HemisphereLight;
  private editorKey: THREE.DirectionalLight;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private textures = new Map<string, THREE.Texture>();
  private pendingTextures = new Set<string>();
  private modelPromises = new Map<string, Promise<THREE.Object3D>>();
  private pointerDown: { x: number; y: number } | null = null;
  private lastTriad = '';
  private cb: EngineCallbacks;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, cb: EngineCallbacks) {
    this.canvas = canvas;
    this.cb = cb;
    const coarsePointer = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    this.device = detectDeviceProfile(probeHardware(), coarsePointer);
    this.limits = this.device.limits;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.limits.antialias, alpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.limits.maxDpr));
    this.lastDprApplied = this.renderer.getPixelRatio();
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = this.limits.shadowMapSize <= 512 ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.scene.add(this.contentRoot, this.helpersRoot, this.gridRoot, this.paintMarkersRoot);
    this.paintMarkersRoot.visible = false;
    this.contentRoot.name = 'Contenido';
    this.particleBursts = new ParticleBurstManager(this.scene);
    this.metalSparks = new MetalSparkManager(this.scene);

    /* Anillo cursor 3D compartido para pintura y escultura */
    this.paintCursorMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 1.0, 32),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }),
    );
    this.paintCursorMesh.visible = false;
    this.paintCursorMesh.renderOrder = 40;
    this.paintCursorMesh.raycast = () => undefined;
    this.scene.add(this.paintCursorMesh);

    /* Luz direccional del sol procedural del mundo (no es un nodo editable de la escena) */
    this.sunLight = new THREE.DirectionalLight(0xffffff, 0);
    this.sunLight.name = 'Sol del mundo';
    this.sunLight.target = this.sunTarget;
    this.sunTarget.position.set(0, 0, 0);
    this.scene.add(this.sunLight, this.sunTarget);
    this.configureSunShadow();

    /* Rejilla real de 40 m (divisiones menores de 0.5 m y mayores de 5 m) + ejes */
    const gridFine = new THREE.GridHelper(40, 80, 0x44557a, 0x263149);
    const gridCoarse = new THREE.GridHelper(40, 8, 0x44557a, 0x44557a);
    for (const g of [gridFine, gridCoarse]) {
      const mats = Array.isArray(g.material) ? g.material : [g.material];
      mats.forEach((m) => { m.transparent = true; m.opacity = g === gridFine ? 0.38 : 0.35; m.depthWrite = false; });
      g.renderOrder = -2;
      this.gridRoot.add(g);
    }
    gridFine.renderOrder = -3;
    const axes = new THREE.AxesHelper(1.1);
    (axes.material as THREE.LineBasicMaterial).depthTest = false;
    (axes.material as THREE.LineBasicMaterial).transparent = true;
    (axes.material as THREE.LineBasicMaterial).opacity = 0.9;
    axes.renderOrder = -1;
    this.gridRoot.add(axes);

    /* Cámaras */
    this.perspCam = new THREE.PerspectiveCamera(50, 1, 0.05, 5000);
    this.perspCam.position.set(6, 4.4, 7);
    this.povCam = new THREE.PerspectiveCamera(72, 1, 0.05, 5000);
    this.povCam.rotation.order = 'YXZ';
    this.orthoCam = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.01, 5000);
    this.orthoCam.position.copy(this.perspCam.position);
    this.camera = this.perspCam;

    /* Luces de edición (no forman parte de la escena exportada) */
    this.hemi = new THREE.HemisphereLight(0xdfe9ff, 0x222a3a, 0.85);
    this.editorKey = new THREE.DirectionalLight(0xffffff, 1.55);
    this.editorKey.position.set(5, 9, 6);
    this.scene.add(this.hemi, this.editorKey);

    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.1;
    this.orbit.screenSpacePanning = true;
    this.orbit.minDistance = 0.15;
    this.orbit.maxDistance = 600;
    this.orbit.target.set(0, 0.5, 0);
    this.orbit.update();
    this.orbit.addEventListener('change', () => { this.frameDirty = true; });

    this.transform = new TransformControls(this.camera, canvas);
    this.transform.setSize(0.9);
    this.transform.setSpace('world');
    this.transform.setMode('translate');
    this.scene.add(this.transform.getHelper());

    this.outline = new THREE.Box3Helper(this.outlineBox, 0x8b5cf6);
    const om = this.outline.material as THREE.LineBasicMaterial;
    om.depthTest = false;
    om.transparent = true;
    om.opacity = 0.95;
    this.outline.renderOrder = 20;
    this.outline.visible = false;
    this.scene.add(this.outline);

    /* Eventos del gizmo */
    this.transform.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean((ev as unknown as { value: boolean }).value);
      this.orbit.enabled = !dragging;
      this.frameDirty = true;
      this.outlineDirty = true;
      if (this.selectedId) {
        if (dragging) {
          this.draggingId = this.selectedId;
          this.cb.onTransformStart(this.selectedId);
        } else {
          this.draggingId = null;
          this.cb.onTransformEnd(this.selectedId);
        }
      }
    });
    this.transform.addEventListener('objectChange', () => {
      if (!this.selectedId || !this.transform.object) return;
      this.frameDirty = true;
      this.outlineDirty = true;
      this.shadowDirty = true;
      const obj = this.transform.object;
      obj.scale.set(Math.max(0.001, obj.scale.x), Math.max(0.001, obj.scale.y), Math.max(0.001, obj.scale.z));
      this.cb.onTransformChange(this.selectedId, {
        position: vec(obj.position),
        rotation: { x: round(obj.rotation.x * RAD, 3), y: round(obj.rotation.y * RAD, 3), z: round(obj.rotation.z * RAD, 3) },
        scale: { x: round(obj.scale.x, 4), y: round(obj.scale.y, 4), z: round(obj.scale.z, 4) },
      });
    });

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('dblclick', this.onDblClick);
    document.addEventListener('mousemove', this.onMouseMove);

    const parent = canvas.parentElement ?? canvas;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(parent);
    this.resize();

    this.lastFrame = performance.now();
    this.startLoop();
  }

  private configureSunShadow() {
    const size = this.limits.shadowMapSize;
    const ext = this.limits.shadowExtent;
    this.sunLight.shadow.mapSize.set(size, size);
    this.sunLight.shadow.bias = -0.0014;
    this.sunLight.shadow.normalBias = 0.045;
    const oc = this.sunLight.shadow.camera;
    oc.left = -ext; oc.right = ext; oc.top = ext; oc.bottom = -ext; oc.near = 1; oc.far = 170;
    oc.updateProjectionMatrix();
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.shadowDirty = true;
  }

  private startLoop() {
    this.loopGen += 1;
    const gen = this.loopGen;
    cancelAnimationFrame(this.raf);
    if (this.channel) {
      this.channel.port1.onmessage = null;
      this.channel.port1.close();
      this.channel.port2.close();
      this.channel = null;
    }
    if (this.uncapped) {
      const ch = new MessageChannel();
      this.channel = ch;
      const tick = () => {
        if (this.disposed || this.loopGen !== gen) return;
        this.renderFrame(performance.now());
        ch.port2.postMessage(null);
      };
      ch.port1.onmessage = tick;
      ch.port2.postMessage(null);
    } else {
      const tick = (now: number) => {
        if (this.disposed || this.loopGen !== gen) return;
        this.raf = requestAnimationFrame(tick);
        this.renderFrame(now);
      };
      this.raf = requestAnimationFrame(tick);
    }
  }

  /* ---------------- eventos DOM ---------------- */
  private onContextMenu = (e: Event) => e.preventDefault();
  private onContextLost = (e: Event) => { e.preventDefault(); };

  private onDblClick = (e: MouseEvent) => {
    if (this.povActive) {
      if (this.povMouseCallbacks?.doubleClickThrow !== false && this.povMouseCallbacks?.onPartGrabStart) {
        const hit = this.raycastNode(e.clientX, e.clientY, true);
        if (hit) {
          const cam = this.povCam;
          const normal = new THREE.Vector3();
          cam.getWorldDirection(normal).negate();
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point);
          const entry = this.entries.get(hit.id);
          const objPos = entry ? entry.obj.getWorldPosition(new THREE.Vector3()) : hit.point.clone();
          const offset = objPos.sub(hit.point);
          const target = { x: hit.point.x + offset.x, y: Math.max(0.1, hit.point.y + offset.y), z: hit.point.z + offset.z };
          if (this.povMouseCallbacks.onPartGrabStart(hit.id, target)) {
            this.povDblGrab = { id: hit.id, plane, offset };
            this.canvas.style.cursor = 'grabbing';
          }
        }
      }
      return;
    }
    if (this.paintMode || !this.cb.onDoubleClick) return;
    const hit = this.raycastNode(e.clientX, e.clientY);
    this.cb.onDoubleClick(hit ? hit.id : '');
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.povActive) {
      if (e.pointerType === 'touch') {
        if (this.povLookPtrId === null) {
          this.povLookPtrId = e.pointerId;
          this.povDragging = true;
          this.povLastPtr = { x: e.clientX, y: e.clientY };
          try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        }
        return;
      }
      if (e.button === 2) {
        // Clic derecho mantenido: agarrar objeto apuntado y soltar al dejar de presionar
        if (this.povMouseCallbacks?.rightGrabHold !== false && this.povMouseCallbacks?.onGrabStart) {
          this.povRightGrabActive = true;
          this.povMouseCallbacks.onGrabStart();
        }
        return;
      }
      if (e.button === 0) {
        const now = performance.now();
        const isDbl = now - this.povLastLeftClickAt < 280;
        this.povLastLeftClickAt = now;
        if (isDbl && this.povMouseCallbacks?.doubleClickThrow !== false && this.povMouseCallbacks?.onPartGrabStart) {
          const hit = this.raycastNode(e.clientX, e.clientY, true);
          if (hit) {
            const normal = new THREE.Vector3();
            this.povCam.getWorldDirection(normal).negate();
            const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point);
            const entry = this.entries.get(hit.id);
            const objPos = entry ? entry.obj.getWorldPosition(new THREE.Vector3()) : hit.point.clone();
            const offset = objPos.sub(hit.point);
            const target = { x: hit.point.x + offset.x, y: Math.max(0.1, hit.point.y + offset.y), z: hit.point.z + offset.z };
            if (this.povMouseCallbacks.onPartGrabStart(hit.id, target)) {
              this.povDblGrab = { id: hit.id, plane, offset };
              this.canvas.style.cursor = 'grabbing';
              return;
            }
          }
        }
        this.povLookPtrId = e.pointerId;
        this.povDragging = true;
        this.povDownPtr = { x: e.clientX, y: e.clientY };
        this.povLastPtr = { x: e.clientX, y: e.clientY };
        if (document.pointerLockElement === this.canvas) {
          if (this.povMouseCallbacks?.leftAttack !== false) this.povMouseCallbacks?.onAttack?.();
        } else if (this.canvas.requestPointerLock) {
          try { void this.canvas.requestPointerLock(); } catch { /* fallback drag look */ }
        }
      }
      return;
    }
    if (this.grassPaintMode !== 'none' && this.grassPaintCb && e.button === 0) {
      const hit = this.raycastGroundOrMesh(e.clientX, e.clientY);
      if (hit) {
        this.grassPaintCb(this.grassPaintMode, { x: hit.point.x, y: hit.point.y, z: hit.point.z });
        this.frameDirty = true;
        return;
      }
    }
    if (this.toolboxPlaceCb && e.button === 0) {
      const hit = this.raycastGroundOrMesh(e.clientX, e.clientY);
      if (hit) {
        this.toolboxPlaceCb(
          { x: hit.point.x, y: hit.point.y, z: hit.point.z },
          { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
        );
        this.frameDirty = true;
        return;
      }
    }
    if (this.sculptOpts && this.sculptOpts.brush !== 'none' && e.button === 0) {
      const hit = this.raycastNode(e.clientX, e.clientY, true);
      if (hit && (!this.sculptOpts.targetId || hit.id === this.sculptOpts.targetId)) {
        const entry = this.entries.get(hit.id);
        if (entry && this.primaryMeshOf(entry)?.geometry) {
          this.sculptDown = true;
          this.sculptChanged = false;
          this.sculptActiveEntry = entry;
          this.orbit.enabled = false;
          this.applySculptAt(e.clientX, e.clientY);
          return;
        }
      }
    }
    if (this.paintMode && this.paintCallback && e.button !== 2) {
      /* Pincel 3D profundo por polígonos: inicia un nuevo trazo para deshacer */
      this.paintDown = true;
      this.paintLast = { x: e.clientX, y: e.clientY };
      this.activeStrokeUndo = null;
      const painted = this.paintAt(e.clientX, e.clientY);
      if (painted) {
        this.orbit.enabled = false;
      } else {
        this.paintDown = false;
        this.paintLast = null;
      }
      return;
    }
    if (e.button === 0 && this.physicsDrag) {
      const hit = this.raycastNode(e.clientX, e.clientY);
      if (hit && this.physicsDrag.canGrab(hit.id)) {
        const normal = new THREE.Vector3();
        this.camera.getWorldDirection(normal).negate();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point);
        const entry = this.entries.get(hit.id);
        const objPos = entry ? entry.obj.getWorldPosition(new THREE.Vector3()) : hit.point.clone();
        const offset = objPos.sub(hit.point);
        this.grabbedPhysics = { id: hit.id, plane, offset };
        this.orbit.enabled = false;
        this.canvas.style.cursor = 'grabbing';
        this.cb.onSelect(hit.id);
        this.physicsDrag.onGrab(hit.id, { x: hit.point.x + offset.x, y: Math.max(0.1, hit.point.y + offset.y), z: hit.point.z + offset.z });
        return;
      }
    }
    if (e.button !== 0) { this.pointerDown = null; return; }
    this.pointerDown = { x: e.clientX, y: e.clientY };
  };

  /** Raycast contra mallas visibles o, si no hay impacto, contra el plano y = 0 (Toolbox). */
  private raycastGroundOrMesh(clientX: number, clientY: number): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
    const hit = this.raycastNode(clientX, clientY, true);
    if (hit) {
      return { point: hit.point, normal: hit.normal ?? new THREE.Vector3(0, 1, 0) };
    }
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(groundPlane, pt)) {
      return { point: pt, normal: new THREE.Vector3(0, 1, 0) };
    }
    return null;
  }

  /** Posiciona el anillo cursor 3D sobre la malla bajo el puntero (pintura o escultura). */
  private updateCursor3D(clientX: number, clientY: number, radius: number, colorHex: number) {
    const hit = this.raycastNode(clientX, clientY, true);
    if (!hit) {
      if (this.paintCursorMesh.visible) {
        this.paintCursorMesh.visible = false;
        this.frameDirty = true;
      }
      return;
    }
    const n = hit.normal ?? new THREE.Vector3(0, 1, 0);
    this.paintCursorMesh.position.copy(hit.point).addScaledVector(n, 0.015);
    this.paintCursorMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    this.paintCursorMesh.scale.setScalar(Math.max(0.05, radius));
    (this.paintCursorMesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    this.paintCursorMesh.visible = true;
    this.frameDirty = true;
  }

  /** Devuelve la malla principal de un nodo (primitiva o primera submalla de un modelo GLB/OBJ). */
  private primaryMeshOf(entry: Entry): THREE.Mesh | null {
    if (entry.mesh) return entry.mesh;
    if (!entry.modelGroup) return null;
    let found: THREE.Mesh | null = null;
    let maxVerts = -1;
    entry.modelGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || m.userData?.isPaintOverlay || m.userData?.isEditOverlay) return;
      const count = m.geometry?.attributes.position?.count ?? 0;
      if (count > maxVerts) { maxVerts = count; found = m; }
    });
    return found;
  }

  private applySculptAt(clientX: number, clientY: number) {
    const opts = this.sculptOpts;
    const entry = this.sculptActiveEntry;
    const mesh = entry ? this.primaryMeshOf(entry) : null;
    if (!opts || !entry || !mesh?.geometry) return;
    const hit = this.raycastNode(clientX, clientY, true);
    if (!hit || hit.id !== entry.id) return;
    const localCenter = mesh.worldToLocal(hit.point.clone());
    const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld).invert();
    const localNormal = (hit.normal ?? new THREE.Vector3(0, 1, 0)).clone().applyMatrix3(nm).normalize();
    const ws = new THREE.Vector3();
    mesh.getWorldScale(ws);
    const scaleAvg = Math.max(0.05, (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3);
    const localR = opts.radius / scaleAvg;
    const changed = applySculptBrush(
      mesh.geometry,
      localCenter,
      localNormal,
      opts.brush,
      localR,
      opts.strength,
      opts.symmetryX,
    );
    if (changed) {
      this.sculptChanged = true;
      if (entry.node.biomeEnabled) {
        applyBiomeVertexColors(mesh.geometry);
        if (entry.material) { entry.material.vertexColors = true; entry.material.needsUpdate = true; }
      }
      this.refreshEditOverlay();
      this.outlineDirty = true;
      this.frameDirty = true;
    }
    this.updateCursor3D(clientX, clientY, opts.radius, 0x34d399);
  }

  /** Transforma un impacto de pantalla en pintura 3D REAL por vértice + zona física local. */
  private paintAt(clientX: number, clientY: number): boolean {
    if (!this.paintCallback) return false;
    const hit = this.raycastNode(clientX, clientY, true);
    if (!hit) return false;
    const entry = this.entries.get(hit.id);
    if (!entry || entry.kind !== 'mesh') return false;
    const local = entry.obj.worldToLocal(hit.point.clone());
    /* Normal local: se transforma la normal mundial con la inversa de la matriz de normales */
    let lnx = 0, lny = 1, lnz = 0;
    if (hit.normal && hit.normal.lengthSq() > 1e-8) {
      const nm = new THREE.Matrix3().getNormalMatrix(entry.obj.matrixWorld).invert();
      const ln = hit.normal.clone().applyMatrix3(nm).normalize();
      lnx = ln.x; lny = ln.y; lnz = ln.z;
    } else {
      const l = local.length();
      if (l > 1e-5) { lnx = local.x / l; lny = local.y / l; lnz = local.z / l; }
    }
    const radius = Math.max(0.05, Math.min(3.0, this.paintRadius));
    const scaleAvg = Math.max(0.05, (Math.abs(entry.obj.scale.x) + Math.abs(entry.obj.scale.y) + Math.abs(entry.obj.scale.z)) / 3);
    const localRadius = radius / scaleAvg;

    /* Pintura 3D profunda por polígonos (shader GLSL direccional + Fresnel, sin discos planos 2D) */
    let vpEncoded: import('../types').VertexPaintData | undefined;
    const targetMesh = this.primaryMeshOf(entry);
    if (targetMesh?.geometry?.attributes.position) {
      const pos = targetMesh.geometry.attributes.position as THREE.BufferAttribute;
      if (!entry.vpaintBuf || entry.vpaintBuf.layers.length !== pos.count) {
        entry.vpaintBuf = decodeVertexPaint(entry.node.vertexPaint, pos.count);
      }
      const code = this.paintErase ? PAINT_CODE_NONE : layerToCode(this.paintLayerActive);
      const localForMesh = targetMesh === entry.mesh ? local : targetMesh.worldToLocal(hit.point.clone());
      const changed = paintVerticesSphere(
        pos, entry.vpaintBuf, localForMesh, localRadius, code, this.paintBounceVal, this.paintFrictionVal,
      );
      if (changed.length > 0) {
        if (!this.activeStrokeUndo || this.activeStrokeUndo.nodeId !== entry.id) {
          this.activeStrokeUndo = { nodeId: entry.id, items: [...changed] };
        } else {
          this.activeStrokeUndo.items.push(...changed);
        }
        const hasPaint = applyVertexPaintColors(targetMesh.geometry, entry.vpaintBuf.layers);
        syncDeepPaintOverlay(targetMesh, hasPaint);
        vpEncoded = encodeVertexPaint(entry.vpaintBuf);
        this.frameDirty = true;
      }
    }

    this.cb.onSelect(hit.id);
    this.paintCallback(hit.id, {
      x: Math.round(local.x * 1000) / 1000,
      y: Math.round(local.y * 1000) / 1000,
      z: Math.round(local.z * 1000) / 1000,
      nx: Math.round(lnx * 1000) / 1000,
      ny: Math.round(lny * 1000) / 1000,
      nz: Math.round(lnz * 1000) / 1000,
      r: Math.round(localRadius * 1000) / 1000,
      vertexPaint: vpEncoded,
    });
    this.frameDirty = true;
    return true;
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.sculptDown && this.sculptOpts) {
      this.applySculptAt(e.clientX, e.clientY);
      return;
    }
    if (this.sculptOpts && this.sculptOpts.brush !== 'none' && !this.povActive) {
      this.updateCursor3D(e.clientX, e.clientY, this.sculptOpts.radius, 0x34d399);
    } else if (this.paintMode && !this.povActive) {
      const col = this.paintErase ? 0xef4444 : PAINT_COLORS[this.paintLayerActive];
      this.updateCursor3D(e.clientX, e.clientY, this.paintRadius, col);
    } else if (this.paintCursorMesh.visible) {
      this.paintCursorMesh.visible = false;
      this.frameDirty = true;
    }
    if (this.paintDown && this.paintMode) {
      const last = this.paintLast;
      if (last && Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 6) {
        this.paintLast = { x: e.clientX, y: e.clientY };
        this.paintAt(e.clientX, e.clientY);
      }
      return;
    }
    if (this.grabbedPhysics && this.physicsDrag) {
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const hitPt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.grabbedPhysics.plane, hitPt)) {
        const nx = hitPt.x + this.grabbedPhysics.offset.x;
        const ny = Math.max(0.1, hitPt.y + this.grabbedPhysics.offset.y);
        const nz = hitPt.z + this.grabbedPhysics.offset.z;
        this.physicsDrag.onMove(this.grabbedPhysics.id, { x: nx, y: ny, z: nz });
      }
      return;
    }
    if (this.povActive && this.povDblGrab && this.povMouseCallbacks?.onPartGrabMove) {
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.povCam);
      const hitPt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.povDblGrab.plane, hitPt)) {
        this.povMouseCallbacks.onPartGrabMove(this.povDblGrab.id, {
          x: hitPt.x + this.povDblGrab.offset.x,
          y: Math.max(0.1, hitPt.y + this.povDblGrab.offset.y),
          z: hitPt.z + this.povDblGrab.offset.z,
        });
      }
      return;
    }
    if (!this.povActive || !this.povDragging || document.pointerLockElement === this.canvas) return;
    if (this.povLookPtrId !== null && e.pointerId !== this.povLookPtrId) return;
    const dx = e.clientX - this.povLastPtr.x;
    const dy = e.clientY - this.povLastPtr.y;
    this.povLastPtr = { x: e.clientX, y: e.clientY };
    const sens = e.pointerType === 'touch' ? 0.0055 : 0.003;
    this.povYaw -= dx * sens;
    this.povPitch = Math.max(-1.45, Math.min(1.45, this.povPitch - dy * sens));
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.povActive || document.pointerLockElement !== this.canvas) return;
    this.povYaw -= e.movementX * 0.0022;
    this.povPitch = Math.max(-1.45, Math.min(1.45, this.povPitch - e.movementY * 0.0022));
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.sculptDown) {
      this.sculptDown = false;
      const entry = this.sculptActiveEntry;
      this.sculptActiveEntry = null;
      if (!this.povActive) this.orbit.enabled = true;
      const mesh = entry ? this.primaryMeshOf(entry) : null;
      if (this.sculptChanged && entry && mesh?.geometry && this.sculptOnCommit) {
        this.sculptChanged = false;
        this.sculptOnCommit(entry.id, mesh.geometry.clone());
      }
      return;
    }
    if (this.paintDown) {
      this.paintDown = false;
      this.paintLast = null;
      if (this.activeStrokeUndo && this.activeStrokeUndo.items.length > 0) {
        this.paintUndoStack.push(this.activeStrokeUndo);
        if (this.paintUndoStack.length > 30) this.paintUndoStack.shift();
      }
      this.activeStrokeUndo = null;
      if (!this.povActive) this.orbit.enabled = true;
      return;
    }
    if (this.grabbedPhysics && this.physicsDrag) {
      const id = this.grabbedPhysics.id;
      this.grabbedPhysics = null;
      this.orbit.enabled = true;
      this.canvas.style.cursor = '';
      this.physicsDrag.onRelease(id);
      return;
    }
    if (this.povActive) {
      if (e.button === 2 && this.povRightGrabActive) {
        this.povRightGrabActive = false;
        this.povMouseCallbacks?.onGrabEnd?.();
        return;
      }
      if (this.povDblGrab) {
        const id = this.povDblGrab.id;
        this.povDblGrab = null;
        this.canvas.style.cursor = '';
        this.povMouseCallbacks?.onPartGrabEnd?.(id);
        return;
      }
      if (e.button === 0 && e.pointerType !== 'touch' && document.pointerLockElement !== this.canvas) {
        const moved = Math.hypot(e.clientX - this.povDownPtr.x, e.clientY - this.povDownPtr.y);
        if (moved < 6 && this.povMouseCallbacks?.leftAttack !== false) {
          this.povMouseCallbacks?.onAttack?.();
        }
      }
      if (this.povLookPtrId === null || e.pointerId === this.povLookPtrId) {
        this.povDragging = false;
        this.povLookPtrId = null;
        try { if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      return;
    }
    if (e.button !== 0 || !this.pointerDown) return;
    const dx = e.clientX - this.pointerDown.x, dy = e.clientY - this.pointerDown.y;
    this.pointerDown = null;
    if (Math.hypot(dx, dy) > 4) return;
    if (this.transform.dragging || this.transform.axis) return;
    this.pick(e.clientX, e.clientY);
  };

  private raycastNode(clientX: number, clientY: number, meshOnly = false): { id: string; point: THREE.Vector3; normal?: THREE.Vector3 } | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    /* Cámara efectiva: POV, nodo Cámara activo o cámara orbital del editor. */
    let rayCam: THREE.Camera = this.camera;
    if (this.povActive) rayCam = this.povCam;
    else if (this.activeCamNodeId) {
      const ce = this.entries.get(this.activeCamNodeId);
      if (ce?.kind === 'camera' && ce.cam) rayCam = ce.cam;
    }
    this.raycaster.setFromCamera(ndc, rayCam);
    const targets: THREE.Object3D[] = [];
    for (const entry of this.entries.values()) {
      if (!entry.node.visible || entry.node.locked) continue;
      if (meshOnly && entry.kind !== 'mesh') continue;
      if (entry.kind === 'mesh' || entry.kind === 'camera' || entry.kind === 'light') {
        if (entry.kind === 'mesh' && entry.node.primitive === 'model' && !entry.modelGroup?.children.length) continue;
        targets.push(entry.obj);
      }
    }
    if (!targets.length) return null;
    const hits = this.raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        const id = cur.userData?.nodeId;
        if (typeof id === 'string' && this.entries.has(id)) {
          const entry = this.entries.get(id)!;
          if (entry.node.visible && !entry.node.locked) {
            /* Normal mundial de la cara impactada (para orientar la pintura 3D) */
            let normal: THREE.Vector3 | undefined;
            if (hit.face) {
              normal = hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
            }
            return { id, point: hit.point.clone(), normal };
          }
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  private pick(clientX: number, clientY: number) {
    const hit = this.raycastNode(clientX, clientY);
    this.cb.onSelect(hit ? hit.id : '');
  }

  /* ---------------- ciclo de render (bajo demanda si la escena está quieta) ---------------- */
  private renderFrame(now: number) {
    if (this.disposed) return;
    const delta = Math.max(0.0001, Math.min(0.1, (now - this.lastFrame) / 1000));
    this.lastFrame = now;

    this.orbit.update();

    let hasActiveAnim = this.povActive || this.simActiveIds.size > 0;
    let hasAmbientAnim = this.hasGrassVisible
      || (this.skyDome !== null && this.skyDome.visible && this.world.cloudsEnabled && this.world.cloudSpeed > 0.001)
      || this.world.dayNightEnabled === true;
    for (const entry of this.entries.values()) {
      if (entry.mixer && entry.rigOn) { entry.mixer.update(delta); hasActiveAnim = true; this.shadowDirty = true; }
      if (entry.autoRig && entry.node.autoRig?.enabled) {
        this.rigTime += delta;
        applyAutoRigPose(entry.autoRig, entry.node.autoRig.pose ?? 'idle', this.rigTime);
        hasActiveAnim = true;
        this.shadowDirty = true;
      }
      if (entry.particlePoints && entry.particleVels && entry.node.particles?.enabled) {
        stepEmitterPoints(entry.particlePoints, entry.particleVels, entry.node.particles, delta);
        hasActiveAnim = true;
      }
    }
    if (this.particleBursts.update(delta)) hasActiveAnim = true;
    if (this.metalSparks.update(delta)) hasActiveAnim = true;

    /* Ciclo día / noche animado (ajusta elevación/azimut solar y niebla suave) */
    if (this.world.dayNightEnabled && this.world.skyPreset !== 'studio') {
      const speed = Math.max(0.02, this.world.dayNightSpeed ?? 0.35);
      this.dayNightTime = (this.dayNightTime + delta * speed) % 24;
      const angle = ((this.dayNightTime - 6) / 24) * Math.PI * 2;
      const elev = Math.max(-10, Math.min(82, Math.sin(angle) * 76));
      const azim = (this.dayNightTime / 24) * 360;
      const d = sunDirection({ ...this.world, sunElevation: elev, sunAzimuth: azim });
      const sunset = Math.max(0, Math.min(1, 1 - d.y * 2.2));
      const isNight = elev < 0;
      const sunCol = this.scratchSunCol.copy(isNight ? this.scratchNightCol : this.scratchDayCol);
      if (!isNight && sunset > 0.05) sunCol.lerp(this.scratchSunsetCol, sunset * 0.55);
      this.sunLight.position.set(d.x * 60, Math.max(2, d.y * 60), d.z * 60);
      this.sunLight.color.copy(sunCol);
      this.sunLight.intensity = isNight ? 0.25 : Math.max(0.35, this.world.sunIntensity * (1 - sunset * 0.25));
      if (this.skyUniforms) {
        (this.skyUniforms.uSunDir.value as THREE.Vector3).set(d.x, d.y, d.z);
        (this.skyUniforms.uSunColor.value as THREE.Color).copy(sunCol);
        this.skyUniforms.uStars.value = isNight ? Math.max(this.world.stars, 0.75) : this.world.stars;
      }
      this.cachedSunDir = d;
      this.shadowAnimAccum += delta;
      if (this.shadowAnimAccum >= 0.2) { this.shadowDirty = true; this.shadowAnimAccum = 0; }
      hasAmbientAnim = true;
    }

    let activeCam: THREE.Camera = this.camera;
    if (this.povActive) {
      this.stepPov(now);
      this.povCam.aspect = this.aspect;
      this.povCam.updateProjectionMatrix();
      activeCam = this.povCam;
    } else if (this.activeCamNodeId) {
      const entry = this.entries.get(this.activeCamNodeId);
      if (entry?.kind === 'camera' && entry.cam) {
        entry.cam.aspect = this.aspect;
        entry.cam.updateProjectionMatrix();
        activeCam = entry.cam;
      }
    }

    // Detectar movimiento real de cámara (damping de OrbitControls) sin JSON.stringify
    activeCam.updateMatrixWorld();
    const cm = activeCam.matrixWorld.elements;
    let camMoved = false;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(cm[i] - this.lastCamMat[i]) > 1e-5) { camMoved = true; break; }
    }
    if (camMoved) this.lastCamMat.set(cm);

    // En escenas quietas con solo nubes/pasto, limita la tasa de refresco ambiental para liberar la GPU integrada
    let runAmbient = false;
    if (hasAmbientAnim) {
      this.ambientAnimAccum += delta;
      const interval = this.device.tier === 'low' ? 0.05 : this.hasGrassVisible ? 0.016 : 0.05;
      if (this.ambientAnimAccum >= interval) {
        runAmbient = true;
        this.ambientAnimAccum = 0;
      }
    } else {
      this.ambientAnimAccum = 0;
    }

    if (!this.frameDirty && !hasActiveAnim && !runAmbient && !camMoved && !this.draggingId && !this.uncapped) {
      return;
    }
    this.frameDirty = false;
    this.msSmooth = this.msSmooth * 0.9 + delta * 1000 * 0.1;

    // Three.js actualiza las matrices mundiales de forma perezosa al renderizar; evitamos el recorrido forzado total.
    if (this.lightHelperDirty || this.draggingId) {
      this.updateLightTargets();
      this.lightHelperDirty = false;
    }
    if (this.selectedId && (this.outlineDirty || this.draggingId || this.simActiveIds.size > 0)) {
      this.updateOutline();
      this.outlineDirty = false;
    } else if (!this.selectedId && this.outline.visible) {
      this.outline.visible = false;
      this.outlineDirty = false;
    }

    /* Pasto instanciado: actualizar tiempo, dirección física de viento, ráfagas, luz solar y cámara LOD */
    if (this.hasGrassVisible) {
      this.grassTime += delta;
      const wp = this.skyFollowPos;
      activeCam.getWorldPosition(wp);
      const wStr = this.world.windStrength ?? 0.8;
      const wSpd = this.world.windSpeed ?? 1.0;
      const wGust = this.world.windGusts ?? 0.45;
      const sd = this.cachedSunDir;
      const wd = this.scratchWindDir;
      for (const entry of this.entries.values()) {
        if (entry.grassUniforms) {
          entry.grassUniforms.uTime.value = this.grassTime;
          entry.grassUniforms.uWindDir.value.set(wd.x, wd.y);
          entry.grassUniforms.uWindStrength.value = wStr * 0.32;
          entry.grassUniforms.uWindSpeed.value = wSpd;
          entry.grassUniforms.uWindGusts.value = wGust;
          entry.grassUniforms.uSunDir.value.set(sd.x, sd.y, sd.z);
          entry.grassUniforms.uSunColor.value.set(this.world.sunColor);
          entry.grassUniforms.uCamPos.value.copy(wp);
        }
      }
    }

    /* Domo de cielo: sigue a la cámara, anima nubes y actualiza destello solar directo */
    if (this.skyDome && this.skyDome.visible) {
      activeCam.getWorldPosition(this.skyFollowPos);
      this.skyDome.position.copy(this.skyFollowPos);
      if (this.skyUniforms) {
        this.worldTime += delta * Math.max(0.05, this.world.cloudSpeed) * 4;
        (this.skyUniforms.uTime as { value: number }).value = this.worldTime;
      }
      if (this.sunFlare && this.sunFlareMat && this.world.sunEnabled) {
        const sd = sunDirection(this.world);
        activeCam.getWorldDirection(this.scratchCamDir);
        const lookAtSun = Math.max(0, this.scratchCamDir.x * sd.x + this.scratchCamDir.y * sd.y + this.scratchCamDir.z * sd.z);
        const glare = Math.pow(Math.max(0, (lookAtSun - 0.55) / 0.45), 2.2) * (sd.y > -0.05 ? 1 : 0);
        this.sunFlare.visible = glare > 0.01;
        if (this.sunFlare.visible) {
          this.sunFlare.position.set(
            this.skyFollowPos.x + sd.x * 180,
            this.skyFollowPos.y + sd.y * 180,
            this.skyFollowPos.z + sd.z * 180,
          );
          const s = 48 + glare * 86;
          this.sunFlare.scale.set(s, s, 1);
          this.sunFlareMat.opacity = Math.min(0.85, glare * 0.78);
          this.sunFlareMat.color.set(this.world.sunColor);
        }
      } else if (this.sunFlare) {
        this.sunFlare.visible = false;
      }
    }

    // Sombras bajo demanda: solo redibuja el shadowMap cuando cambian luces, escena o poses
    if (this.renderer.shadowMap.enabled && this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
    }

    const rs = this.doc?.render ?? DEFAULT_RENDER_SETTINGS;
    const allowPostFx = rs.qualityPreset === 'high' || rs.qualityPreset === 'ultra' || this.device.tier !== 'low';
    if (allowPostFx && this.postFx && this.postFx.shouldUse(rs)) {
      this.postFx.render(this.scene, activeCam, rs);
    } else {
      this.renderer.render(this.scene, activeCam);
    }

    /* Estadísticas reales + controlador adaptativo (ventana de 0.5 s) */
    this.frames += 1;
    this.statAccum += delta;
    if (this.statAccum >= 0.5) {
      const fps = Math.round(this.frames / this.statAccum);
      const ms = round(this.msSmooth, 1);
      this.autoTune(fps);
      this.cb.onStats({
        fps, ms,
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        autoScale: round(this.autoScale, 2),
        pixelRatio: round(this.renderer.getPixelRatio(), 2),
        tier: this.device.label,
      });
      this.frames = 0;
      this.statAccum = 0;
    }

    /* Tríada de ejes orientada según la cámara (cero asignaciones por frame) */
    const q = this.scratchQuat.copy(activeCam.quaternion).invert();
    const triX = this.scratchTriX.set(1, 0, 0).applyQuaternion(q);
    const triY = this.scratchTriY.set(0, 1, 0).applyQuaternion(q);
    const triZ = this.scratchTriZ.set(0, 0, 1).applyQuaternion(q);
    const v0 = triX.x, v1 = -triX.y, v2 = triY.x, v3 = -triY.y, v4 = triZ.x, v5 = -triZ.y;
    const prev = this.lastTriadVec;
    if (
      Math.abs(v0 - prev[0]) > 0.002 || Math.abs(v1 - prev[1]) > 0.002
      || Math.abs(v2 - prev[2]) > 0.002 || Math.abs(v3 - prev[3]) > 0.002
      || Math.abs(v4 - prev[4]) > 0.002 || Math.abs(v5 - prev[5]) > 0.002
    ) {
      prev[0] = v0; prev[1] = v1; prev[2] = v2; prev[3] = v3; prev[4] = v4; prev[5] = v5;
      this.cb.onTriad({
        x: [round(v0, 3), round(v1, 3)],
        y: [round(v2, 3), round(v3, 3)],
        z: [round(v4, 3), round(v5, 3)],
      });
    }
  }

  private updateLightTargets() {
    for (const entry of this.entries.values()) {
      if (entry.kind === 'camera' && entry.helper instanceof THREE.CameraHelper) entry.helper.update();
      if (entry.kind !== 'light' || !entry.light) continue;
      entry.light.updateMatrixWorld(true);
      if (entry.target) entry.target.updateMatrixWorld(true);
      const anyHelper = entry.helper as unknown as { update?: () => void };
      anyHelper?.update?.();
    }
  }

  private updateOutline() {
    const entry = this.selectedId ? this.entries.get(this.selectedId) : null;
    if (!entry || !entry.node.visible || (entry.kind !== 'mesh' && entry.kind !== 'group')) {
      this.outline.visible = false;
      return;
    }
    if (entry.kind === 'mesh' && entry.node.primitive === 'model' && !entry.modelGroup?.children.length) {
      this.outline.visible = false;
      return;
    }
    this.outlineBox.setFromObject(entry.obj);
    this.outline.visible = !this.outlineBox.isEmpty();
    this.outline.updateMatrixWorld(true);
  }

  private resize() {
    if (this.disposed) return;
    const parent = this.canvas.parentElement;
    const w = Math.max(1, Math.floor(parent?.clientWidth ?? this.canvas.clientWidth ?? 1));
    const h = Math.max(1, Math.floor(parent?.clientHeight ?? this.canvas.clientHeight ?? 1));
    this.renderer.setSize(w, h, false);
    this.postFx?.resize(w, h, this.renderer.getPixelRatio());
    this.aspect = w / h;
    this.perspCam.aspect = this.aspect;
    this.perspCam.updateProjectionMatrix();
    this.applyOrthoFrustum();
    this.frameDirty = true;
  }

  private applyOrthoFrustum() {
    const hh = this.orthoHalfHeight;
    this.orthoCam.left = -hh * this.aspect;
    this.orthoCam.right = hh * this.aspect;
    this.orthoCam.top = hh;
    this.orthoCam.bottom = -hh;
    this.orthoCam.updateProjectionMatrix();
  }

  /* ---------------- API pública ---------------- */
  syncDoc(doc: ProjectDoc) {
    this.doc = doc;
    this.materialById.clear();
    for (const m of doc.materials) this.materialById.set(m.id, m);
    const alive = new Set(doc.nodes.map((n) => n.id));
    for (const id of [...this.entries.keys()]) {
      if (!alive.has(id)) this.removeEntry(id);
    }
    for (const node of doc.nodes) {
      if (!this.entries.has(node.id)) this.createEntry(node);
    }
    for (const node of doc.nodes) {
      const entry = this.entries.get(node.id);
      if (entry) this.updateEntry(entry, node);
    }
    /* Jerarquía */
    for (const node of doc.nodes) {
      const entry = this.entries.get(node.id)!;
      let parentObj: THREE.Object3D = this.contentRoot;
      if (node.parentId) {
        const p = this.entries.get(node.parentId);
        if (p && p.id !== node.id && !this.isDescendant(p.obj, entry.obj)) parentObj = p.obj;
      }
      if (entry.obj.parent !== parentObj) parentObj.add(entry.obj);
    }
    this.pruneResourceCaches(doc);
    this.syncPaintMarkers(doc);
    this.applyRenderSettings(doc.render);
    this.hasGrassVisible = doc.nodes.some((n) => n.kind === 'mesh' && n.primitive === 'grass' && n.visible);
    this.lightHelperDirty = true;
    this.shadowDirty = true;
    this.applyTool();
    this.refreshEditOverlay();
    this.transform.getHelper().visible = Boolean(this.transform.object);
    if (!this.selectedId || !this.entries.has(this.selectedId)) {
      if (this.selectedId) { this.selectedId = ''; this.transform.detach(); }
    }
    this.outlineDirty = true;
    this.frameDirty = true;
  }

  private pruneResourceCaches(doc: ProjectDoc) {
    const aliveTexIds = new Set<string>();
    const aliveModelSigs = new Set<string>();
    for (const res of doc.resources) {
      if (res.category === 'Texturas') aliveTexIds.add(res.id);
      else if (res.category === 'Modelos') aliveModelSigs.add(`${res.id}:${res.data.byteLength}`);
    }
    for (const [key, tex] of this.textures) {
      const resId = key.slice(0, key.lastIndexOf(':'));
      if (!aliveTexIds.has(resId)) {
        tex?.dispose();
        this.textures.delete(key);
      }
    }
    for (const [sig, promise] of this.modelPromises) {
      if (!aliveModelSigs.has(sig)) {
        this.modelPromises.delete(sig);
        this.loadedModelSources.delete(sig);
        promise.then((src) => this.disposeObject(src)).catch(() => undefined);
      }
    }
  }

  private isDescendant(ancestor: THREE.Object3D, obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = ancestor;
    while (cur) { if (cur === obj) return true; cur = cur.parent; }
    return false;
  }

  private tag(obj: THREE.Object3D, id: string) {
    obj.traverse((o) => { o.userData.nodeId = id; });
  }

  private createEntry(node: SceneNode) {
    if (node.kind === 'mesh') {
      if (node.primitive === 'model') {
        const group = new THREE.Group();
        group.name = node.name;
        const entry: Entry = { id: node.id, kind: 'mesh', node, obj: group, modelGroup: group };
        this.tag(group, node.id);
        this.contentRoot.add(group);
        this.entries.set(node.id, entry);
        return;
      }
      if (node.primitive === 'grass') {
        const densityScale = this.device.tier === 'low' ? 0.45 : this.device.tier === 'medium' ? 0.8 : 1.0;
        const terrains = this.doc?.nodes.filter((n) => n.primitive === 'terrain');
        const matDef = this.materialFor(node);
        const { mesh, uniforms } = buildGrassMesh(node, densityScale, terrains, matDef.color === '#a7b0c0' ? '#6eb846' : matDef.color);
        mesh.userData.nodeId = node.id;
        const entry: Entry = {
          id: node.id, kind: 'mesh', node, obj: mesh, grassUniforms: uniforms,
          geoSignature: geometrySignature(node) + `|${node.scatterItems?.length ?? 0}`,
        };
        this.entries.set(node.id, entry);
        return;
      }
      if (node.primitive === 'tree_pine' || node.primitive === 'tree_oak' || node.primitive === 'bush' || node.primitive === 'palm' || node.primitive === 'water' || node.primitive === 'spawn') {
        const group = buildToolboxPropGroup(node) ?? new THREE.Group();
        group.name = node.name;
        this.tag(group, node.id);
        const entry: Entry = {
          id: node.id, kind: 'mesh', node, obj: group, propGroup: group,
          propSig: geometrySignature(node),
        };
        this.entries.set(node.id, entry);
        return;
      }
      const geo = buildGeometry(node) ?? new THREE.BoxGeometry(1, 1, 1);
      if (node.primitive === 'terrain' && node.biomeEnabled) applyBiomeVertexColors(geo);
      const matDef = this.materialFor(node);
      const mat = makeStandardMaterial(matDef, this.texturesFor(matDef));
      if (node.primitive === 'terrain' && node.biomeEnabled) mat.vertexColors = true;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = node.name;
      mesh.castShadow = node.primitive !== 'plane' && node.primitive !== 'terrain';
      mesh.receiveShadow = true;
      mesh.userData.nodeId = node.id;
      const entry: Entry = {
        id: node.id, kind: 'mesh', node, obj: mesh, material: mat, mesh,
        geoSignature: geometrySignature(node),
        biomeSig: node.biomeEnabled === true,
      };
      if (node.vertexPaint) {
        const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
        if (pos) {
          entry.vpaintBuf = decodeVertexPaint(node.vertexPaint, pos.count);
          const hasPaint = applyVertexPaintColors(geo, entry.vpaintBuf.layers);
          syncDeepPaintOverlay(mesh, hasPaint);
          entry.vpaintSig = `${node.vertexPaint.vertexCount}:${node.vertexPaint.layersB64.length}:${node.vertexPaint.layersB64.slice(-16)}`;
        }
      }
      this.entries.set(node.id, entry);
      return;
    }
    if (node.kind === 'camera') {
      const cam = new THREE.PerspectiveCamera(node.fov ?? 45, 16 / 9, node.near ?? 0.1, node.far ?? 500);
      cam.name = node.name;
      const bodyMat = new THREE.MeshBasicMaterial({ color: 0xa78bfa });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.24), bodyMat);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 0.22, 14, 1, true).rotateX(-Math.PI / 2), bodyMat);
      lens.position.z = -0.23;
      cam.add(body, lens);
      const helper = new THREE.CameraHelper(cam);
      (helper.material as THREE.LineBasicMaterial).transparent = true;
      (helper.material as THREE.LineBasicMaterial).opacity = 0.45;
      const entry: Entry = { id: node.id, kind: 'camera', node, obj: cam, cam, helper, helperType: 'camera' };
      this.helpersRoot.add(helper);
      this.tag(cam, node.id);
      this.entries.set(node.id, entry);
      return;
    }
    if (node.kind === 'light') {
      const entry: Entry = { id: node.id, kind: 'light', node, obj: new THREE.Group() };
      this.entries.set(node.id, entry);
      this.setupLight(entry, node);
      return;
    }
    const group = new THREE.Group();
    group.name = node.name;
    group.userData.nodeId = node.id;
    const entry: Entry = { id: node.id, kind: 'group', node, obj: group };
    this.entries.set(node.id, entry);
  }

  private setupLight(entry: Entry, node: SceneNode) {
    if (entry.obj.parent) entry.obj.parent.remove(entry.obj);
    if (entry.helper) { this.helpersRoot.remove(entry.helper); this.disposeObject(entry.helper); }
    if (entry.target) { this.helpersRoot.remove(entry.target); }
    const type = node.lightType ?? 'directional';
    const color = new THREE.Color(node.color ?? '#ffffff');
    const intensity = Math.max(0, node.intensity ?? 1.5);
    let light: THREE.Light;
    let target: THREE.Object3D | undefined;
    if (type === 'directional') {
      const l = new THREE.DirectionalLight(color, intensity);
      target = new THREE.Object3D();
      target.position.set(0, 0, -1);
      l.target = target;
      light = l;
    } else if (type === 'point') {
      light = new THREE.PointLight(color, intensity, node.distance ?? 15, 2);
    } else {
      const l = new THREE.SpotLight(color, intensity, node.distance ?? 25, node.angle ?? 0.5, node.penumbra ?? 0.35, 2);
      target = new THREE.Object3D();
      target.position.set(0, 0, -1);
      l.target = target;
      light = l;
    }
    light.name = node.name;
    const markerMat = new THREE.MeshBasicMaterial({ color });
    const marker = new THREE.Mesh(new THREE.SphereGeometry(type === 'directional' ? 0.13 : 0.1, 14, 10), markerMat);
    marker.userData.nodeId = entry.id;
    marker.userData.isLightMarker = true;
    light.add(marker);
    if (target) light.add(target);

    if (light instanceof THREE.DirectionalLight || light instanceof THREE.SpotLight || light instanceof THREE.PointLight) {
      const sm = this.limits.shadowMapSize;
      light.shadow.mapSize.set(sm, sm);
      light.shadow.bias = -0.0014;
      light.shadow.normalBias = 0.045;
      const ext = this.limits.shadowExtent;
      const sc = light.shadow.camera;
      if ((sc as THREE.OrthographicCamera).isOrthographicCamera) {
        const oc = sc as THREE.OrthographicCamera;
        oc.left = -ext; oc.right = ext; oc.top = ext; oc.bottom = -ext; oc.near = 0.5; oc.far = 90;
      } else {
        sc.near = 0.5; sc.far = 90;
      }
      sc.updateProjectionMatrix();
    }

    let helper: THREE.Object3D;
    if (type === 'directional') helper = new THREE.DirectionalLightHelper(light as THREE.DirectionalLight, 0.9, color);
    else if (type === 'point') helper = new THREE.PointLightHelper(light as THREE.PointLight, 0.24, color);
    else helper = new THREE.SpotLightHelper(light as THREE.SpotLight, color);
    helper.userData.isLightHelper = true;
    this.helpersRoot.add(helper);
    this.contentRoot.add(light);

    entry.helper = helper;
    entry.helperType = type;
    entry.helperColor = node.color ?? '#ffffff';
    entry.target = target;
    entry.light = light;
    entry.obj = light;
    this.tag(light, entry.id);
    entry.importedMaterials = undefined;
  }

  private updateEntry(entry: Entry, node: SceneNode) {
    entry.node = node;
    entry.obj.name = node.name;

    if (entry.kind === 'mesh' && node.primitive === 'grass') {
      const sig = geometrySignature(node) + `|${node.scatterItems?.length ?? 0}`;
      if (sig !== entry.geoSignature) {
        const oldParent = entry.obj.parent;
        if (oldParent) oldParent.remove(entry.obj);
        this.disposeObject(entry.obj);
        const densityScale = this.device.tier === 'low' ? 0.45 : this.device.tier === 'medium' ? 0.8 : 1.0;
        const terrains = this.doc?.nodes.filter((n) => n.primitive === 'terrain');
        const matDef = this.materialFor(node);
        const { mesh, uniforms } = buildGrassMesh(node, densityScale, terrains, matDef.color === '#a7b0c0' ? '#6eb846' : matDef.color);
        mesh.userData.nodeId = entry.id;
        entry.obj = mesh;
        entry.grassUniforms = uniforms;
        entry.geoSignature = sig;
        if (oldParent) oldParent.add(mesh);
      }
    } else if (entry.kind === 'mesh' && (node.primitive === 'tree_pine' || node.primitive === 'tree_oak' || node.primitive === 'bush' || node.primitive === 'palm' || node.primitive === 'water' || node.primitive === 'spawn')) {
      const sig = geometrySignature(node);
      if (sig !== entry.propSig) {
        const oldParent = entry.obj.parent;
        if (oldParent) oldParent.remove(entry.obj);
        this.disposeObject(entry.obj);
        const group = buildToolboxPropGroup(node) ?? new THREE.Group();
        group.name = node.name;
        this.tag(group, entry.id);
        entry.obj = group;
        entry.propGroup = group;
        entry.propSig = sig;
        if (oldParent) oldParent.add(group);
      }
    } else if (entry.kind === 'mesh' && node.primitive !== 'model') {
      const sig = geometrySignature(node);
      const wantBiome = node.biomeEnabled === true;
      const puddleAmt = this.world.puddleAmount ?? 0.35;
      const vpSig = node.vertexPaint ? `${node.vertexPaint.vertexCount}:${node.vertexPaint.layersB64.length}:${node.vertexPaint.layersB64.slice(-16)}` : '';
      if (sig !== entry.geoSignature || wantBiome !== entry.biomeSig) {
        const geo = buildGeometry(node) ?? new THREE.BoxGeometry(1, 1, 1);
        if (node.primitive === 'terrain' && wantBiome) applyBiomeVertexColors(geo, puddleAmt);
        if (entry.mesh) {
          entry.mesh.geometry.dispose();
          entry.mesh.geometry = geo;
          // Quitar charcos viejos y reconstruir si aplica
          const oldPuddles = entry.mesh.children.filter((c) => c.userData?.isPuddleOverlay);
          for (const op of oldPuddles) { entry.mesh.remove(op); this.disposeObject(op); }
          if (node.primitive === 'terrain' && puddleAmt > 0.03) {
            const pGroup = buildTerrainPuddles(geo, puddleAmt, this.world.sunColor);
            if (pGroup) entry.mesh.add(pGroup);
          }
        }
        entry.geoSignature = sig;
        entry.biomeSig = wantBiome;
        entry.vpaintSig = '';
        entry.vpaintBuf = undefined;
      }
      if (entry.mesh?.geometry && vpSig !== (entry.vpaintSig ?? '')) {
        const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
        if (pos) {
          entry.vpaintBuf = decodeVertexPaint(node.vertexPaint, pos.count);
          const hasPaint = applyVertexPaintColors(entry.mesh.geometry, entry.vpaintBuf.layers);
          syncDeepPaintOverlay(entry.mesh, hasPaint);
          entry.vpaintSig = vpSig;
        }
      }
      // Auto-rig sobre primitivas (p. ej. cápsula/personaje) si se activa
      if (entry.mesh && node.autoRig?.enabled) {
        const rigSig = `${node.autoRig.height}|${node.autoRig.width}|${node.autoRig.minY}`;
        if (!entry.autoRig || entry.autoRigSig !== rigSig) {
          if (entry.autoRig) { entry.autoRig.helper.parent?.remove(entry.autoRig.helper); entry.autoRig = undefined; }
          // Se crea solo helper visual para primitivas sueltas (el SkinnedMesh completo aplica sobre modelos)
        }
        if (entry.autoRig) entry.autoRig.helper.visible = node.autoRig.showHelper !== false;
      }
    }

    if (entry.kind === 'mesh' && node.primitive === 'model') {
      const res = node.modelResourceId ? this.doc?.resources.find((r) => r.id === node.modelResourceId) : undefined;
      if (res) this.ensureModel(entry, res);
      else {
        entry.modelSig = undefined;
        entry.modelGroup?.clear();
        entry.importedMaterials = [];
        entry.mixer?.stopAllAction();
        entry.mixer = undefined;
        entry.clips = undefined;
        entry.autoRig = undefined;
        entry.autoRigSig = undefined;
        entry.rigOn = false;
      }
      /* Selector de clips esqueléticos y velocidad */
      if (entry.mixer && entry.clips?.length) {
        const wantClip = node.activeClip ?? '*';
        const wantSpeed = node.clipSpeed ?? 1;
        if (entry.activeClipName !== wantClip || entry.clipSpeed !== wantSpeed) {
          entry.activeClipName = wantClip;
          entry.clipSpeed = wantSpeed;
          entry.mixer.stopAllAction();
          const chosen = wantClip === '*' ? entry.clips : entry.clips.filter((c) => c.name === wantClip);
          const list = chosen.length ? chosen : [entry.clips[0]];
          for (const clip of list) {
            const act = entry.mixer.clipAction(clip);
            act.timeScale = wantSpeed;
            act.play();
          }
        }
        const rig = node.rigEnabled === true;
        if (entry.rigOn !== rig) {
          entry.rigOn = rig;
          if (!rig) { entry.mixer.setTime(0); entry.mixer.update(0); }
        }
      }
      /* Auto-rig SkinnedMesh real en modelos importados */
      if (entry.modelGroup?.children.length && node.autoRig?.enabled) {
        const rigSig = `${node.autoRig.height}|${node.autoRig.width}|${node.autoRig.minY}|${entry.modelSig ?? ''}`;
        if (entry.autoRigSig !== rigSig) {
          if (entry.autoRig) { entry.autoRig.helper.parent?.remove(entry.autoRig.helper); entry.autoRig = undefined; }
          const runtime = attachAutoRig(entry.modelGroup, node.autoRig);
          if (runtime) { entry.autoRig = runtime; entry.autoRigSig = rigSig; }
        }
        if (entry.autoRig) entry.autoRig.helper.visible = node.autoRig.showHelper !== false;
      } else if (entry.autoRig && !node.autoRig?.enabled) {
        entry.autoRig.helper.visible = false;
      }
      /* Sobreescrituras por submalla interna (ocultar, borrar o recolorear piezas del GLB) */
      const subSig = node.submeshOverrides ? JSON.stringify(node.submeshOverrides) : '';
      if (entry.modelGroup?.children.length && subSig !== (entry.submeshSig ?? '')) {
        this.applySubmeshOverrides(entry, node);
        entry.submeshSig = subSig;
      }
    }

    if (entry.kind === 'camera' && entry.cam) {
      const cam = entry.cam;
      cam.fov = node.fov ?? 45;
      cam.near = node.near ?? 0.1;
      cam.far = node.far ?? 500;
      cam.updateProjectionMatrix();
      (entry.helper as THREE.CameraHelper | undefined)?.update();
    }

    if (entry.kind === 'light') {
      const nextType = node.lightType ?? 'directional';
      const typeChanged = entry.helperType !== nextType;
      if (typeChanged || !entry.light) {
        this.setupLight(entry, node);
      }
      const l = entry.light!;
      l.intensity = Math.max(0, node.intensity ?? 1.5);
      const col = new THREE.Color(node.color ?? '#ffffff');
      l.color.copy(col);
      entry.helperColor = node.color ?? '#ffffff';
      if (l instanceof THREE.PointLight) {
        l.distance = node.distance ?? 15;
        const nextFar = Math.max(5, node.distance || 60);
        if (l.shadow.camera.far !== nextFar) {
          l.shadow.camera.far = nextFar;
          l.shadow.camera.updateProjectionMatrix();
        }
      }
      if (l instanceof THREE.SpotLight) {
        l.distance = node.distance ?? 25;
        l.angle = node.angle ?? 0.5;
        l.penumbra = node.penumbra ?? 0.35;
        const nextFov = Math.min(160, Math.max(10, (node.angle ?? 0.5) * RAD * 2));
        const nextFar = Math.max(5, node.distance || 60);
        if (l.shadow.camera.fov !== nextFov || l.shadow.camera.far !== nextFar) {
          l.shadow.camera.fov = nextFov;
          l.shadow.camera.far = nextFar;
          l.shadow.camera.updateProjectionMatrix();
        }
      }
      const helperObj = entry.helper as (THREE.Object3D & { color?: THREE.Color | string | number }) | undefined;
      if (helperObj && 'color' in helperObj) {
        helperObj.color = col;
      }
      const marker = l.children.find((c) => c.userData.isLightMarker) as THREE.Mesh | undefined;
      if (marker && (marker.material as THREE.MeshBasicMaterial)) (marker.material as THREE.MeshBasicMaterial).color.copy(col);
      const render = this.viewMode === 'Renderizado';
      const allowShadows = (this.doc?.render?.shadows ?? true) && render;
      if (l instanceof THREE.DirectionalLight || l instanceof THREE.SpotLight || l instanceof THREE.PointLight) {
        l.castShadow = allowShadows && node.castShadow !== false;
      }
    }

    /* Transformaciones locales (no pisar el objeto mientras se arrastra el gizmo o se simula con Rapier) */
    if (entry.id !== this.draggingId && !this.simActiveIds.has(entry.id)) {
      entry.obj.position.set(node.position.x, node.position.y, node.position.z);
      entry.obj.rotation.set(node.rotation.x * DEG, node.rotation.y * DEG, node.rotation.z * DEG, 'XYZ');
      entry.obj.scale.set(node.scale.x || 0.001, node.scale.y || 0.001, node.scale.z || 0.001);
    }
    entry.obj.visible = node.visible;
    if (entry.helper) entry.helper.visible = node.visible;

    /* Materiales (solo mallas procedurales estándar) */
    if (entry.kind === 'mesh' && entry.material && node.primitive !== 'model' && node.primitive !== 'grass') {
      const def = this.materialFor(node);
      applyStandardMaterial(entry.material, def, this.texturesFor(def));
      const hasVertexColors = Boolean(entry.mesh?.geometry?.attributes.color);
      if (entry.material.vertexColors !== hasVertexColors) {
        entry.material.vertexColors = hasVertexColors;
        entry.material.needsUpdate = true;
      }
      entry.material.wireframe = this.viewMode === 'Alámbrico';
    }
    if (entry.kind === 'mesh' && node.primitive === 'model') {
      this.applyWireframeToModel(entry);
    }

    /* Emisor de partículas VFX adjunto al nodo */
    const pSpec = node.particles;
    const wantP = Boolean(pSpec?.enabled && node.visible);
    const pSig = wantP ? `${pSpec!.preset}|${pSpec!.count}|${pSpec!.size}|${pSpec!.speed}|${pSpec!.spread}|${pSpec!.color}` : '';
    if (pSig !== (entry.particleSig ?? '')) {
      if (entry.particlePoints) {
        entry.obj.remove(entry.particlePoints);
        entry.particlePoints.geometry.dispose();
        (entry.particlePoints.material as THREE.Material).dispose();
        entry.particlePoints = undefined;
        entry.particleVels = undefined;
      }
      entry.particleSig = pSig;
      if (wantP && pSpec) {
        const built = buildEmitterPoints(pSpec);
        entry.particlePoints = built.points;
        entry.particleVels = built.vels;
        entry.obj.add(built.points);
      }
    }
  }

  private materialFor(node: SceneNode): MaterialDef {
    const doc = this.doc;
    if (!doc) return FALLBACK_MATERIAL;
    if (node.materialId) {
      const hit = this.materialById.get(node.materialId);
      if (hit) return hit;
    }
    return doc.materials[0] ?? FALLBACK_MATERIAL;
  }

  private textureKey(resourceId: string, srgb: boolean) {
    return `${resourceId}:${srgb ? 'srgb' : 'lin'}`;
  }

  private texturesFor(def: MaterialDef): {
    map: THREE.Texture | null;
    normalMap: THREE.Texture | null;
    bumpMap: THREE.Texture | null;
    roughnessMap: THREE.Texture | null;
    metalnessMap: THREE.Texture | null;
    aoMap: THREE.Texture | null;
    displacementMap: THREE.Texture | null;
  } {
    let map = def.mapResourceId ? this.getTexture(def.mapResourceId, true) : null;
    let normalMap = def.normalMapResourceId ? this.getTexture(def.normalMapResourceId, false) : null;
    let bumpMap: THREE.Texture | null = null;
    if (!map || !normalMap) {
      const kind = def.proceduralTex ?? inferProceduralTex(def.name);
      if (kind !== 'none') {
        const proc = getProceduralTexture(kind);
        if (proc) {
          if (!map) map = proc.map;
          if (!normalMap) normalMap = proc.normalMap;
          // Evita cargar simultáneamente normalMap y bumpMap (ahorra 1 muestreo + derivadas por píxel).
          if (!normalMap) bumpMap = proc.bumpMap;
        }
      }
    }
    return {
      map,
      normalMap,
      bumpMap,
      roughnessMap: def.roughnessMapResourceId ? this.getTexture(def.roughnessMapResourceId, false) : null,
      metalnessMap: def.metalnessMapResourceId ? this.getTexture(def.metalnessMapResourceId, false) : null,
      aoMap: def.aoMapResourceId ? this.getTexture(def.aoMapResourceId, false) : null,
      displacementMap: def.displacementMapResourceId ? this.getTexture(def.displacementMapResourceId, false) : null,
    };
  }

  private getTexture(resourceId: string, srgb: boolean): THREE.Texture | null {
    const key = this.textureKey(resourceId, srgb);
    if (this.textures.has(key)) return this.textures.get(key) ?? null;
    if (this.pendingTextures.has(key)) return null;
    const res = this.doc?.resources.find((r) => r.id === resourceId && r.category === 'Texturas');
    if (!res) return null;
    this.pendingTextures.add(key);
    loadTextureFromBytes(res.data, res.mime, srgb)
      .then((tex) => { if (!this.disposed) this.textures.set(key, tex); })
      .catch(() => { if (!this.disposed) this.textures.set(key, null as unknown as THREE.Texture); })
      .finally(() => {
        this.pendingTextures.delete(key);
        if (!this.disposed) this.refreshAllMaterials();
      });
    return null;
  }

  private refreshAllMaterials() {
    if (!this.doc) return;
    for (const entry of this.entries.values()) {
      if (entry.kind === 'mesh' && entry.material && entry.node.primitive !== 'model') {
        const def = this.materialFor(entry.node);
        applyStandardMaterial(entry.material, def, this.texturesFor(def));
        entry.material.wireframe = this.viewMode === 'Alámbrico';
      }
    }
  }

  private ensureModel(entry: Entry, res: { id: string; name: string; data: Uint8Array }) {
    const sig = `${res.id}:${res.data.byteLength}`;
    if (entry.modelSig === sig) return;
    entry.modelSig = sig;
    entry.modelGroup?.clear();
    entry.importedMaterials = [];
    entry.mixer?.stopAllAction();
    entry.mixer = undefined;
    entry.rigOn = false;
    let promise = this.modelPromises.get(sig);
    if (!promise) {
      promise = loadModelObject(res);
      this.modelPromises.set(sig, promise);
    }
    promise.then((source) => {
      if (this.disposed || !this.entries.has(entry.id) || entry.modelSig !== sig) return;
      this.loadedModelSources.set(sig, source);
      const clone = cloneModelObject(source);
      const collected: THREE.Material[] = [];
      let subIdx = 0;
      clone.traverse((o) => {
        o.userData.nodeId = entry.id;
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material) {
          m.userData.submeshKey = m.name ? `${m.name}#${subIdx}` : `Pieza_${subIdx}`;
          subIdx += 1;
          const src = Array.isArray(m.material) ? m.material : [m.material];
          const cloned = src.map((mt) => mt.clone());
          m.material = Array.isArray(m.material) ? cloned : cloned[0];
          cloned.forEach((mt) => { if (!collected.includes(mt)) collected.push(mt); });
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      entry.modelGroup?.add(clone);
      entry.importedMaterials = collected;
      /* Rig: si el GLB trae clips esqueléticos se preparan con soporte de selector de clip y velocidad. */
      const clips = (source as RiggedObject).tromarClips ?? [];
      entry.mixer?.stopAllAction();
      entry.mixer = undefined;
      entry.clips = clips;
      entry.rigOn = false;
      entry.activeClipName = entry.node.activeClip ?? '*';
      entry.clipSpeed = entry.node.clipSpeed ?? 1;
      if (clips.length) {
        const mixer = new THREE.AnimationMixer(clone);
        const want = entry.activeClipName;
        const chosen = want === '*' ? clips : clips.filter((c) => c.name === want);
        for (const clip of (chosen.length ? chosen : [clips[0]])) {
          const act = mixer.clipAction(clip);
          act.timeScale = entry.clipSpeed;
          act.play();
        }
        mixer.setTime(0);
        entry.mixer = mixer;
        entry.rigOn = entry.node.rigEnabled === true;
      }
      /* Auto-rig si estaba guardado en el proyecto */
      if (entry.node.autoRig?.enabled && entry.modelGroup) {
        const runtime = attachAutoRig(entry.modelGroup, entry.node.autoRig);
        if (runtime) {
          entry.autoRig = runtime;
          entry.autoRigSig = `${entry.node.autoRig.height}|${entry.node.autoRig.width}|${entry.node.autoRig.minY}|${sig}`;
        }
      }
      this.applySubmeshOverrides(entry, entry.node);
      if (entry.node.vertexPaint) {
        const pm = this.primaryMeshOf(entry);
        const pos = pm?.geometry?.attributes.position as THREE.BufferAttribute | undefined;
        if (pm && pos) {
          entry.vpaintBuf = decodeVertexPaint(entry.node.vertexPaint, pos.count);
          const hasPaint = applyVertexPaintColors(pm.geometry, entry.vpaintBuf.layers);
          syncDeepPaintOverlay(pm, hasPaint);
        }
      }
      this.applyWireframeToModel(entry);
      this.scene.updateMatrixWorld(true);
      this.outlineDirty = true;
      this.frameDirty = true;
    }).catch((err) => {
      entry.modelSig = undefined;
      console.warn('[TROMAR] No se pudo cargar el modelo', res.name, err);
    });
  }

  private applyWireframeToModel(entry: Entry) {
    if (!entry.importedMaterials) return;
    const wire = this.viewMode === 'Alámbrico';
    for (const m of entry.importedMaterials) {
      const anyM = m as THREE.Material & { wireframe?: boolean };
      if ('wireframe' in anyM) anyM.wireframe = wire;
    }
  }

  private removeEntry(id: string) {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (this.transform.object === entry.obj) this.transform.detach();
    if (entry.obj.parent) entry.obj.parent.remove(entry.obj);
    if (entry.helper) { this.helpersRoot.remove(entry.helper); this.disposeObject(entry.helper); }
    if (entry.target) this.helpersRoot.remove(entry.target);
    if (entry.kind === 'mesh' && entry.node.primitive === 'model') {
      entry.mixer?.stopAllAction();
      entry.mixer = undefined;
      entry.importedMaterials?.forEach((m) => m.dispose());
    } else {
      this.disposeObject(entry.obj);
    }
    this.entries.delete(id);
  }

  private disposeObject(obj: THREE.Object3D) {
    obj.traverse((o) => {
      // Las manchas de pintura comparten geometría/material globales: no se destruyen con el nodo.
      if (o.userData?.isPaintOverlay || o.userData?.isEditOverlay) return;
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((m) => m.dispose());
    });
  }

  private applySubmeshOverrides(entry: Entry, node: SceneNode) {
    const ov = node.submeshOverrides;
    entry.modelGroup?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.userData?.submeshKey) return;
      const rule = ov?.[m.userData.submeshKey as string];
      if (!rule) { m.visible = true; return; }
      m.visible = rule.deleted ? false : rule.visible !== false;
      if (rule.color && !Array.isArray(m.material) && (m.material as THREE.MeshStandardMaterial).color) {
        (m.material as THREE.MeshStandardMaterial).color.set(rule.color);
      }
    });
    this.outlineDirty = true;
    this.frameDirty = true;
  }

  setSelected(id: string) {
    this.selectedId = id;
    this.applyTool();
    this.refreshEditOverlay();
    this.outlineDirty = true;
    this.frameDirty = true;
  }

  setTool(tool: GizmoTool, space: TransformSpace) {
    this.tool = tool;
    this.space = space;
    this.applyTool();
  }

  private applyTool() {
    const entry = this.selectedId ? this.entries.get(this.selectedId) : null;
    if (!entry || this.tool === 'select' || entry.node.locked) {
      this.transform.detach();
      this.transform.getHelper().visible = false;
      return;
    }
    if (this.transform.object !== entry.obj) this.transform.attach(entry.obj);
    const mode = this.tool === 'move' ? 'translate' : this.tool === 'rotate' ? 'rotate' : 'scale';
    this.transform.setMode(mode);
    this.transform.setSpace(this.space === 'Local' ? 'local' : 'world');
    this.transform.getHelper().visible = true;
  }

  setView(viewMode: ViewMode, projection: Projection, gridOn: boolean) {
    const modeChanged = viewMode !== this.viewMode;
    this.viewMode = viewMode;
    this.gridRoot.visible = gridOn;
    this.frameDirty = true;

    if (projection !== this.projection) this.setProjection(projection);

    if (modeChanged) {
      const wire = viewMode === 'Alámbrico';
      for (const entry of this.entries.values()) {
        if (entry.material) {
          entry.material.wireframe = wire;
          entry.material.needsUpdate = true;
        }
        this.applyWireframeToModel(entry);
      }
      const gridMats = this.gridRoot.children.flatMap((g) => {
        const m = (g as THREE.Mesh | THREE.LineSegments).material;
        return Array.isArray(m) ? m : m ? [m] : [];
      });
      gridMats.forEach((m) => { m.needsUpdate = true; });
    }
    this.applyRenderSettings(this.doc?.render);
  }

  private applyEffectiveDpr() {
    const base = Math.min(window.devicePixelRatio || 1, this.limits.maxDpr);
    const total = Math.max(0.35, Math.min(2, this.renderScaleUser * this.autoScale));
    const dpr = Math.max(0.35, base * total);
    if (Math.abs(dpr - this.lastDprApplied) > 0.004) {
      this.lastDprApplied = dpr;
      this.renderer.setPixelRatio(dpr);
      this.resize();
    }
  }

  /**
   * Controlador adaptativo de resolución: si los FPS caen por debajo del objetivo
   * del dispositivo reduce la escala interna (hasta 0.5x) y la recupera poco a poco
   * cuando sobra rendimiento, sin tocar el ajuste manual del usuario.
   */
  private autoTune(fps: number) {
    if (!this.autoQualityOn) return;
    if (this.perfCooldown > 0) { this.perfCooldown -= 1; return; }
    const target = this.device.targetFps;
    // Baja resolución interna solo cuando la GPU no sostiene los FPS objetivo; mantiene 1.0x cuando sobra potencia
    const minScale = this.device.tier === 'low' ? 0.65 : this.device.tier === 'medium' ? 0.72 : 0.8;
    if (fps < target * 0.9) {
      this.perfLowStreak += 1;
      this.perfHighStreak = 0;
    } else if (fps >= target + 10) {
      this.perfHighStreak += 1;
      this.perfLowStreak = 0;
    } else {
      this.perfLowStreak = 0;
      this.perfHighStreak = 0;
    }

    if (this.perfLowStreak >= 2 && this.autoScale > minScale) {
      const drop = fps < target * 0.5 ? 0.2 : fps < target * 0.75 ? 0.14 : 0.08;
      this.autoScale = Math.max(minScale, round(this.autoScale - drop, 3));
      this.perfLowStreak = 0;
      this.perfHighStreak = 0;
      this.perfCooldown = 1;
      this.applyEffectiveDpr();
    } else if (this.perfHighStreak >= 6 && this.autoScale < 1) {
      this.autoScale = Math.min(1, round(this.autoScale + 0.06, 3));
      this.perfLowStreak = 0;
      this.perfHighStreak = 0;
      this.perfCooldown = 3;
      this.applyEffectiveDpr();
    }
  }

  private syncWorldDome(world: WorldSettings, domeOn: boolean) {
    if (!domeOn) {
      if (this.skyDome) this.skyDome.visible = false;
      if (this.sunFlare) this.sunFlare.visible = false;
      return;
    }
    if (!this.sunFlare && typeof document !== 'undefined') {
      const sz = 256;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d')!;
      const h = sz / 2;
      // Corona radial suave (efecto bombillo / sol directo)
      const g = ctx.createRadialGradient(h, h, 2, h, h, h);
      g.addColorStop(0.0, 'rgba(255,255,245,1.0)');
      g.addColorStop(0.14, 'rgba(255,240,198,0.82)');
      g.addColorStop(0.42, 'rgba(255,204,128,0.22)');
      g.addColorStop(1.0, 'rgba(255,180,90,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, sz, sz);
      // Rayos estrella finos (starburst)
      ctx.save();
      ctx.translate(h, h);
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4);
        const rg = ctx.createLinearGradient(0, 0, h, 0);
        rg.addColorStop(0, 'rgba(255,250,230,0.55)');
        rg.addColorStop(0.55, 'rgba(255,220,160,0.12)');
        rg.addColorStop(1, 'rgba(255,200,120,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, i % 2 === 0 ? -2.2 : -1.2, h, i % 2 === 0 ? 4.4 : 2.4);
      }
      // Motas/partículas brillantes suaves alrededor del destello
      for (let i = 0; i < 18; i++) {
        const a = i * 2.39996;
        const rr = 22 + (i % 7) * 14;
        const mx = Math.cos(a) * rr, my = Math.sin(a) * rr;
        const mr = 1.6 + (i % 3) * 1.4;
        const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr * 2);
        mg.addColorStop(0, 'rgba(255,248,220,0.75)');
        mg.addColorStop(1, 'rgba(255,210,140,0)');
        ctx.fillStyle = mg;
        ctx.beginPath(); ctx.arc(mx, my, mr * 2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      const flareTex = new THREE.CanvasTexture(c);
      flareTex.colorSpace = THREE.SRGBColorSpace;
      this.sunFlareMat = new THREE.SpriteMaterial({
        map: flareTex,
        color: 0xfff5e0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        fog: false,
      });
      this.sunFlare = new THREE.Sprite(this.sunFlareMat);
      this.sunFlare.name = 'DestelloSol';
      this.sunFlare.renderOrder = 30;
      this.sunFlare.frustumCulled = false;
      this.sunFlare.raycast = () => undefined;
      this.scene.add(this.sunFlare);
    }
    if (!this.skyDome) {
      const geo = new THREE.SphereGeometry(360, 32, 16);
      const u = {
        uTop: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uBottom: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color() },
        uSunSize: { value: 0.001 },
        uSunOn: { value: 1 },
        uStars: { value: 0 },
        uClouds: { value: 0 },
        uCoverage: { value: 0.5 },
        uDensity: { value: 0.6 },
        uCloudScale: { value: 1 },
        uCloudColor: { value: new THREE.Color() },
        uCloudShadow: { value: new THREE.Color() },
        uTime: { value: 0 },
        uHaze: { value: 0.3 },
        uCloudOct: { value: 3 },
        uSunShafts: { value: 0.6 },
        uScatter: { value: 0.65 },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'DomoCielo';
      mesh.frustumCulled = false;
      mesh.renderOrder = -20;
      mesh.raycast = () => undefined; // el domo nunca intercepta clics ni pincel
      this.scene.add(mesh);
      this.skyDome = mesh;
      this.skyUniforms = u;
    }
    this.skyDome.visible = true;
    const u = this.skyUniforms!;
    const setColor = (key: string, hex: string) => (u[key].value as THREE.Color).set(hex);
    setColor('uTop', world.skyTop);
    setColor('uHorizon', world.skyHorizon);
    setColor('uBottom', world.skyBottom);
    const sd = sunDirection(world);
    (u.uSunDir.value as THREE.Vector3).set(sd.x, sd.y, sd.z);
    setColor('uSunColor', world.sunColor);
    (u.uSunSize as { value: number }).value = Math.max(0.00002, 1 - Math.cos(Math.max(0.004, world.sunSize)));
    (u.uSunOn as { value: number }).value = world.sunEnabled ? 1 : 0;
    (u.uStars as { value: number }).value = world.stars;
    (u.uClouds as { value: number }).value = world.cloudsEnabled ? 1 : 0;
    (u.uCoverage as { value: number }).value = world.cloudCoverage;
    (u.uDensity as { value: number }).value = world.cloudDensity;
    (u.uCloudScale as { value: number }).value = world.cloudScale;
    setColor('uCloudColor', world.cloudColor);
    setColor('uCloudShadow', world.cloudShadow);
    (u.uHaze as { value: number }).value = world.horizonHaze;
    (u.uCloudOct as { value: number }).value = this.limits.skyOctaves;
    (u.uSunShafts as { value: number }).value = world.sunShafts ?? 0.6;
    (u.uScatter as { value: number }).value = world.atmosphereScatter ?? 0.65;
    (u.uTime as { value: number }).value = this.worldTime;
  }

  private applyRenderSettings(raw?: RenderSettings) {
    const rs = raw ?? DEFAULT_RENDER_SETTINGS;
    const render = this.viewMode === 'Renderizado';
    const world = normalizeWorldSettings(this.doc?.world);
    this.world = world;
    if (typeof world.timeOfDay === 'number' && !world.dayNightEnabled) {
      this.dayNightTime = world.timeOfDay;
    }
    if (!this.postFx && rs.qualityPreset !== 'low' && (rs.qualityPreset === 'high' || rs.qualityPreset === 'ultra' || this.device.tier !== 'low') && (rs.bloomEnabled || rs.vignetteEnabled)) {
      const parent = this.canvas.parentElement;
      const w = Math.max(1, Math.floor(parent?.clientWidth ?? this.canvas.clientWidth ?? 1));
      const h = Math.max(1, Math.floor(parent?.clientHeight ?? this.canvas.clientHeight ?? 1));
      this.postFx = new PostFxPipeline(this.renderer, this.scene, this.camera, w, h);
    }
    const domeOn = world.skyPreset !== 'studio';
    const sunOn = domeOn && world.sunEnabled;

    /* Cielo procedural / fondo */
    this.syncWorldDome(world, domeOn);
    if (domeOn) {
      this.renderer.setClearColor(new THREE.Color(world.skyBottom), 1);
      this.scene.background = null;
    } else if (rs.useCustomBg) {
      this.renderer.setClearColor(new THREE.Color(rs.background), 1);
      this.scene.background = new THREE.Color(rs.background);
    } else {
      this.renderer.setClearColor(0x000000, 0);
      this.scene.background = null;
    }

    /* Tone mapping y exposición */
    const tm = rs.toneMapping === 'ACESFilmic'
      ? THREE.ACESFilmicToneMapping
      : rs.toneMapping === 'Reinhard'
        ? THREE.ReinhardToneMapping
        : rs.toneMapping === 'Linear'
          ? THREE.LinearToneMapping
          : THREE.NoToneMapping;
    if (this.renderer.toneMapping !== tm) {
      this.renderer.toneMapping = tm;
      this.refreshAllMaterials();
    }
    this.renderer.toneMappingExposure = rs.exposure;

    /* Niebla */
    if (rs.fogEnabled) {
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.set(rs.fogColor);
        this.scene.fog.near = rs.fogNear;
        this.scene.fog.far = Math.max(rs.fogNear + 1, rs.fogFar);
      } else {
        this.scene.fog = new THREE.Fog(rs.fogColor, rs.fogNear, Math.max(rs.fogNear + 1, rs.fogFar));
      }
    } else {
      this.scene.fog = null;
    }

    /* Luz ambiental hemisférica y luz solar acopladas dinámicamente a la altura del sol */
    let hasUserLight = false;
    for (const e of this.entries.values()) {
      if (e.kind === 'light' && e.node.visible) { hasUserLight = true; break; }
    }
    const dir = sunDirection(world);
    this.cachedSunDir = dir;
    const wRad = ((world.windDirection ?? 35) * Math.PI) / 180;
    this.scratchWindDir.set(Math.cos(wRad), Math.sin(wRad));
    const sunsetFactor = Math.max(0, Math.min(1, 1 - dir.y * 2.2));
    const effectiveSunCol = new THREE.Color(world.sunColor);
    if (sunOn && sunsetFactor > 0.05) effectiveSunCol.lerp(new THREE.Color('#ff8842'), sunsetFactor * 0.48);

    const hemiSky = new THREE.Color(rs.hemiSkyColor);
    const hemiGnd = new THREE.Color(rs.hemiGroundColor);
    // Rebote de luz indirecta: tiñe ligeramente la luz del suelo según la plataforma/piso visible
    for (const e of this.entries.values()) {
      if (e.kind === 'mesh' && e.node.visible && (e.node.primitive === 'plane' || e.node.primitive === 'terrain')) {
        const fMat = this.materialFor(e.node);
        hemiGnd.lerp(new THREE.Color(fMat.color), 0.35);
        break;
      }
    }
    if (sunOn) {
      hemiSky.lerp(effectiveSunCol, 0.18 + sunsetFactor * 0.25);
      hemiGnd.lerp(new THREE.Color(world.skyBottom), 0.22);
    }
    this.hemi.color.copy(hemiSky);
    this.hemi.groundColor.copy(hemiGnd);
    if (domeOn) {
      this.hemi.intensity = render ? rs.hemiIntensity * 0.72 : rs.hemiIntensity * 0.92;
      this.editorKey.intensity = render ? 0 : hasUserLight ? 0.18 : 0.6;
    } else {
      this.hemi.intensity = render ? rs.hemiIntensity * 0.85 : hasUserLight ? rs.hemiIntensity * 0.75 : rs.hemiIntensity * 1.05;
      this.editorKey.intensity = render ? (hasUserLight ? 0 : 1.05) : hasUserLight ? 0.45 : 1.65;
    }

    /* Sol procedural del mundo */
    this.sunLight.color.copy(effectiveSunCol);
    this.sunLight.intensity = sunOn ? world.sunIntensity * (render ? 0.95 : 0.85) * (1 - sunsetFactor * 0.2) : 0;
    this.sunLight.position.set(dir.x * 60, Math.max(2, dir.y * 60), dir.z * 60);
    this.sunLight.target.position.set(0, 0, 0);
    this.sunLight.target.updateMatrixWorld(true);
    this.sunLight.visible = sunOn;

    /* Reflejos dinámicos PBR / agua / charcos */
    const refStr = world.reflectionStrength ?? 1.0;
    if ('environmentIntensity' in this.scene) {
      (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = Math.max(0, Math.min(2.5, refStr));
    }

    /* Sombras: prioriza Directional/Spot antes que PointLight (que cuesta 6 caras de cubemap) */
    const shadowsOn = render && rs.shadows;
    this.renderer.shadowMap.enabled = shadowsOn;
    if (shadowsOn) this.shadowDirty = true;
    let shadowBudget = this.limits.maxShadowLights;
    this.sunLight.castShadow = shadowsOn && sunOn && shadowBudget > 0;
    if (this.sunLight.castShadow) shadowBudget -= 1;
    for (const entry of this.entries.values()) {
      const l = entry.light;
      if (l instanceof THREE.DirectionalLight || l instanceof THREE.SpotLight) {
        const want = shadowsOn && entry.node.castShadow !== false;
        const allowed = want && shadowBudget > 0;
        l.castShadow = allowed;
        if (allowed) shadowBudget -= 1;
      }
    }
    for (const entry of this.entries.values()) {
      const l = entry.light;
      if (l instanceof THREE.PointLight) {
        // Solo permite sombra en PointLight en perfil potente y si queda presupuesto
        const want = shadowsOn && this.device.tier === 'high' && entry.node.castShadow !== false;
        const allowed = want && shadowBudget > 0;
        l.castShadow = allowed;
        if (allowed) shadowBudget -= 1;
      }
    }

    /* Entorno IBL (desactivado en perfiles básicos para ahorrar relleno) */
    const useIbl = render && rs.iblEnabled && this.limits.ibl;
    if (useIbl) {
      if (!this.envRT) {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        pmrem.dispose();
      }
      this.scene.environment = this.envRT.texture;
    } else {
      this.scene.environment = null;
    }

    /* Escala de render / resolución GPU adaptativa */
    this.renderScaleUser = Math.max(0.5, Math.min(2, rs.renderScale ?? 1));
    if (Math.abs(this.renderScaleUser - this.lastUserScale) > 0.001) {
      this.lastUserScale = this.renderScaleUser;
      this.autoScale = 1;
      this.perfLowStreak = 0;
      this.perfHighStreak = 0;
    }
    const autoOn = rs.autoQuality !== false;
    this.autoQualityOn = autoOn;
    if (!autoOn) this.autoScale = 1;
    this.applyEffectiveDpr();

    /* FPS sin límite (bypass VSync vía MessageChannel) */
    const nextUncapped = rs.fpsUncapped === true;
    if (nextUncapped !== this.uncapped) {
      this.uncapped = nextUncapped;
      this.startLoop();
    }
  }

  private setProjection(projection: Projection) {
    const target = this.orbit.target.clone();
    const dir = this.camera.position.clone().sub(target);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0.8, 1);
    dir.normalize();

    if (projection === 'Ortográfica') {
      const dist = Math.max(0.5, this.camera.position.distanceTo(target));
      this.orthoHalfHeight = Math.max(0.2, dist * Math.tan((this.perspCam.fov * DEG) / 2));
      this.orthoCam.position.copy(target).addScaledVector(dir, dist);
      this.orthoCam.zoom = 1;
      this.orthoCam.near = 0.01;
      this.orthoCam.far = Math.max(5000, dist * 20);
      this.applyOrthoFrustum();
      this.camera = this.orthoCam;
    } else {
      const visibleHalf = this.orthoHalfHeight / Math.max(0.01, this.orthoCam.zoom);
      const dist = visibleHalf / Math.tan((this.perspCam.fov * DEG) / 2);
      this.perspCam.position.copy(target).addScaledVector(dir, Math.max(0.3, dist));
      this.perspCam.aspect = this.aspect;
      this.perspCam.near = 0.05;
      this.perspCam.far = 5000;
      this.perspCam.updateProjectionMatrix();
      this.camera = this.perspCam;
    }
    this.projection = projection;
    this.orbit.object = this.camera;
    this.transform.camera = this.camera;
    this.orbit.target.copy(target);
    this.orbit.update();
    this.lastTriad = '';
  }

  focusSelection(selectedOnly = true) {
    const box = new THREE.Box3();
    const entries = [...this.entries.values()].filter((e) => e.node.visible);
    const selected = this.selectedId ? this.entries.get(this.selectedId) : null;
    const targets = selectedOnly && selected ? [selected] : entries;
    let fallbackPoint: THREE.Vector3 | null = null;
    for (const entry of targets) {
      if (entry.kind === 'mesh' && entry.node.primitive === 'model' && !entry.modelGroup?.children.length) continue;
      if (entry.kind === 'mesh' || entry.kind === 'group') {
        const b = new THREE.Box3().setFromObject(entry.obj);
        if (!b.isEmpty()) box.union(b);
      } else if (entry.kind === 'camera' || entry.kind === 'light') {
        if (selected && entry.id === selected.id) {
          fallbackPoint = entry.obj.getWorldPosition(new THREE.Vector3());
        }
      }
    }
    if (box.isEmpty()) {
      if (fallbackPoint) {
        box.setFromCenterAndSize(fallbackPoint, new THREE.Vector3(1.2, 1.2, 1.2));
      } else if (selected) {
        const p = selected.obj.getWorldPosition(new THREE.Vector3());
        box.setFromCenterAndSize(p, new THREE.Vector3(1.2, 1.2, 1.2));
      } else {
        this.resetCamera();
        return;
      }
    }
    this.frameBox(box);
  }

  private frameBox(box: THREE.Box3) {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(0.35, size.length() / 2) * 1.25;
    const dir = this.camera.position.clone().sub(this.orbit.target);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0.8, 1);
    dir.normalize();
    this.orbit.target.copy(center);

    if (this.camera === this.perspCam) {
      const vFov = this.perspCam.fov * DEG;
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.2, this.aspect));
      const dist = radius / Math.sin(Math.min(vFov, hFov) / 2);
      this.perspCam.position.copy(center).addScaledVector(dir, Math.max(0.5, dist));
      this.perspCam.near = Math.max(0.01, dist / 200);
      this.perspCam.far = Math.max(2000, dist * 40);
      this.perspCam.updateProjectionMatrix();
    } else {
      this.orthoHalfHeight = radius;
      this.orthoCam.zoom = 1;
      this.orthoCam.position.copy(center).addScaledVector(dir, 30);
      this.orthoCam.near = 0.01;
      this.orthoCam.far = 5000;
      this.applyOrthoFrustum();
    }
    this.orbit.update();
    this.lastTriad = '';
  }

  resetCamera() {
    const target = new THREE.Vector3(0, 0.5, 0);
    const dir = new THREE.Vector3(6, 4, 7).normalize();
    this.orbit.target.copy(target);
    if (this.camera === this.perspCam) {
      this.perspCam.position.copy(target).addScaledVector(dir, 10.2);
      this.perspCam.near = 0.05;
      this.perspCam.far = 5000;
      this.perspCam.updateProjectionMatrix();
    } else {
      this.orthoHalfHeight = 4.2;
      this.orthoCam.zoom = 1;
      this.orthoCam.position.copy(target).addScaledVector(dir, 30);
      this.orthoCam.near = 0.01;
      this.orthoCam.far = 5000;
      this.applyOrthoFrustum();
    }
    this.orbit.update();
    this.lastTriad = '';
  }

  capture(): string {
    this.scene.updateMatrixWorld(true);
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }

  /** Aplica poses mundiales (Rapier) directamente sobre Three.js sin re-renderizar React. */
  applyWorldPoses(poses: { id: string; position: Vec3; rotation: Vec3 }[]) {
    for (const pose of poses) {
      const entry = this.entries.get(pose.id);
      if (!entry) continue;
      this.simActiveIds.add(pose.id);
      const obj = entry.obj;
      const parent = obj.parent;
      if (!parent || parent === this.contentRoot) {
        obj.position.set(pose.position.x, pose.position.y, pose.position.z);
        obj.rotation.set(pose.rotation.x * DEG, pose.rotation.y * DEG, pose.rotation.z * DEG, 'XYZ');
      } else {
        parent.updateWorldMatrix(true, false);
        obj.updateWorldMatrix(true, false);
        obj.matrixWorld.decompose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.scratchPos.set(pose.position.x, pose.position.y, pose.position.z);
        this.scratchEuler.set(pose.rotation.x * DEG, pose.rotation.y * DEG, pose.rotation.z * DEG, 'XYZ');
        this.scratchQuat.setFromEuler(this.scratchEuler);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.scratchInvParent.copy(parent.matrixWorld).invert().multiply(this.scratchMat);
        this.scratchInvParent.decompose(this.scratchPos, this.scratchQuat, this.scratchScale);
        obj.position.copy(this.scratchPos);
        obj.quaternion.copy(this.scratchQuat);
      }
      obj.updateMatrixWorld(true);
    }
    if (poses.length > 0) this.shadowDirty = true;
  }

  /** Libera los overrides de simulación física / animación / Play Mode y sincroniza `this.doc`. */
  clearSimOverrides() {
    if (!this.simActiveIds.size) return;
    this.shadowDirty = true;
    const ids = [...this.simActiveIds];
    this.simActiveIds.clear();
    for (const id of ids) {
      const entry = this.entries.get(id);
      if (!entry) continue;
      const n = entry.node;
      entry.obj.position.set(n.position.x, n.position.y, n.position.z);
      entry.obj.rotation.set(n.rotation.x * DEG, n.rotation.y * DEG, n.rotation.z * DEG, 'XYZ');
      entry.obj.scale.set(n.scale.x || 0.001, n.scale.y || 0.001, n.scale.z || 0.001);
      entry.obj.updateMatrixWorld(true);
    }
  }

  /** Aplica transforms locales directamente sobre Three.js (animación y scripting a 60+ FPS sin React). */
  applyLocalTransforms(items: { id: string; position: Vec3; rotation: Vec3; scale: Vec3 }[]) {
    for (const item of items) {
      const entry = this.entries.get(item.id);
      if (!entry) continue;
      this.simActiveIds.add(item.id);
      const obj = entry.obj;
      obj.position.set(item.position.x, item.position.y, item.position.z);
      obj.rotation.set(item.rotation.x * DEG, item.rotation.y * DEG, item.rotation.z * DEG, 'XYZ');
      obj.scale.set(Math.max(0.001, item.scale.x), Math.max(0.001, item.scale.y), Math.max(0.001, item.scale.z));
      obj.updateMatrixWorld(true);
    }
  }

  setActiveCameraNode(nodeId: string | null) {
    this.activeCamNodeId = nodeId;
    this.lastTriad = '';
    if (nodeId || this.povActive) {
      this.helpersRoot.visible = false;
      this.transform.getHelper().visible = false;
      this.outline.visible = false;
    } else {
      this.helpersRoot.visible = true;
      this.applyTool();
    }
  }

  setPovMode(enabled: boolean, startPos?: Vec3) {
    this.povActive = enabled;
    this.povExternalPhysics = false;
    this.povDragging = false;
    this.povLookPtrId = null;
    this.povKeys.clear();
    this.povStick = { fwd: 0, right: 0 };
    this.povVelY = 0;
    this.lastTriad = '';
    if (enabled) {
      this.orbit.enabled = false;
      this.helpersRoot.visible = false;
      this.transform.getHelper().visible = false;
      this.outline.visible = false;
      this.povAnchor.set(startPos?.x ?? 0, startPos?.y ?? 1.7, startPos?.z ?? 5);
      this.povYaw = 0;
      this.povPitch = this.povThirdPerson ? -0.16 : -0.04;
      this.povCam.fov = this.povThirdPerson ? 62 : 72;
      this.applyPovCamera();
      this.povLastTime = performance.now();
    } else {
      if (this.playCharId) { this.restoreEntryTransform(this.playCharId); this.playCharId = null; }
      if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch { /* ya liberado */ }
      }
      this.orbit.enabled = true;
      this.helpersRoot.visible = !this.activeCamNodeId;
      if (this.playAvatar) this.playAvatar.visible = false;
      this.applyTool();
    }
  }

  setPovKey(code: string, down: boolean) {
    if (down) this.povKeys.add(code);
    else this.povKeys.delete(code);
  }

  setPovStick(fwd: number, right: number) {
    this.povStick.fwd = Math.max(-1, Math.min(1, fwd));
    this.povStick.right = Math.max(-1, Math.min(1, right));
  }

  setPovExternalPhysics(enabled: boolean) {
    this.povExternalPhysics = enabled;
  }

  /** Alterna cámara en tercera persona (órbita detrás del personaje) o primera persona (POV). */
  setPovThirdPerson(enabled: boolean) {
    if (this.povThirdPerson === enabled) return;
    this.povThirdPerson = enabled;
    this.povCam.fov = enabled ? 62 : 72;
    this.povCam.updateProjectionMatrix();
    if (this.povActive) this.applyPovCamera();
  }

  isPovThirdPerson(): boolean {
    return this.povThirdPerson;
  }

  /**
   * Designa el modelo importado que actúa como personaje jugable en Play Mode (el que tiene
   * rol «Jugador» o rig activado). Calcula su desplazamiento inferior (Box3) para que pise el suelo.
   */
  setPlayCharacter(nodeId: string | null) {
    if (this.playCharId && this.playCharId !== nodeId) this.restoreEntryTransform(this.playCharId);
    this.playCharId = nodeId;
    this.playCharBottomOffset = 0;
    if (nodeId) {
      this.restoreEntryTransform(nodeId);
      const ce = this.entries.get(nodeId);
      if (ce) {
        ce.obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(ce.obj);
        if (!box.isEmpty()) {
          this.playCharBottomOffset = ce.obj.position.y - box.min.y;
        }
      }
    }
    this.applyPovCamera();
  }

  setPovCameraRaycaster(fn: ((origin: Vec3, dir: Vec3, maxDist: number) => number) | null) {
    this.povCameraRaycaster = fn;
  }

  /** Devuelve la transformación de una entrada a la guardada en el documento. */
  private restoreEntryTransform(id: string) {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.simActiveIds.delete(id);
    const n = entry.node;
    entry.obj.position.set(n.position.x, n.position.y, n.position.z);
    entry.obj.rotation.set(n.rotation.x * DEG, n.rotation.y * DEG, n.rotation.z * DEG, 'XYZ');
    entry.obj.scale.set(n.scale.x || 0.001, n.scale.y || 0.001, n.scale.z || 0.001);
    entry.obj.updateMatrixWorld(true);
  }

  setPovPosition(pos: Vec3) {
    this.povAnchor.set(pos.x, pos.y, pos.z);
    if (!this.povThirdPerson) this.povCam.position.copy(this.povAnchor);
  }

  /**
   * Activa el avatar «óvulo» (elipsoide/cápsula) que representa al jugador cuando no hay
   * un modelo de personaje importado. Solo se ve en tercera persona durante Play Mode.
   */
  setPlayAvatar(enabled: boolean, pos?: Vec3) {
    this.playAvatarOn = enabled;
    if (enabled) {
      if (!this.playAvatar) {
        const g = new THREE.Group();
        g.name = '__playAvatar__';
        const bodyMat = new THREE.MeshStandardMaterial({ color: '#7dd3fc', roughness: 0.42, metalness: 0.08, emissive: '#0c4a6e', emissiveIntensity: 0.25 });
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 18), bodyMat);
        body.scale.set(0.95, 1.42, 0.95);
        body.position.y = 0.02;
        body.castShadow = true;
        body.userData.isPlayAvatar = true;
        body.raycast = () => undefined;
        g.add(body);
        const noseMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3, metalness: 0.1 });
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 16), noseMat);
        nose.rotation.x = -Math.PI / 2;
        nose.position.set(0, 0.22, -0.4);
        nose.userData.isPlayAvatar = true;
        nose.raycast = () => undefined;
        g.add(nose);
        this.scene.add(g);
        this.playAvatar = g;
      }
      this.playAvatar.visible = this.povActive && this.povThirdPerson;
    }
    if (pos) this.povAnchor.set(pos.x, pos.y, pos.z);
    this.applyPovCamera();
  }

  /** Coloca la cámara POV (1.ª o 3.ª persona) con colisión de cámara y altura Box3 del personaje. */
  private applyPovCamera() {
    if (this.povThirdPerson) {
      const cp = Math.cos(this.povPitch);
      const fx = -Math.sin(this.povYaw) * cp;
      const fy = Math.sin(this.povPitch);
      const fz = -Math.cos(this.povYaw) * cp;
      let dist = this.povDist;
      const origin = { x: this.povAnchor.x, y: this.povAnchor.y + 0.15, z: this.povAnchor.z };
      const backDir = { x: -fx, y: -fy, z: -fz };
      if (this.povCameraRaycaster) {
        dist = this.povCameraRaycaster(origin, backDir, this.povDist);
      }
      this.povCam.position.set(
        origin.x + backDir.x * dist,
        Math.max(0.3, origin.y + backDir.y * dist + 0.15),
        origin.z + backDir.z * dist,
      );
    } else {
      this.povCam.position.copy(this.povAnchor);
    }
    this.povCam.rotation.set(this.povPitch, this.povYaw, 0, 'YXZ');
    if (this.playAvatar) {
      this.playAvatar.visible = this.povActive && this.povThirdPerson;
      this.playAvatar.position.set(this.povAnchor.x, Math.max(0.2, this.povAnchor.y - 0.86), this.povAnchor.z);
      this.playAvatar.rotation.set(0, this.povYaw, 0);
    }
    /* Personaje importado (rol Jugador o con rig): pies apoyados según su Box3 real. */
    if (this.playCharId) {
      const ce = this.entries.get(this.playCharId);
      if (ce) {
        const feetY = Math.max(0, this.povAnchor.y - 1.7 + this.playCharBottomOffset);
        ce.obj.position.set(this.povAnchor.x, feetY, this.povAnchor.z);
        ce.obj.rotation.set(0, this.povYaw + Math.PI, 0);
        ce.obj.updateMatrixWorld(true);
        if (this.povActive) this.simActiveIds.add(this.playCharId);
      }
    }
  }

  getPovInput(): { yaw: number; fwd: number; right: number; sprint: boolean; jump: boolean } {
    let fwd = this.povStick.fwd;
    let right = this.povStick.right;
    if (this.povKeys.has('KeyW') || this.povKeys.has('ArrowUp')) fwd += 1;
    if (this.povKeys.has('KeyS') || this.povKeys.has('ArrowDown')) fwd -= 1;
    if (this.povKeys.has('KeyD') || this.povKeys.has('ArrowRight')) right += 1;
    if (this.povKeys.has('KeyA') || this.povKeys.has('ArrowLeft')) right -= 1;
    return {
      yaw: this.povYaw,
      fwd: Math.max(-1, Math.min(1, fwd)),
      right: Math.max(-1, Math.min(1, right)),
      sprint: this.povKeys.has('ShiftLeft') || this.povKeys.has('ShiftRight'),
      jump: this.povKeys.has('Space'),
    };
  }

  private stepPov(now: number) {
    if (this.povExternalPhysics) {
      this.applyPovCamera();
      this.povLastTime = now;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.0001, (now - this.povLastTime) / 1000));
    this.povLastTime = now;
    const EYE_Y = 1.7;
    const anchor = this.povAnchor;
    const sprint = this.povKeys.has('ShiftLeft') || this.povKeys.has('ShiftRight');
    const speed = sprint ? 9.5 : 5.0;

    let fwd = 0;
    let right = 0;
    if (this.povKeys.has('KeyW') || this.povKeys.has('ArrowUp')) fwd += 1;
    if (this.povKeys.has('KeyS') || this.povKeys.has('ArrowDown')) fwd -= 1;
    if (this.povKeys.has('KeyD') || this.povKeys.has('ArrowRight')) right += 1;
    if (this.povKeys.has('KeyA') || this.povKeys.has('ArrowLeft')) right -= 1;

    if (fwd !== 0 || right !== 0) {
      const norm = 1 / Math.hypot(fwd, right);
      fwd *= norm;
      right *= norm;
      const sinY = Math.sin(this.povYaw);
      const cosY = Math.cos(this.povYaw);
      const fx = -sinY, fz = -cosY;
      const rx = cosY, rz = -sinY;
      anchor.x += (fx * fwd + rx * right) * speed * dt;
      anchor.z += (fz * fwd + rz * right) * speed * dt;
    }

    /* Salto con gravedad simple sobre el suelo y=0 */
    if (this.povKeys.has('Space') && anchor.y <= EYE_Y + 0.01) {
      this.povVelY = 6.2;
    }
    this.povVelY -= 16.5 * dt;
    anchor.y += this.povVelY * dt;
    if (anchor.y < EYE_Y) {
      anchor.y = EYE_Y;
      this.povVelY = 0;
    }

    this.applyPovCamera();
  }

  /**
   * La pintura 3D ahora se renderiza con un shader GLSL profundo envuelto en los polígonos
   * reales del modelo (`syncDeepPaintOverlay`), sin discos planos 2D flotantes.
   */
  private syncPaintMarkers(_doc: ProjectDoc) {
    this.paintMarkersRoot.visible = false;
    for (const entry of this.entries.values()) {
      if (entry.paintRoot) {
        if (entry.paintRoot.parent) entry.paintRoot.parent.remove(entry.paintRoot);
        entry.paintRoot.clear();
        entry.paintRoot = undefined;
      }
      entry.paintKeys = undefined;
      entry.paintSignature = '';
    }
  }

  /** Deshace el último trazo completo del pincel 3D (como undoPaint en escaner_v89.html). */
  undoPaintStroke(): { nodeId: string; vertexPaint?: import('../types').VertexPaintData } | null {
    const stroke = this.paintUndoStack.pop();
    if (!stroke || !stroke.items.length) return null;
    const entry = this.entries.get(stroke.nodeId);
    if (!entry || !entry.vpaintBuf) return null;
    const targetMesh = this.primaryMeshOf(entry);
    if (!targetMesh?.geometry) return null;
    for (let i = stroke.items.length - 1; i >= 0; i--) {
      const it = stroke.items[i];
      if (it.index < entry.vpaintBuf.layers.length) {
        entry.vpaintBuf.layers[it.index] = it.prevLayer;
        entry.vpaintBuf.bounce[it.index] = it.prevBounce;
        entry.vpaintBuf.friction[it.index] = it.prevFriction;
      }
    }
    const hasPaint = applyVertexPaintColors(targetMesh.geometry, entry.vpaintBuf.layers);
    syncDeepPaintOverlay(targetMesh, hasPaint);
    this.frameDirty = true;
    return { nodeId: stroke.nodeId, vertexPaint: encodeVertexPaint(entry.vpaintBuf) };
  }

  setPaintMode(enabled: boolean, onPaint: PaintCallback | null) {
    this.paintMode = enabled;
    this.paintCallback = onPaint;
    this.paintDown = false;
    this.paintLast = null;
    if (!enabled) {
      if (!this.povActive) this.orbit.enabled = true;
      this.paintCursorMesh.visible = false;
    }
    this.canvas.style.cursor = enabled ? 'crosshair' : '';
    this.frameDirty = true;
  }

  setPaintOptions(opts: { layer: PaintLayer; radius: number; erase: boolean; bounce: number; friction: number }) {
    this.paintLayerActive = opts.layer;
    this.paintRadius = Math.max(0.05, Math.min(3, opts.radius));
    this.paintErase = opts.erase;
    this.paintBounceVal = opts.bounce;
    this.paintFrictionVal = opts.friction;
  }

  setSculptMode(opts: SculptOptions | null, onCommit: ((nodeId: string, geo: THREE.BufferGeometry) => void) | null) {
    this.sculptOpts = opts;
    this.sculptOnCommit = onCommit;
    this.sculptDown = false;
    this.sculptActiveEntry = null;
    if (!opts || opts.brush === 'none') {
      if (!this.povActive) this.orbit.enabled = true;
      this.paintCursorMesh.visible = false;
      this.canvas.style.cursor = this.paintMode ? 'crosshair' : '';
    } else {
      this.canvas.style.cursor = 'crosshair';
    }
    this.frameDirty = true;
  }

  setToolboxPlaceMode(cb: ToolboxHitCallback | null) {
    this.toolboxPlaceCb = cb;
    if (cb) this.canvas.style.cursor = 'copy';
    else if (!this.paintMode && this.grassPaintMode === 'none' && (!this.sculptOpts || this.sculptOpts.brush === 'none')) this.canvas.style.cursor = '';
    this.frameDirty = true;
  }

  setGrassPaintMode(
    mode: import('../types').GrassPaintMode,
    cb: ((mode: import('../types').GrassPaintMode, worldPos: Vec3) => void) | null,
  ) {
    this.grassPaintMode = mode;
    this.grassPaintCb = cb;
    if (mode !== 'none') this.canvas.style.cursor = 'crosshair';
    else if (!this.paintMode && !this.toolboxPlaceCb && (!this.sculptOpts || this.sculptOpts.brush === 'none')) this.canvas.style.cursor = '';
    this.frameDirty = true;
  }

  setEditSubMode(mode: EditSubMode) {
    this.editSubMode = mode;
    this.refreshEditOverlay();
    this.frameDirty = true;
  }

  private clearEditOverlay() {
    if (this.editOverlay) {
      if (this.editOverlay.parent) this.editOverlay.parent.remove(this.editOverlay);
      this.editOverlay.traverse((o) => {
        const m = o as THREE.Mesh | THREE.LineSegments | THREE.Points;
        m.geometry?.dispose?.();
        const mat = m.material;
        if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose());
      });
      this.editOverlay = null;
    }
  }

  private refreshEditOverlay() {
    this.clearEditOverlay();
    if (this.editSubMode === 'none' || !this.selectedId) return;
    const entry = this.entries.get(this.selectedId);
    if (!entry || entry.kind !== 'mesh') return;
    const targetMesh = this.primaryMeshOf(entry);
    const geo = targetMesh?.geometry;
    if (!targetMesh || !geo) return;

    const group = new THREE.Group();
    group.userData.isEditOverlay = true;
    group.raycast = () => undefined;

    if (this.editSubMode === 'vertices') {
      const pts = new THREE.Points(
        geo.clone(),
        new THREE.PointsMaterial({ color: 0xc084fc, size: 0.08, sizeAttenuation: true, depthTest: false, transparent: true, opacity: 0.95 }),
      );
      pts.userData.isEditOverlay = true;
      pts.renderOrder = 32;
      group.add(pts);
    } else if (this.editSubMode === 'edges') {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 12),
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 }),
      );
      edges.userData.isEditOverlay = true;
      edges.renderOrder = 32;
      group.add(edges);
    } else if (this.editSubMode === 'faces') {
      const wire = new THREE.Mesh(
        geo.clone(),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, wireframe: true, transparent: true, opacity: 0.45, depthTest: true }),
      );
      wire.userData.isEditOverlay = true;
      wire.renderOrder = 31;
      group.add(wire);
    }
    targetMesh.add(group);
    this.editOverlay = group;
  }

  /** Reutilización de modelos ya parseados (ahorra RAM al iniciar Rapier). */
  getCachedModel(resId: string, byteLength: number): THREE.Object3D | null {
    return this.loadedModelSources.get(`${resId}:${byteLength}`) ?? null;
  }

  /** Lista los nombres de clips esqueléticos embebidos en un modelo GLB/GLTF. */
  getModelClips(nodeId: string): string[] {
    const entry = this.entries.get(nodeId);
    return entry?.clips?.map((c) => c.name || 'Clip') ?? [];
  }

  /** Lista las piezas/submallas internas de un modelo importado (para DetailEditor). */
  listSubmeshes(nodeId: string): SubmeshInfo[] {
    const entry = this.entries.get(nodeId);
    if (!entry?.modelGroup) return [];
    const out: SubmeshInfo[] = [];
    entry.modelGroup.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.userData?.submeshKey) return;
      const pos = m.geometry?.attributes.position;
      const idx = m.geometry?.index;
      const vertices = pos ? pos.count : 0;
      const triangles = idx ? Math.floor(idx.count / 3) : Math.floor(vertices / 3);
      out.push({
        key: String(m.userData.submeshKey),
        name: m.name || String(m.userData.submeshKey),
        vertices,
        triangles,
        visible: m.visible,
      });
    });
    return out;
  }

  /** Raycast central (mira / crosshair) en Play Mode para Atacar, Tocar o Agarrar. */
  raycastCrosshair(maxDist = 14): { nodeId: string; worldPoint: Vec3; normal: Vec3; dir: Vec3; distance: number } | null {
    const cam = this.povActive ? this.povCam : this.camera;
    this.raycaster.near = 0.05;
    this.raycaster.far = maxDist;
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), cam);
    const targets: THREE.Object3D[] = [];
    for (const entry of this.entries.values()) {
      if (!entry.node.visible || entry.kind !== 'mesh') continue;
      if (entry.node.primitive === 'grass' || entry.node.primitive === 'water' || entry.node.primitive === 'spawn') continue;
      targets.push(entry.obj);
    }
    if (!targets.length) { this.raycaster.far = Infinity; return null; }
    const hits = this.raycaster.intersectObjects(targets, true);
    this.raycaster.far = Infinity;
    for (const hit of hits) {
      if (hit.distance > maxDist) break;
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        const id = cur.userData?.nodeId;
        if (typeof id === 'string' && this.entries.has(id)) {
          const n = hit.face
            ? hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize()
            : new THREE.Vector3(0, 1, 0);
          const dir = this.raycaster.ray.direction.clone().normalize();
          return {
            nodeId: id,
            worldPoint: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
            normal: { x: n.x, y: n.y, z: n.z },
            dir: { x: dir.x, y: dir.y, z: dir.z },
            distance: hit.distance,
          };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  /** Punto en el mundo justo delante de la cámara activa (para llevar un objeto agarrado). */
  getCrosshairCarryPoint(distance = 3.2): Vec3 {
    const cam = this.povActive ? this.povCam : this.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const pt = cam.position.clone().addScaledVector(dir, Math.max(1.2, Math.min(8, distance)));
    pt.y = Math.max(0.45, pt.y);
    return { x: pt.x, y: pt.y, z: pt.z };
  }

  /**
   * Golpe realista según el material de superficie:
   * - Metal: 8–20 chispas diminutas brillantes alargadas en dirección de la velocidad + rebote.
   * - Cartón: sin chispas, abolladura suave e impulso.
   * - Goma: sin chispas, sin abolladura permanente, mayor rebote.
   * - Piedra / Madera / Cerámica: sin chispas.
   */
  attackAtCrosshair(maxDist = 14): { nodeId: string; worldPoint: Vec3; dir: Vec3; distance: number; strength: number; surfaceType: SurfaceType } | null {
    const hit = this.raycastCrosshair(maxDist);
    if (!hit) return null;
    const entry = this.entries.get(hit.nodeId);
    if (!entry) return null;

    const matDef = this.materialFor(entry.node);
    const surfaceType = inferSurfaceType(matDef);

    // Atenuación por distancia: cerca (<= 2 m) -> 1.0; lejos (14 m) -> ~0.18
    const falloff = Math.max(0.18, Math.min(1, 1.15 - (hit.distance / maxDist) * 0.95));
    const defSpec = computeDeformationForSurface(surfaceType, falloff);
    const impactStrength = (4.5 + falloff * 16.0) * defSpec.impulseScale;

    // Deformación condicional según el material y la fuerza del impacto
    const targetMesh = this.primaryMeshOf(entry);
    if (defSpec.shouldDeform && targetMesh?.geometry?.attributes.position && entry.node.primitive !== 'terrain') {
      const geo = targetMesh.geometry;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const localHit = targetMesh.worldToLocal(new THREE.Vector3(hit.worldPoint.x, hit.worldPoint.y, hit.worldPoint.z));
      const nm = new THREE.Matrix3().getNormalMatrix(targetMesh.matrixWorld).invert();
      const localDir = new THREE.Vector3(hit.dir.x, hit.dir.y, hit.dir.z).applyMatrix3(nm).normalize();
      const bs = geo.boundingSphere ?? (geo.computeBoundingSphere(), geo.boundingSphere!);
      const radius = Math.max(0.22, (bs?.radius ?? 1) * defSpec.radiusFactor);
      const r2 = radius * radius;
      const depth = Math.max(0.02, (bs?.radius ?? 1) * defSpec.depthFactor);
      let deformed = false;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const d2 = (vx - localHit.x) ** 2 + (vy - localHit.y) ** 2 + (vz - localHit.z) ** 2;
        if (d2 <= r2) {
          const k = 1 - Math.sqrt(d2) / radius;
          const s = k * k * depth;
          pos.setXYZ(i, vx + localDir.x * s, vy + localDir.y * s, vz + localDir.z * s);
          deformed = true;
        }
      }
      if (deformed) {
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
      }
    }

    // Chispas diminutas brillantes SOLO al golpear METAL (sin onda ni humo feo)
    if (defSpec.emitSparks) {
      this.metalSparks.emit(hit.worldPoint, hit.normal, falloff);
    }
    this.outlineDirty = true;
    this.frameDirty = true;
    return { nodeId: hit.nodeId, worldPoint: hit.worldPoint, dir: hit.dir, distance: hit.distance, strength: impactStrength, surfaceType };
  }

  /** Configura los callbacks de ratón PC en Play Mode (clic izq golpear, clic der agarrar mantenido, doble clic lanzar). */
  setPovMouseCallbacks(cbs: typeof this.povMouseCallbacks) {
    this.povMouseCallbacks = cbs;
    if (!cbs) {
      this.povRightGrabActive = false;
      this.povDblGrab = null;
    }
  }

  /** Tocar entorno sin mover el modelo 3D (sin onda ni salpicadura artificial). */
  pokeEnvironment(_worldPoint: Vec3, _normal: Vec3) {
    this.frameDirty = true;
  }

  /** Dispara una ráfaga puntual de partículas VFX en una coordenada mundial. */
  spawnParticles(preset: ParticlePreset, worldPoint: Vec3, count = 24, color?: string) {
    this.particleBursts.spawn(preset, worldPoint, count, color);
    this.frameDirty = true;
  }

  /** Extrae una copia de la BufferGeometry actual de un nodo (para operaciones Blender). */
  extractNodeGeometry(nodeId: string): THREE.BufferGeometry | null {
    const entry = this.entries.get(nodeId);
    if (!entry) return null;
    const m = this.primaryMeshOf(entry);
    if (m?.geometry) return m.geometry.clone();
    return null;
  }

  markDirty() {
    this.frameDirty = true;
    this.outlineDirty = true;
  }

  setPhysicsDrag(handler: PhysicsDragHandler | null) {
    this.physicsDrag = handler;
    if (!handler && this.grabbedPhysics) {
      this.grabbedPhysics = null;
      this.orbit.enabled = true;
      this.canvas.style.cursor = '';
    }
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  /** Perfil de calidad calculado para este dispositivo (tier, límites, FPS objetivo). */
  getDeviceProfile(): DeviceProfile {
    return this.device;
  }

  getHardwareInfo(): HardwareInfo {
    const gl = this.renderer.getContext();
    let gpu = 'GPU WebGL estándar';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const raw = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof raw === 'string' && raw.trim()) gpu = raw.trim();
    }
    const nav = navigator as Navigator & { deviceMemory?: number };
    return {
      gpu,
      cpuCores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 0,
      memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
      webgl2: this.renderer.capabilities.isWebGL2,
    };
  }

  getWorldPose(id: string): { position: Vec3; rotation: Vec3; scale: Vec3 } | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    entry.obj.updateWorldMatrix(true, false);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    entry.obj.matrixWorld.decompose(p, q, s);
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    return {
      position: { x: p.x, y: p.y, z: p.z },
      rotation: { x: e.x * RAD, y: e.y * RAD, z: e.z * RAD },
      scale: { x: s.x, y: s.y, z: s.z },
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.loopGen += 1;
    cancelAnimationFrame(this.raf);
    if (this.channel) {
      this.channel.port1.onmessage = null;
      this.channel.port1.close();
      this.channel.port2.close();
      this.channel = null;
    }
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('dblclick', this.onDblClick);
    document.removeEventListener('mousemove', this.onMouseMove);
    if (this.playAvatar) {
      this.scene.remove(this.playAvatar);
      this.playAvatar.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) (mesh.material as THREE.Material).dispose();
      });
      this.playAvatar = null;
    }
    this.transform.detach();
    this.transform.dispose();
    this.orbit.dispose();
    for (const entry of this.entries.values()) {
      if (entry.helper) this.disposeObject(entry.helper);
      if (entry.target) this.helpersRoot.remove(entry.target);
      entry.mixer?.stopAllAction();
      entry.mixer = undefined;
      if (entry.kind === 'mesh' && entry.node.primitive === 'model') entry.importedMaterials?.forEach((m) => m.dispose());
      else this.disposeObject(entry.obj);
    }
    this.entries.clear();
    this.modelPromises.forEach((p) => p.then((src) => this.disposeObject(src)).catch(() => undefined));
    this.modelPromises.clear();
    this.textures.forEach((t) => t?.dispose());
    this.textures.clear();
    this.envRT?.dispose();
    this.paintGeo.dispose();
    this.paintTex.dispose();
    this.clearEditOverlay();
    this.paintCursorMesh.geometry.dispose();
    (this.paintCursorMesh.material as THREE.Material).dispose();
    Object.values(this.paintMats).forEach((m) => m.dispose());
    this.loadedModelSources.clear();
    if (this.skyDome) {
      this.skyDome.geometry.dispose();
      (this.skyDome.material as THREE.Material).dispose();
    }
    this.postFx?.dispose();
    this.particleBursts.dispose();
    this.metalSparks.dispose();
    if (this.sunFlareMat) {
      this.sunFlareMat.map?.dispose();
      this.sunFlareMat.dispose();
    }
    this.sunLight.shadow.map?.dispose();
    this.disposeObject(this.gridRoot);
    this.renderer.dispose();
  }
}
