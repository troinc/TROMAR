import * as THREE from 'three';
import type { SurfaceType, Vec3 } from '../types';

/* ============================================================================
 * Sistema de impactos realistas según el material:
 * - Chispas MUY pequeñas, brillantes y alargadas en dirección de su velocidad
 *   SOLO al golpear METAL (8–20 partículas, vida 0.2–0.5 s, gravedad y rebote).
 * - Cartón: sin chispas, abolladura suave e impulso ligero.
 * - Goma: sin chispas, sin abolladura permanente, mayor rebote.
 * - Madera / Piedra / Cerámica: sin chispas, deformación mínima o nula.
 * ========================================================================== */

export interface DeformationSpec {
  shouldDeform: boolean;
  depthFactor: number;
  radiusFactor: number;
  impulseScale: number;
  emitSparks: boolean;
}

export function computeDeformationForSurface(surface: SurfaceType, falloff: number): DeformationSpec {
  const f = Math.max(0.15, Math.min(1, falloff));
  switch (surface) {
    case 'metal':
      return {
        shouldDeform: true,
        depthFactor: 0.12 * f,
        radiusFactor: 0.34,
        impulseScale: 0.85,
        emitSparks: true,
      };
    case 'cardboard':
      return {
        shouldDeform: true,
        depthFactor: 0.24 * f,
        radiusFactor: 0.48,
        impulseScale: 1.35,
        emitSparks: false,
      };
    case 'rubber':
      return {
        shouldDeform: false,
        depthFactor: 0,
        radiusFactor: 0,
        impulseScale: 1.65,
        emitSparks: false,
      };
    case 'wood':
      return {
        shouldDeform: true,
        depthFactor: 0.08 * f,
        radiusFactor: 0.3,
        impulseScale: 1.0,
        emitSparks: false,
      };
    case 'stone':
    case 'ceramic':
    default:
      return {
        shouldDeform: f > 0.5,
        depthFactor: f > 0.5 ? 0.045 * f : 0,
        radiusFactor: 0.24,
        impulseScale: surface === 'stone' ? 0.65 : 0.95,
        emitSparks: false,
      };
  }
}

interface SparkParticle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  maxLife: number;
}

interface SparkBurst {
  lines: THREE.LineSegments;
  particles: SparkParticle[];
  colorAttr: THREE.BufferAttribute;
  posAttr: THREE.BufferAttribute;
}

