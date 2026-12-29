import * as THREE from 'three';
import type { ParticleEmitterSpec, ParticlePreset, Vec3 } from '../types';

/* ============================================================================
 * Sistema realista y ligero de partículas VFX (THREE.Points con sprites suaves):
 * - Genera texturas alpha radiales / chispas / humo / gotas / llamas en caché
 *   (NO cubos ni cuadrados planos)
 * - 1 draw call por emisor / ráfaga -> fluido en PCs modestas y móviles.
 * ========================================================================== */

export const PARTICLE_PRESET_COLOR: Record<ParticlePreset, string> = {
  sparks: '#ffd080',
  dust: '#e2d4be',
  splash: '#8be0ff',
  smoke: '#cbd5e1',
  fire: '#ff7a2e',
  rain: '#bae6fd',
  snow: '#ffffff',
};

const spriteCache = new Map<ParticlePreset, THREE.CanvasTexture>();

function getParticleSprite(preset: ParticlePreset): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = spriteCache.get(preset);
  if (cached) return cached;

  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  ctx.clearRect(0, 0, size, size);

  if (preset === 'sparks') {
    // Chispa brillante alargada con núcleo incandescente
    ctx.save();
    ctx.translate(half, half);
    ctx.scale(1.0, 0.36);
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, half);
    g.addColorStop(0.0, 'rgba(255,255,245,1.0)');
    g.addColorStop(0.28, 'rgba(255,210,120,0.95)');
    g.addColorStop(0.62, 'rgba(255,115,30,0.45)');
    g.addColorStop(1.0, 'rgba(255,80,0,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, half, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (preset === 'dust' || preset === 'smoke') {
    // Nube difusa orgánica con varios lóbulos suaves
    const lobes = [
      [0, 0, half * 0.72, 0.55],
      [-7, -5, half * 0.48, 0.36],
      [8, -3, half * 0.45, 0.35],
      [2, 8, half * 0.5, 0.32],
    ];
    for (const [ox, oy, rad, alpha] of lobes) {
      const g = ctx.createRadialGradient(half + ox, half + oy, 1, half + ox, half + oy, rad);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(0.55, `rgba(235,235,240,${alpha * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(half + ox, half + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (preset === 'fire') {
    const g = ctx.createRadialGradient(half, half + 6, 2, half, half, half * 0.92);
    g.addColorStop(0.0, 'rgba(255,255,220,1.0)');
    g.addColorStop(0.32, 'rgba(255,175,60,0.92)');
    g.addColorStop(0.68, 'rgba(255,70,15,0.48)');
    g.addColorStop(1.0, 'rgba(180,20,0,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.92, 0, Math.PI * 2);
    ctx.fill();
  } else if (preset === 'splash') {
    const g = ctx.createRadialGradient(half - 4, half - 5, 1, half, half, half * 0.72);
    g.addColorStop(0.0, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.45, 'rgba(155,225,255,0.82)');
    g.addColorStop(0.85, 'rgba(80,175,240,0.28)');
    g.addColorStop(1.0, 'rgba(80,175,240,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.72, 0, Math.PI * 2);
    ctx.fill();
  } else if (preset === 'rain') {
    const g = ctx.createLinearGradient(half, 4, half, size - 4);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(220,242,255,0.9)');
    g.addColorStop(1, 'rgba(180,225,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(half - 2, 4, 4, size - 8);
  } else {
    // snow
    const g = ctx.createRadialGradient(half, half, 1, half, half, half * 0.65);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(240,248,255,0.68)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  spriteCache.set(preset, tex);
  return tex;
}

interface ParticleBurst {
  points: THREE.Points;
  vels: Float32Array;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  grow: number;
  baseSize: number;
}

export class ParticleBurstManager {
  private scene: THREE.Scene;
  private bursts: ParticleBurst[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  spawn(preset: ParticlePreset, origin: Vec3, count = 24, colorOverride?: string) {
    if (this.bursts.length > 22) {
      const oldest = this.bursts.shift()!;
      this.scene.remove(oldest.points);
      oldest.points.geometry.dispose();
      (oldest.points.material as THREE.Material).dispose();
    }

    const pos = new Float32Array(count * 3);
    const vels = new Float32Array(count * 3);
    const isDrop = preset === 'rain' || preset === 'snow';
    const speedBase = preset === 'sparks' ? 6.4 : preset === 'splash' ? 4.2 : preset === 'fire' ? 2.6 : preset === 'dust' ? 2.8 : 2.1;

    for (let i = 0; i < count; i++) {
      pos[i * 3] = origin.x + (Math.random() - 0.5) * (isDrop ? 8 : 0.22);
      pos[i * 3 + 1] = origin.y + (isDrop ? 3 + Math.random() * 4 : 0.06);
      pos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * (isDrop ? 8 : 0.22);

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.72;
      const spd = (0.35 + Math.random() * 0.85) * speedBase;
      if (isDrop) {
        vels[i * 3] = (Math.random() - 0.5) * 0.5;
        vels[i * 3 + 1] = preset === 'rain' ? -12 : -1.8;
        vels[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
      } else {
        vels[i * 3] = Math.cos(theta) * Math.sin(phi) * spd;
        vels[i * 3 + 1] = (preset === 'smoke' || preset === 'fire' ? 1.4 : 0.9) + Math.cos(phi) * spd * 0.85;
        vels[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * spd;
      }
    }

    const baseSize = preset === 'smoke' ? 0.65 : preset === 'dust' ? 0.52 : preset === 'fire' ? 0.48 : preset === 'sparks' ? 0.34 : preset === 'splash' ? 0.26 : preset === 'rain' ? 0.22 : 0.2;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color(colorOverride ?? PARTICLE_PRESET_COLOR[preset]),
      map: getParticleSprite(preset),
      size: baseSize,
      sizeAttenuation: true,
      alphaTest: 0.01,
      transparent: true,
      opacity: preset === 'smoke' ? 0.6 : preset === 'dust' ? 0.72 : 0.96,
      depthWrite: false,
      blending: preset === 'sparks' || preset === 'fire' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.renderOrder = 35;
    points.raycast = () => undefined;
    this.scene.add(points);

    const maxLife = preset === 'smoke' ? 1.25 : preset === 'dust' ? 0.95 : preset === 'fire' ? 0.85 : preset === 'sparks' ? 0.52 : 0.78;
    const gravity = preset === 'smoke' || preset === 'fire' ? -1.4 : preset === 'dust' ? 1.8 : 9.8;
    const drag = preset === 'dust' || preset === 'smoke' ? 2.8 : preset === 'sparks' ? 1.5 : 0.6;
    const grow = preset === 'smoke' || preset === 'dust' ? 1.35 : preset === 'fire' ? -0.4 : -0.25;
    this.bursts.push({ points, vels, life: 0, maxLife, gravity, drag, grow, baseSize });
  }

  update(dt: number): boolean {
    if (!this.bursts.length) return false;
    for (let b = this.bursts.length - 1; b >= 0; b--) {
      const burst = this.bursts[b];
      burst.life += dt;
      if (burst.life >= burst.maxLife) {
        this.scene.remove(burst.points);
        burst.points.geometry.dispose();
        (burst.points.material as THREE.Material).dispose();
        this.bursts.splice(b, 1);
        continue;
      }
      const t = burst.life / burst.maxLife;
      const pos = burst.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const damp = Math.max(0, 1 - burst.drag * dt);
      for (let i = 0; i < pos.count; i++) {
        burst.vels[i * 3] *= damp;
        burst.vels[i * 3 + 1] = burst.vels[i * 3 + 1] * damp - burst.gravity * dt;
        burst.vels[i * 3 + 2] *= damp;
        arr[i * 3] += burst.vels[i * 3] * dt;
        arr[i * 3 + 1] += burst.vels[i * 3 + 1] * dt;
        arr[i * 3 + 2] += burst.vels[i * 3 + 2] * dt;
      }
      pos.needsUpdate = true;
      const mat = burst.points.material as THREE.PointsMaterial;
      mat.opacity = Math.max(0, (1 - t) * (1 - t * 0.35)) * 0.95;
      mat.size = Math.max(0.05, burst.baseSize * (1 + burst.grow * t));
    }
    return true;
  }

  dispose() {
    for (const burst of this.bursts) {
      this.scene.remove(burst.points);
      burst.points.geometry.dispose();
      (burst.points.material as THREE.Material).dispose();
    }
    this.bursts = [];
  }
}

export function buildEmitterPoints(spec: ParticleEmitterSpec): { points: THREE.Points; vels: Float32Array } {
  const count = Math.max(10, Math.min(800, Math.round(spec.count)));
  const pos = new Float32Array(count * 3);
  const vels = new Float32Array(count * 3);
  const isArea = spec.preset === 'rain' || spec.preset === 'snow';
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spec.spread * (isArea ? 6 : 1);
    pos[i * 3 + 1] = Math.random() * (isArea ? 10 : 2.5);
    pos[i * 3 + 2] = (Math.random() - 0.5) * spec.spread * (isArea ? 6 : 1);
    vels[i * 3] = (Math.random() - 0.5) * spec.speed * 0.35;
    vels[i * 3 + 1] = isArea ? -spec.speed * (spec.preset === 'rain' ? 3.2 : 0.7) : spec.speed * (0.5 + Math.random() * 0.7);
    vels[i * 3 + 2] = (Math.random() - 0.5) * spec.speed * 0.35;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: new THREE.Color(spec.color || PARTICLE_PRESET_COLOR[spec.preset]),
    map: getParticleSprite(spec.preset),
    size: Math.max(0.08, spec.size * (spec.preset === 'smoke' || spec.preset === 'dust' ? 2.4 : 1.7)),
    sizeAttenuation: true,
    alphaTest: 0.01,
    transparent: true,
    opacity: spec.preset === 'smoke' ? 0.52 : 0.9,
    depthWrite: false,
    blending: spec.preset === 'fire' || spec.preset === 'sparks' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.userData.isParticleEmitter = true;
  points.raycast = () => undefined;
  return { points, vels };
}

export function stepEmitterPoints(points: THREE.Points, vels: Float32Array, spec: ParticleEmitterSpec, dt: number) {
  const pos = points.geometry.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  const isArea = spec.preset === 'rain' || spec.preset === 'snow';
  const hMax = isArea ? 10 : 3.2;
  for (let i = 0; i < pos.count; i++) {
    arr[i * 3] += vels[i * 3] * dt;
    arr[i * 3 + 1] += vels[i * 3 + 1] * dt;
    arr[i * 3 + 2] += vels[i * 3 + 2] * dt;
    if (isArea && arr[i * 3 + 1] < 0) {
      arr[i * 3] = (Math.random() - 0.5) * spec.spread * 6;
      arr[i * 3 + 1] = hMax;
      arr[i * 3 + 2] = (Math.random() - 0.5) * spec.spread * 6;
    } else if (!isArea && arr[i * 3 + 1] > hMax) {
      arr[i * 3] = (Math.random() - 0.5) * spec.spread;
      arr[i * 3 + 1] = 0;
      arr[i * 3 + 2] = (Math.random() - 0.5) * spec.spread;
    }
  }
  pos.needsUpdate = true;
}
