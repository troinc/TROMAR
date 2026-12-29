import type { RenderSettings } from '../types';
import type { HardwareInfo } from './SceneEngine';

/* ============================================================================
 * Calculador de dispositivo: estima la potencia real (GPU, CPU, RAM, pantalla)
 * y decide un perfil de calidad para mantener 30+ FPS en equipos modestos
 * y acercarse a 60 FPS en móviles de gama media.
 * ========================================================================== */

export type DeviceTier = 'low' | 'medium' | 'high';

export interface DeviceLimits {
  /** Tope de devicePixelRatio antes de la escala de render. */
  maxDpr: number;
  shadowMapSize: number;
  shadowExtent: number;
  antialias: boolean;
  ibl: boolean;
  /** Octavas del ruido de nubes en el shader del cielo. */
  skyOctaves: 2 | 3 | 4;
  /** Cuántas luces de usuario pueden proyectar sombra a la vez. */
  maxShadowLights: number;
}

export interface DeviceProfile {
  tier: DeviceTier;
  label: string;
  score: number;
  reasons: string[];
  isMobile: boolean;
  cores: number;
  memoryGb: number | null;
  gpu: string;
  software: boolean;
  /** Objetivo de FPS del controlador adaptativo. */
  targetFps: number;
  limits: DeviceLimits;
  recommended: {
    renderScale: number;
    shadows: boolean;
    iblEnabled: boolean;
    autoQuality: boolean;
  };
}

export const DEVICE_TIER_LABEL: Record<DeviceTier, string> = {
  low: 'Básico',
  medium: 'Equilibrado',
  high: 'Potente',
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function detectMobile(explicit?: boolean): boolean {
  if (typeof explicit === 'boolean') return explicit;
  if (typeof window === 'undefined') return false;
  const coarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return (coarse && /Android|iPhone|iPad|iPod|Mobile/i.test(ua)) || /Android|iPhone|iPad|iPod/i.test(ua);
}

/**
 * Calcula el perfil de calidad a partir del hardware detectado.
 * @param hw Datos de `SceneEngine.getHardwareInfo()`.
 * @param coarse Forzar detección táctil/móvil (opcional, para pruebas).
 */
export function detectDeviceProfile(hw: HardwareInfo, coarse?: boolean): DeviceProfile {
  const gpuRaw = hw.gpu || 'GPU WebGL estándar';
  const gpu = gpuRaw.toLowerCase();
  const cores = hw.cpuCores > 0 ? Math.round(hw.cpuCores) : (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4);
  const memoryGb = hw.memoryGb;
  const isMobile = detectMobile(coarse);
  const reasons: string[] = [];
  let score = 56;

  const software = /swiftshader|llvmpipe|softpipe|software|microsoft basic render|mesa offscreen|basic render driver/.test(gpu);
  if (software) {
    score -= 44;
    reasons.push('Render por software detectado (sin aceleración GPU real)');
  } else if (/rtx|geforce (gtx|rtx)|radeon (rx|pro)|apple m[1-9]|arc a\d|quadro|titan|adreno 8|adreno 7[4-9]|immortalis|mali-g[78]/i.test(gpuRaw)) {
    score += 28;
    reasons.push('GPU dedicada o móvil de gama alta');
  } else if (/iris xe|iris plus|radeon vega|radeon graphics|apple gpu|adreno 7[0-3]|adreno 6[6-9]|mali-g[67]/i.test(gpuRaw)) {
    score += 5;
    reasons.push('GPU integrada moderna / móvil de gama media');
  } else if (/uhd graphics|hd graphics|mali|adreno|powervr|videocore|gma/i.test(gpuRaw)) {
    score -= 13;
    reasons.push('GPU integrada o móvil básica');
  }

  if (cores >= 8) { score += 9; reasons.push(`${cores} núcleos de CPU`); }
  else if (cores >= 4) { score += 0; reasons.push(`${cores} núcleos de CPU`); }
  else if (cores >= 2) { score -= 9; reasons.push(`Solo ${cores} núcleos de CPU`); }
  else { score -= 15; reasons.push(`CPU muy limitada (${cores} núcleos)`); }

  if (typeof memoryGb === 'number') {
    if (memoryGb >= 8) { score += 8; reasons.push(`${memoryGb} GB de RAM (o más)`); }
    else if (memoryGb >= 4) { score -= 2; reasons.push(`${memoryGb} GB de RAM`); }
    else { score -= 10; reasons.push(`Solo ${memoryGb} GB de RAM: se activará el modo de bajo consumo`); }
  } else {
    reasons.push('RAM no declarada por el navegador');
  }

  if (!hw.webgl2) { score -= 16; reasons.push('WebGL2 no disponible'); }
  if (isMobile) { score -= 5; reasons.push(isMobile ? 'Dispositivo móvil/táctil' : ''); }

  score = clamp(Math.round(score), 0, 100);
  let tier: DeviceTier = score >= 74 ? 'high' : score >= 46 ? 'medium' : 'low';
  if (software) tier = 'low';

  const targetFps = isMobile ? (tier === 'low' ? 45 : 60) : 30;

  const limits: DeviceLimits = tier === 'high'
    ? {
      maxDpr: isMobile ? 1.5 : 2,
      shadowMapSize: isMobile ? 1024 : 2048,
      shadowExtent: isMobile ? 14 : 20,
      antialias: true,
      ibl: true,
      skyOctaves: 3,
      maxShadowLights: 2,
    }
    : tier === 'medium'
      ? {
        maxDpr: isMobile ? 1.25 : 1.5,
        shadowMapSize: 1024,
        shadowExtent: 14,
        antialias: true,
        ibl: true,
        skyOctaves: 2,
        maxShadowLights: 1,
      }
      : {
        maxDpr: 1,
        shadowMapSize: 512,
        shadowExtent: 9,
        antialias: false,
        ibl: false,
        skyOctaves: 2,
        maxShadowLights: 1,
      };

  const recommended = {
    renderScale: 1,
    shadows: true,
    iblEnabled: limits.ibl,
    autoQuality: true,
  };

  return {
    tier,
    label: DEVICE_TIER_LABEL[tier],
    score,
    reasons: reasons.filter(Boolean),
    isMobile,
    cores,
    memoryGb: typeof memoryGb === 'number' ? memoryGb : null,
    gpu: gpuRaw,
    software,
    targetFps,
    limits,
    recommended,
  };
}

/** Ajustes de render recomendados para el perfil (para el botón «Aplicar recomendados»). */
export function recommendedRenderSettings(profile: DeviceProfile): Partial<RenderSettings> {
  return {
    autoQuality: true,
    renderScale: profile.recommended.renderScale,
    shadows: profile.recommended.shadows,
    iblEnabled: profile.recommended.iblEnabled,
  };
}

/** Describe el perfil en una línea corta para la barra de estado. */
export function describeProfile(profile: DeviceProfile): string {
  return `${profile.label} (${profile.score}/100) · objetivo ${profile.targetFps} FPS${profile.isMobile ? ' · móvil' : ''}`;
}