export class MetalSparkManager {
  private scene: THREE.Scene;
  private bursts: SparkBurst[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Emite entre 8 y 20 chispas diminutas, brillantes y alargadas según la normal del impacto. */
  emit(worldPoint: Vec3, normal: Vec3, intensity = 1) {
    const count = Math.max(8, Math.min(20, Math.round(10 + intensity * 8)));
    if (this.bursts.length > 10) {
      const old = this.bursts.shift()!;
      this.scene.remove(old.lines);
      old.lines.geometry.dispose();
      (old.lines.material as THREE.Material).dispose();
    }

    const n = new THREE.Vector3(normal.x, normal.y, normal.z);
    if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
    else n.normalize();

    // Base ortonormal alrededor de la normal
    const tangent = Math.abs(n.y) < 0.9
      ? new THREE.Vector3(0, 1, 0).cross(n).normalize()
      : new THREE.Vector3(1, 0, 0).cross(n).normalize();
    const bitangent = n.clone().cross(tangent).normalize();

    const particles: SparkParticle[] = [];
    const positions = new Float32Array(count * 2 * 3);
    const colors = new Float32Array(count * 2 * 3);

    for (let i = 0; i < count; i++) {
      // Cono abierto alrededor de la normal del golpe
      const az = Math.random() * Math.PI * 2;
      const spread = 0.25 + Math.random() * 0.95;
      const dir = n.clone()
        .addScaledVector(tangent, Math.cos(az) * spread)
        .addScaledVector(bitangent, Math.sin(az) * spread)
        .normalize();
      const speed = (2.8 + Math.random() * 5.2) * (0.7 + intensity * 0.45);
      particles.push({
        x: worldPoint.x + n.x * 0.015,
        y: worldPoint.y + n.y * 0.015,
        z: worldPoint.z + n.z * 0.015,
        vx: dir.x * speed,
        vy: dir.y * speed + 0.5,
        vz: dir.z * speed,
        life: 0,
        maxLife: 0.2 + Math.random() * 0.3, // 0.2 - 0.5 s
      });
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    const colorAttr = new THREE.BufferAttribute(colors, 3);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colorAttr);

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.renderOrder = 40;
    lines.raycast = () => undefined;
    this.scene.add(lines);
    this.bursts.push({ lines, particles, posAttr, colorAttr });
  }

  update(dt: number): boolean {
    if (!this.bursts.length) return false;
    const gravity = 14.5;
    const drag = 1.6;
    const floorY = 0.008;

    for (let b = this.bursts.length - 1; b >= 0; b--) {
      const burst = this.bursts[b];
      let alive = 0;
      const pArr = burst.posAttr.array as Float32Array;
      const cArr = burst.colorAttr.array as Float32Array;

      for (let i = 0; i < burst.particles.length; i++) {
        const sp = burst.particles[i];
        sp.life += dt;
        const base = i * 6;
        if (sp.life >= sp.maxLife) {
          pArr[base] = pArr[base + 1] = pArr[base + 2] = 0;
          pArr[base + 3] = pArr[base + 4] = pArr[base + 5] = 0;
          cArr[base] = cArr[base + 1] = cArr[base + 2] = 0;
          cArr[base + 3] = cArr[base + 4] = cArr[base + 5] = 0;
          continue;
        }
        alive += 1;

        const damp = Math.max(0, 1 - drag * dt);
        sp.vx *= damp;
        sp.vy = sp.vy * damp - gravity * dt;
        sp.vz *= damp;

        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.z += sp.vz * dt;

        // Rebote real contra el suelo
        if (sp.y < floorY) {
          sp.y = floorY;
          if (sp.vy < 0) sp.vy = -sp.vy * 0.45;
          sp.vx *= 0.72;
          sp.vz *= 0.72;
        }

        const t = sp.life / sp.maxLife;
        const fade = Math.max(0, 1 - t * t);
        // Segmento alargado proporcional a la velocidad (chispa realista fina)
        const streak = 0.022 + 0.014 * (1 - t);
        pArr[base] = sp.x;
        pArr[base + 1] = sp.y;
        pArr[base + 2] = sp.z;
        pArr[base + 3] = sp.x - sp.vx * streak;
        pArr[base + 4] = sp.y - sp.vy * streak;
        pArr[base + 5] = sp.z - sp.vz * streak;

        // Cabeza blanco-dorada -> cola naranja intensa
        cArr[base] = 1.0 * fade;
        cArr[base + 1] = (0.95 - t * 0.35) * fade;
        cArr[base + 2] = (0.72 - t * 0.65) * fade;
        cArr[base + 3] = 1.0 * fade * 0.7;
        cArr[base + 4] = 0.42 * fade * 0.6;
        cArr[base + 5] = 0.05 * fade * 0.4;
      }

      burst.posAttr.needsUpdate = true;
      burst.colorAttr.needsUpdate = true;

      if (alive === 0) {
        this.scene.remove(burst.lines);
        burst.lines.geometry.dispose();
        (burst.lines.material as THREE.Material).dispose();
        this.bursts.splice(b, 1);
      }
    }
    return this.bursts.length > 0;
  }

  dispose() {
    for (const b of this.bursts) {
      this.scene.remove(b.lines);
      b.lines.geometry.dispose();
      (b.lines.material as THREE.Material).dispose();
    }
    this.bursts = [];
  }
}
