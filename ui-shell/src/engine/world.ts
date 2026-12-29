import type {
  CloudPresetId, SkyPresetId, TerrainPresetId, WorldSettings,
} from '../types';

/* ============================================================================
 * Mundo / entorno: cielo procedural, sol, nubes, atmósfera y terrenos.
 * Todo es determinista y serializable dentro del proyecto (.tromar / borradores).
 * ========================================================================== */

export const DEFAULT_WORLD_SETTINGS: WorldSettings = {
  skyPreset: 'studio',
  skyTop: '#0b1020',
  skyHorizon: '#1a2133',
  skyBottom: '#0b0e16',
  sunEnabled: false,
  sunAzimuth: 35,
  sunElevation: 28,
  sunColor: '#fff1d6',
  sunIntensity: 2.2,
  sunSize: 0.035,
  stars: 0,
  cloudsEnabled: false,
  cloudCoverage: 0.45,
  cloudDensity: 0.55,
  cloudSpeed: 0.25,
  cloudColor: '#ffffff',
  cloudShadow: '#9fb0c8',
  cloudScale: 1,
  horizonHaze: 0.35,
  sunShafts: 0.6,
  atmosphereScatter: 0.65,
  reflectionStrength: 1.0,
  puddleAmount: 0.35,
  windDirection: 35,
  windStrength: 0.8,
  windSpeed: 1.0,
  windGusts: 0.45,
  dayNightEnabled: false,
  timeOfDay: 14,
  dayNightSpeed: 0.35,
  preset: 'studio',
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const normHex = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX.test(v) ? v : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const SKY_IDS: SkyPresetId[] = ['studio', 'clear', 'noon', 'sunset', 'dawn', 'night', 'overcast', 'pastoral'];
export const CLOUD_IDS: CloudPresetId[] = ['none', 'sparse', 'fluffy', 'dense', 'dramatic'];
export const TERRAIN_IDS: TerrainPresetId[] = ['meadow', 'hills', 'mountains', 'dunes', 'island'];

/* ---------------- Presets de cielo ---------------- */
export interface SkyPresetDef {
  id: SkyPresetId;
  label: string;
  desc: string;
  /** [cenit, horizonte, suelo] para la vista previa. */
  swatch: [string, string, string];
  values: Partial<WorldSettings>;
}

export const SKY_PRESETS: SkyPresetDef[] = [
  {
    id: 'studio', label: 'Estudio', desc: 'Sin domo: fondo de editor/estudio limpio para modelar.',
    swatch: ['#0b1020', '#1a2133', '#0b0e16'],
    values: {
      skyPreset: 'studio', skyTop: '#0b1020', skyHorizon: '#1a2133', skyBottom: '#0b0e16',
      sunEnabled: false, stars: 0, cloudsEnabled: false, horizonHaze: 0.05,
    },
  },
  {
    id: 'clear', label: 'Cielo despejado', desc: 'Azul luminoso de día con sol cálido y nubes dispersas.',
    swatch: ['#2f7fd6', '#bfe3ff', '#7fb6e6'],
    values: {
      skyPreset: 'clear', skyTop: '#2f7fd6', skyHorizon: '#bfe3ff', skyBottom: '#7fb6e6',
      sunEnabled: true, sunAzimuth: 35, sunElevation: 42, sunColor: '#fff3df', sunIntensity: 2.4, sunSize: 0.03,
      stars: 0, horizonHaze: 0.28,
      cloudsEnabled: true, cloudCoverage: 0.32, cloudDensity: 0.42, cloudSpeed: 0.2, cloudColor: '#ffffff', cloudShadow: '#a9c2e0', cloudScale: 1,
    },
  },
  {
    id: 'noon', label: 'Mediodía', desc: 'Sol alto y sombras cortas, máxima claridad.',
    swatch: ['#1f6fd0', '#cfeaff', '#8cc4f0'],
    values: {
      skyPreset: 'noon', skyTop: '#1f6fd0', skyHorizon: '#cfeaff', skyBottom: '#8cc4f0',
      sunEnabled: true, sunAzimuth: 20, sunElevation: 72, sunColor: '#fffaf0', sunIntensity: 2.9, sunSize: 0.026,
      stars: 0, horizonHaze: 0.18,
      cloudsEnabled: true, cloudCoverage: 0.22, cloudDensity: 0.4, cloudSpeed: 0.18, cloudColor: '#ffffff', cloudShadow: '#a3c4e6', cloudScale: 1,
    },
  },
  {
    id: 'sunset', label: 'Atardecer', desc: 'Horizonte naranja, sol bajo y nubes cálidas.',
    swatch: ['#2b2a63', '#ff9a5c', '#6b3a4a'],
    values: {
      skyPreset: 'sunset', skyTop: '#2b2a63', skyHorizon: '#ff9a5c', skyBottom: '#6b3a4a',
      sunEnabled: true, sunAzimuth: 65, sunElevation: 6, sunColor: '#ffb066', sunIntensity: 2.5, sunSize: 0.05,
      stars: 0.12, horizonHaze: 0.55,
      cloudsEnabled: true, cloudCoverage: 0.6, cloudDensity: 0.7, cloudSpeed: 0.3, cloudColor: '#ffd2ad', cloudShadow: '#7a4a6a', cloudScale: 0.9,
    },
  },
  {
    id: 'dawn', label: 'Amanecer', desc: 'Tonos pastel rosados y luz suave de primera hora.',
    swatch: ['#5566a8', '#ffc4b8', '#8a7ca8'],
    values: {
      skyPreset: 'dawn', skyTop: '#5566a8', skyHorizon: '#ffc4b8', skyBottom: '#8a7ca8',
      sunEnabled: true, sunAzimuth: 55, sunElevation: 9, sunColor: '#ffd9c2', sunIntensity: 2.0, sunSize: 0.045,
      stars: 0.08, horizonHaze: 0.62,
      cloudsEnabled: true, cloudCoverage: 0.4, cloudDensity: 0.45, cloudSpeed: 0.22, cloudColor: '#fff0ea', cloudShadow: '#8d86b8', cloudScale: 1,
    },
  },
  {
    id: 'night', label: 'Noche estrellada', desc: 'Cielo profundo con estrellas y luz de luna azulada.',
    swatch: ['#050a1c', '#16244a', '#070b16'],
    values: {
      skyPreset: 'night', skyTop: '#050a1c', skyHorizon: '#16244a', skyBottom: '#070b16',
      sunEnabled: true, sunAzimuth: 30, sunElevation: 48, sunColor: '#9db7ff', sunIntensity: 0.9, sunSize: 0.028,
      stars: 0.95, horizonHaze: 0.3,
      cloudsEnabled: true, cloudCoverage: 0.3, cloudDensity: 0.5, cloudSpeed: 0.2, cloudColor: '#5b6a92', cloudShadow: '#1a2340', cloudScale: 1,
    },
  },
  {
    id: 'overcast', label: 'Nublado', desc: 'Cielo gris cubierto con luz difusa y bruma.',
    swatch: ['#6a7788', '#c3ccd6', '#8a95a3'],
    values: {
      skyPreset: 'overcast', skyTop: '#6a7788', skyHorizon: '#c3ccd6', skyBottom: '#8a95a3',
      sunEnabled: true, sunAzimuth: 30, sunElevation: 50, sunColor: '#e8eef5', sunIntensity: 1.4, sunSize: 0.02,
      stars: 0, horizonHaze: 0.5,
      cloudsEnabled: true, cloudCoverage: 0.92, cloudDensity: 0.85, cloudSpeed: 0.35, cloudColor: '#f1f5f9', cloudShadow: '#7c8899', cloudScale: 1.2,
    },
  },
  {
    id: 'pastoral', label: 'Pastoral', desc: 'Cielo campestre luminoso con nubes algodonosas y sol templado.',
    swatch: ['#5aa9e6', '#dff1ff', '#8fc46b'],
    values: {
      skyPreset: 'pastoral', skyTop: '#5aa9e6', skyHorizon: '#dff1ff', skyBottom: '#8fc46b',
      sunEnabled: true, sunAzimuth: 42, sunElevation: 38, sunColor: '#fff1cf', sunIntensity: 2.6, sunSize: 0.032,
      stars: 0, horizonHaze: 0.32,
      cloudsEnabled: true, cloudCoverage: 0.5, cloudDensity: 0.6, cloudSpeed: 0.22, cloudColor: '#ffffff', cloudShadow: '#b9cfe6', cloudScale: 1.05,
    },
  },
];

/* ---------------- Presets de nubes ---------------- */
export interface CloudPresetDef {
  id: CloudPresetId;
  label: string;
  desc: string;
  values: Partial<WorldSettings>;
}

export const CLOUD_PRESETS: CloudPresetDef[] = [
  {
    id: 'none', label: 'Sin nubes', desc: 'Cielo totalmente limpio.',
    values: { cloudsEnabled: false, cloudCoverage: 0, cloudDensity: 0, cloudSpeed: 0.2 },
  },
  {
    id: 'sparse', label: 'Dispersas', desc: 'Pocas nubes finas y ligeras.',
    values: { cloudsEnabled: true, cloudCoverage: 0.32, cloudDensity: 0.42, cloudSpeed: 0.2, cloudColor: '#ffffff', cloudShadow: '#b7c9df', cloudScale: 1 },
  },
  {
    id: 'fluffy', label: 'Algodonosas', desc: 'Nubes medias suaves tipo día de campo.',
    values: { cloudsEnabled: true, cloudCoverage: 0.5, cloudDensity: 0.6, cloudSpeed: 0.24, cloudColor: '#ffffff', cloudShadow: '#aac2dd', cloudScale: 1.05 },
  },
  {
    id: 'dense', label: 'Densas', desc: 'Manto nuboso que cubre gran parte del cielo.',
    values: { cloudsEnabled: true, cloudCoverage: 0.82, cloudDensity: 0.78, cloudSpeed: 0.3, cloudColor: '#f4f7fb', cloudShadow: '#8795a8', cloudScale: 1.15 },
  },
  {
    id: 'dramatic', label: 'Dramáticas', desc: 'Grandes nubes de tormenta con sombras profundas.',
    values: { cloudsEnabled: true, cloudCoverage: 0.66, cloudDensity: 0.86, cloudSpeed: 0.5, cloudColor: '#ffd7b8', cloudShadow: '#4a4560', cloudScale: 0.85 },
  },
];

/* ---------------- Presets de terreno ---------------- */
export interface TerrainPresetDef {
  id: TerrainPresetId;
  label: string;
  desc: string;
  /** Parámetros compatibles con la primitiva «terrain» de geometry.ts. */
  params: { size: number; height: number; segments: number; seed: number; frequency: number };
  color: string;
  roughness: number;
  /** Decoración de ejemplo para el preset de mundo. */
  trees: number;
  rocks: number;
  treeColor?: string;
  treeTrunkColor?: string;
  rockColor?: string;
  treeCanopy?: 'sphere' | 'cone';
  /** Lámina de agua para islas. */
  water?: boolean;
  waterColor?: string;
}

export const TERRAIN_PRESETS: TerrainPresetDef[] = [
  {
    id: 'meadow', label: 'Pradera', desc: 'Colinas suaves y verdes con pasto realista opcional.',
    params: { size: 60, height: 1.4, segments: 72, seed: 4, frequency: 1.1 },
    color: '#6faa4f', roughness: 0.95, trees: 0, rocks: 6,
    rockColor: '#8d9199',
  },
  {
    id: 'hills', label: 'Colinas', desc: 'Relieve ondulado con mayor desnivel.',
    params: { size: 72, height: 5.5, segments: 80, seed: 11, frequency: 1.35 },
    color: '#7f9f58', roughness: 0.95, trees: 0, rocks: 8,
    rockColor: '#8b8f96',
  },
  {
    id: 'mountains', label: 'Montañas', desc: 'Grandes picos rocosos con hasta 16 m de altura.',
    params: { size: 96, height: 16, segments: 96, seed: 23, frequency: 1.7 },
    color: '#8b9a86', roughness: 0.9, trees: 0, rocks: 14,
    rockColor: '#7c828c',
  },
  {
    id: 'dunes', label: 'Dunas', desc: 'Arenas doradas onduladas.',
    params: { size: 76, height: 4.2, segments: 72, seed: 7, frequency: 1.5 },
    color: '#d8b26c', roughness: 0.98, trees: 0, rocks: 8,
    rockColor: '#b08a55',
  },
  {
    id: 'island', label: 'Isla', desc: 'Relieve costero rodeado de agua.',
    params: { size: 64, height: 3, segments: 72, seed: 19, frequency: 1.25 },
    color: '#e2c98a', roughness: 0.95, trees: 0, rocks: 5,
    rockColor: '#95908a',
    water: true, waterColor: '#2a8fbf',
  },
];

/* ---------------- Presets de mundo completo ---------------- */
export type WorldPresetId = 'pastoral' | 'alpine' | 'tropical' | 'desert' | 'starry' | 'cloudy' | 'sunsetpeaks' | 'studio';

export interface WorldPresetDef {
  id: WorldPresetId;
  label: string;
  desc: string;
  swatch: [string, string, string];
  sky: SkyPresetId;
  clouds: CloudPresetId;
  terrain: TerrainPresetId | null;
  /** Color de niebla atmosférica; null = sin niebla. */
  fog: { color: string; near: number; far: number } | null;
  hemi: { sky: string; ground: string; intensity: number };
  exposure: number;
}

export const WORLD_PRESETS: WorldPresetDef[] = [
  {
    id: 'pastoral', label: 'Pastoral-realista', desc: 'Pradera verde con pasto, rocas, sol templado, nubes algodonosas y bruma suave.',
    swatch: ['#5aa9e6', '#dff1ff', '#6faa4f'],
    sky: 'pastoral', clouds: 'fluffy', terrain: 'meadow',
    fog: { color: '#d7ebff', near: 34, far: 150 },
    hemi: { sky: '#d6ecff', ground: '#4c6a3a', intensity: 0.95 }, exposure: 1.05,
  },
  {
    id: 'alpine', label: 'Cumbre alpina', desc: 'Montañas nevadas, cielo diáfano y aire frío de altura.',
    swatch: ['#2f7fd6', '#bfe3ff', '#8b9a86'],
    sky: 'clear', clouds: 'sparse', terrain: 'mountains',
    fog: { color: '#cfe4f7', near: 45, far: 190 },
    hemi: { sky: '#dcecff', ground: '#6a7480', intensity: 0.9 }, exposure: 1.0,
  },
  {
    id: 'tropical', label: 'Isla tropical', desc: 'Isla con palmeras, agua turquesa y sol de mediodía.',
    swatch: ['#1f6fd0', '#cfeaff', '#e2c98a'],
    sky: 'noon', clouds: 'fluffy', terrain: 'island',
    fog: { color: '#d9f1ff', near: 40, far: 170 },
    hemi: { sky: '#d9f0ff', ground: '#b89f6a', intensity: 1.0 }, exposure: 1.05,
  },
  {
    id: 'desert', label: 'Desierto dorado', desc: 'Dunas cálidas al atardecer con rocas erosionadas.',
    swatch: ['#2b2a63', '#ff9a5c', '#d8b26c'],
    sky: 'sunset', clouds: 'sparse', terrain: 'dunes',
    fog: { color: '#f0b58a', near: 36, far: 160 },
    hemi: { sky: '#ffd9bd', ground: '#a47a4a', intensity: 0.9 }, exposure: 1.0,
  },
  {
    id: 'starry', label: 'Noche estrellada', desc: 'Colinas bajo un manto de estrellas y luz de luna.',
    swatch: ['#050a1c', '#16244a', '#3d4a3a'],
    sky: 'night', clouds: 'sparse', terrain: 'hills',
    fog: { color: '#16244a', near: 30, far: 140 },
    hemi: { sky: '#8fa8ff', ground: '#1c2433', intensity: 0.75 }, exposure: 1.1,
  },
  {
    id: 'cloudy', label: 'Páramo nublado', desc: 'Colinas verdes bajo un cielo cubierto y bruma baja.',
    swatch: ['#6a7788', '#c3ccd6', '#7f9f58'],
    sky: 'overcast', clouds: 'dense', terrain: 'hills',
    fog: { color: '#c3ccd6', near: 26, far: 120 },
    hemi: { sky: '#dfe6ee', ground: '#55604c', intensity: 1.0 }, exposure: 1.0,
  },
  {
    id: 'sunsetpeaks', label: 'Atardecer dramático', desc: 'Picos rocosos con nubes de tormenta teñidas de naranja.',
    swatch: ['#2b2a63', '#ff9a5c', '#8b9a86'],
    sky: 'sunset', clouds: 'dramatic', terrain: 'mountains',
    fog: { color: '#e79a78', near: 40, far: 175 },
    hemi: { sky: '#ffc9a8', ground: '#5a4a55', intensity: 0.85 }, exposure: 1.0,
  },
  {
    id: 'studio', label: 'Estudio limpio', desc: 'Quita el domo y la niebla: vuelve al estudio de modelado.',
    swatch: ['#0b1020', '#1a2133', '#0b0e16'],
    sky: 'studio', clouds: 'none', terrain: null,
    fog: null,
    hemi: { sky: '#dfe9ff', ground: '#222a3a', intensity: 0.85 }, exposure: 1.0,
  },
];

/* ---------------- Normalización y utilidades ---------------- */
export function normalizeWorldSettings(raw: unknown): WorldSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const d = DEFAULT_WORLD_SETTINGS;
  const coverage = clamp(num(r.cloudCoverage, d.cloudCoverage), 0, 1);
  const density = clamp(num(r.cloudDensity, d.cloudDensity), 0, 1);
  const skyPreset = SKY_IDS.includes(r.skyPreset as SkyPresetId) ? (r.skyPreset as SkyPresetId) : d.skyPreset;
  return {
    skyPreset,
    skyTop: normHex(r.skyTop, d.skyTop),
    skyHorizon: normHex(r.skyHorizon, d.skyHorizon),
    skyBottom: normHex(r.skyBottom, d.skyBottom),
    sunEnabled: r.sunEnabled === true,
    sunAzimuth: clamp(num(r.sunAzimuth, d.sunAzimuth), -360, 360),
    sunElevation: clamp(num(r.sunElevation, d.sunElevation), -12, 90),
    sunColor: normHex(r.sunColor, d.sunColor),
    sunIntensity: clamp(num(r.sunIntensity, d.sunIntensity), 0, 8),
    sunSize: clamp(num(r.sunSize, d.sunSize), 0.004, 0.2),
    stars: clamp(num(r.stars, d.stars), 0, 1),
    cloudsEnabled: r.cloudsEnabled === true,
    cloudCoverage: coverage,
    cloudDensity: density,
    cloudSpeed: clamp(num(r.cloudSpeed, d.cloudSpeed), 0, 3),
    cloudColor: normHex(r.cloudColor, d.cloudColor),
    cloudShadow: normHex(r.cloudShadow, d.cloudShadow),
    cloudScale: clamp(num(r.cloudScale, d.cloudScale), 0.3, 4),
    horizonHaze: clamp(num(r.horizonHaze, d.horizonHaze), 0, 1),
    sunShafts: clamp(num(r.sunShafts, d.sunShafts ?? 0.6), 0, 1),
    atmosphereScatter: clamp(num(r.atmosphereScatter, d.atmosphereScatter ?? 0.65), 0, 1),
    reflectionStrength: clamp(num(r.reflectionStrength, d.reflectionStrength ?? 1.0), 0, 2),
    puddleAmount: clamp(num(r.puddleAmount, d.puddleAmount ?? 0.35), 0, 1),
    windDirection: clamp(num(r.windDirection, d.windDirection ?? 35), -360, 360),
    windStrength: clamp(num(r.windStrength, d.windStrength ?? 0.8), 0, 3),
    windSpeed: clamp(num(r.windSpeed, d.windSpeed ?? 1.0), 0, 3),
    windGusts: clamp(num(r.windGusts, d.windGusts ?? 0.45), 0, 1),
    dayNightEnabled: r.dayNightEnabled === true,
    timeOfDay: clamp(num(r.timeOfDay, d.timeOfDay ?? 14), 0, 24),
    dayNightSpeed: clamp(num(r.dayNightSpeed, d.dayNightSpeed ?? 0.35), 0, 6),
    preset: typeof r.preset === 'string' ? r.preset : undefined,
  };
}

export function applySkyPreset(world: WorldSettings, id: SkyPresetId): WorldSettings {
  const def = SKY_PRESETS.find((p) => p.id === id) ?? SKY_PRESETS[0];
  return normalizeWorldSettings({ ...world, ...def.values, skyPreset: id, preset: id });
}

export function applyCloudPreset(world: WorldSettings, id: CloudPresetId): WorldSettings {
  const def = CLOUD_PRESETS.find((p) => p.id === id) ?? CLOUD_PRESETS[0];
  return normalizeWorldSettings({ ...world, ...def.values, preset: world.preset ?? world.skyPreset });
}

/** Construye el WorldSettings completo de un preset de mundo. */
export function buildWorldFromPreset(id: WorldPresetId): { world: WorldSettings; def: WorldPresetDef } {
  const def = WORLD_PRESETS.find((p) => p.id === id) ?? WORLD_PRESETS[0];
  let world = applySkyPreset(DEFAULT_WORLD_SETTINGS, def.sky);
  world = applyCloudPreset(world, def.clouds);
  world = normalizeWorldSettings({ ...world, preset: def.id });
  return { world, def };
}

/** ¿El domo de cielo procedural debe mostrarse? (studio = aspecto de editor clásico) */
export function isWorldDomeActive(world?: WorldSettings | null): boolean {
  return Boolean(world && world.skyPreset && world.skyPreset !== 'studio');
}

/** Vector unitario que apunta desde el origen hacia el sol. */
export function sunDirection(world: Pick<WorldSettings, 'sunAzimuth' | 'sunElevation'>): { x: number; y: number; z: number } {
  const az = world.sunAzimuth * (Math.PI / 180);
  const el = world.sunElevation * (Math.PI / 180);
  const ce = Math.cos(el);
  return { x: Math.sin(az) * ce, y: Math.sin(el), z: Math.cos(az) * ce };
}

export function skyPresetLabel(id: SkyPresetId): string {
  return SKY_PRESETS.find((p) => p.id === id)?.label ?? id;
}

export function cloudPresetLabel(id: CloudPresetId): string {
  return CLOUD_PRESETS.find((p) => p.id === id)?.label ?? id;
}

export function terrainPresetLabel(id: TerrainPresetId): string {
  return TERRAIN_PRESETS.find((p) => p.id === id)?.label ?? id;
}

/** Detecta si el mundo tiene algún ajuste distinto al estudio por defecto. */
export function worldDomeKey(world?: WorldSettings | null): string {
  if (!world || !isWorldDomeActive(world)) return 'studio';
  return [
    world.skyPreset, world.skyTop, world.skyHorizon, world.skyBottom,
    world.sunEnabled ? 1 : 0, world.sunAzimuth, world.sunElevation, world.sunColor, world.sunIntensity, world.sunSize,
    world.stars, world.cloudsEnabled ? 1 : 0, world.cloudCoverage, world.cloudDensity, world.cloudColor, world.cloudShadow, world.cloudScale,
    world.horizonHaze,
  ].join('|');
}
