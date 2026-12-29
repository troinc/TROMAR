import * as THREE from 'three';
import type { MaterialDef, SurfaceType } from '../types';

/* ============================================================================
 * Generador ligero de texturas PBR procedurales (CanvasTexture) en caché:
 * - cardboard: cartón corrugado real con solapas, cinta de embalaje y bordes gastados
 * - wood: veta de madera orgánica con tablones
 * - plaster: plataforma blanca mate arquitectónica (estudio de render)
 * - concrete: hormigón fino
 * - stone: roca / piedra natural rugosa
 * - metal: metal cepillado direccional
 * - rubber: goma punteada mate
 * - ceramic: cerámica moteada suave
 * Además provee `inferSurfaceType` para sonido, deformación y chispas por material.
 * ========================================================================== */

export type ProceduralTexKind = 'none' | 'cardboard' | 'wood' | 'plaster' | 'concrete' | 'stone' | 'metal' | 'rubber' | 'ceramic';

const texCache = new Map<ProceduralTexKind, THREE.CanvasTexture>();
const bumpCache = new Map<ProceduralTexKind, THREE.CanvasTexture>();
const normalCache = new Map<ProceduralTexKind, THREE.CanvasTexture>();

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finalize(canvas: HTMLCanvasElement, srgb: boolean, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

/** Convierte un canvas de alturas en un normal map real (RGB tangente) para Three.js. */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.2): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext('2d')!;
  const dst = ctx.createImageData(w, h);
  const sample = (x: number, y: number) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nz = 1.0;
      const len = Math.hypot(-dx, -dy, nz) || 1;
      const i = (y * w + x) * 4;
      dst.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      dst.data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      dst.data[i + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      dst.data[i + 3] = 255;
    }
  }
  ctx.putImageData(dst, 0, 0);
  return outCanvas;
}

export function inferProceduralTex(name: string): ProceduralTexKind {
  const n = name.toLowerCase();
  if (n.includes('carton') || n.includes('cartón') || n.includes('caja') || n.includes('box') || n.includes('crate') || n.includes('paquete') || n.includes('cardboard')) return 'cardboard';
  if (n.includes('madera') || n.includes('wood') || n.includes('tabla') || n.includes('tronco')) return 'wood';
  if (n.includes('cromo') || n.includes('oro') || n.includes('metal') || n.includes('acero') || n.includes('hierro') || n.includes('pesada') || n.includes('steel') || n.includes('gold')) return 'metal';
  if (n.includes('rebote') || n.includes('goma') || n.includes('caucho') || n.includes('rubber') || n.includes('pelota')) return 'rubber';
  if (n.includes('piedra') || n.includes('roca') || n.includes('stone') || n.includes('granito')) return 'stone';
  if (n.includes('concreto') || n.includes('hormigon') || n.includes('cemento') || n.includes('asfalto') || n.includes('concrete')) return 'concrete';
  if (n.includes('ceramica') || n.includes('cerámica') || n.includes('cabeza') || n.includes('robot') || n.includes('porcelana')) return 'ceramic';
  if (n.includes('suelo') || n.includes('piso') || n.includes('plataforma') || n.includes('escenario') || n.includes('floor')) return 'plaster';
  return 'none';
}

export function inferSurfaceType(def?: Pick<MaterialDef, 'name' | 'metalness' | 'roughness' | 'proceduralTex' | 'surfaceType'> | null): SurfaceType {
  if (!def) return 'stone';
  if (def.surfaceType) return def.surfaceType;
  const tex = def.proceduralTex && def.proceduralTex !== 'none' ? def.proceduralTex : inferProceduralTex(def.name ?? '');
  if (tex === 'cardboard') return 'cardboard';
  if (tex === 'metal') return 'metal';
  if (tex === 'wood') return 'wood';
  if (tex === 'rubber') return 'rubber';
  if (tex === 'ceramic') return 'ceramic';
  if (tex === 'stone' || tex === 'concrete' || tex === 'plaster') return 'stone';
  if ((def.metalness ?? 0) >= 0.55) return 'metal';
  return 'stone';
}

export function getProceduralTexture(kind: ProceduralTexKind): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} | null {
  if (kind === 'none' || typeof document === 'undefined') return null;
  if (texCache.has(kind) && bumpCache.has(kind) && normalCache.has(kind)) {
    return {
      map: texCache.get(kind)!,
      bumpMap: bumpCache.get(kind)!,
      normalMap: normalCache.get(kind)!,
    };
  }

  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const c = colCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const b = bCanvas.getContext('2d')!;

  const rng = makeRng(kind.length * 9176 + 1337);
  let normalStrength = 2.0;

  if (kind === 'cardboard') {
    normalStrength = 3.2;
    // Base kraft de cartón corrugado
    c.fillStyle = '#c99f6e';
    c.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);

    // Acanalado sutil horizontal típico del cartón corrugado
    for (let y = 0; y < size; y++) {
      const flute = Math.sin(y * 1.15) * 6;
      const tone = Math.round(flute);
      c.fillStyle = `rgb(${201 + tone}, ${159 + Math.round(tone * 0.85)}, ${110 + Math.round(tone * 0.65)})`;
      c.fillRect(0, y, size, 1);
      const bv = Math.round(128 + flute * 3.5);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(0, y, size, 1);
    }

    // Fibras de papel kraft reciclado
    for (let i = 0; i < 3600; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 1 + rng() * 5;
      c.fillStyle = rng() > 0.45 ? 'rgba(92,58,28,0.14)' : 'rgba(242,216,178,0.16)';
      c.fillRect(x, y, len, 1);
      const bv = Math.round(118 + rng() * 20);
      b.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
      b.fillRect(x, y, len, 1);
    }

    // Bordes ligeramente desgastados y sombreados (efecto caja real)
    const edgeGrad = c.createLinearGradient(0, 0, 0, size);
    edgeGrad.addColorStop(0, 'rgba(90,56,28,0.34)');
    edgeGrad.addColorStop(0.06, 'rgba(90,56,28,0.0)');
    edgeGrad.addColorStop(0.94, 'rgba(90,56,28,0.0)');
    edgeGrad.addColorStop(1, 'rgba(90,56,28,0.34)');
    c.fillStyle = edgeGrad;
    c.fillRect(0, 0, size, size);

    const edgeGradX = c.createLinearGradient(0, 0, size, 0);
    edgeGradX.addColorStop(0, 'rgba(90,56,28,0.3)');
    edgeGradX.addColorStop(0.05, 'rgba(90,56,28,0.0)');
    edgeGradX.addColorStop(0.95, 'rgba(90,56,28,0.0)');
    edgeGradX.addColorStop(1, 'rgba(90,56,28,0.3)');
    c.fillStyle = edgeGradX;
    c.fillRect(0, 0, size, size);

    // Línea divisoria de las solapas de la caja
    c.fillStyle = 'rgba(72,42,18,0.68)';
    c.fillRect(0, size / 2 - 2, size, 3);
    b.fillStyle = '#242424';
    b.fillRect(0, size / 2 - 2, size, 4);

    // Cinta de embalaje translúcida ámbar sobre la junta + tiras laterales
    c.fillStyle = 'rgba(218,186,128,0.62)';
    c.fillRect(0, size / 2 - 18, size, 36);
    c.fillStyle = 'rgba(255,244,218,0.22)';
    c.fillRect(0, size / 2 - 16, size, 4);
    b.fillStyle = '#9e9e9e';
    b.fillRect(0, size / 2 - 18, size, 36);

    // Tira perpendicular de cinta superior/inferior
    c.fillStyle = 'rgba(214,180,122,0.45)';
    c.fillRect(size / 2 - 16, 0, 32, size / 2 - 18);
    c.fillRect(size / 2 - 16, size / 2 + 18, 32, size / 2 - 18);

    // Pequeños golpes/rasguños en esquinas
    c.strokeStyle = 'rgba(245,222,184,0.35)';
    c.lineWidth = 2;
    c.strokeRect(3, 3, size - 6, size - 6);
    for (let i = 0; i < 40; i++) {
      const sx = rng() * size;
      const sy = rng() > 0.5 ? rng() * 16 : size - rng() * 16;
      c.fillStyle = 'rgba(240,218,186,0.38)';
      c.fillRect(sx, sy, 3 + rng() * 8, 1.5);
    }

    // Sello simple de manipulación en esquina (estilo paquete)
    c.strokeStyle = 'rgba(65,38,16,0.52)';
    c.lineWidth = 1.5;
    c.strokeRect(20, 22, 42, 22);
    c.fillStyle = 'rgba(65,38,16,0.52)';
    c.font = 'bold 9px monospace';
    c.fillText('FRAGIL', 24, 36);
  } else if (kind === 'wood') {
    c.fillStyle = '#b47a44';
    c.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const wave = Math.sin(y * 0.14) * 14 + Math.sin(y * 0.045) * 20;
      const shade = Math.round((Math.sin((y + wave) * 0.35) * 0.5 + 0.5) * 38);
      c.fillStyle = `rgb(${172 - shade}, ${114 - Math.round(shade * 0.72)}, ${62 - Math.round(shade * 0.45)})`;
      c.fillRect(0, y, size, 1);
      const bv = 112 + shade;
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(0, y, size, 1);
    }
    c.strokeStyle = 'rgba(60,32,12,0.5)';
    c.lineWidth = 3;
    b.strokeStyle = '#363636';
    b.lineWidth = 3;
    for (let p = 0; p < 4; p++) {
      const y = p * 64;
      c.beginPath(); c.moveTo(0, y); c.lineTo(size, y); c.stroke();
      b.beginPath(); b.moveTo(0, y); b.lineTo(size, y); b.stroke();
    }
  } else if (kind === 'plaster') {
    normalStrength = 0.8;
    c.fillStyle = '#f2f4f8';
    c.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    for (let i = 0; i < 2000; i++) {
      const x = rng() * size, y = rng() * size;
      const d = Math.round(234 + rng() * 18);
      c.fillStyle = `rgba(${d},${d + 1},${d + 2},0.35)`;
      c.fillRect(x, y, 2, 2);
      const bv = Math.round(123 + rng() * 10);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x, y, 2, 2);
    }
    // Cuadrícula arquitectónica muy suave para leer sombras y escala en plataforma blanca
    c.strokeStyle = 'rgba(148,163,184,0.18)';
    c.lineWidth = 1;
    b.strokeStyle = '#747474';
    b.lineWidth = 1;
    for (let g = 0; g <= size; g += 64) {
      c.beginPath(); c.moveTo(g, 0); c.lineTo(g, size); c.stroke();
      c.beginPath(); c.moveTo(0, g); c.lineTo(size, g); c.stroke();
      b.beginPath(); b.moveTo(g, 0); b.lineTo(g, size); b.stroke();
      b.beginPath(); b.moveTo(0, g); b.lineTo(size, g); b.stroke();
    }
  } else if (kind === 'stone' || kind === 'concrete') {
    normalStrength = kind === 'stone' ? 3.5 : 2.2;
    const base = kind === 'stone' ? 148 : 196;
    c.fillStyle = `rgb(${base},${base + 2},${base + 5})`;
    c.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    for (let i = 0; i < 4500; i++) {
      const x = rng() * size, y = rng() * size, s = 1 + rng() * (kind === 'stone' ? 5 : 3);
      const v = Math.round(base - 32 + rng() * 64);
      c.fillStyle = `rgba(${v},${v + 1},${v + 3},0.35)`;
      c.fillRect(x, y, s, s);
      const bv = Math.round(70 + rng() * 115);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x, y, s, s);
    }
  } else if (kind === 'metal') {
    normalStrength = 1.4;
    c.fillStyle = '#e5eaf2';
    c.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const v = Math.round(218 + (rng() - 0.5) * 26);
      c.fillStyle = `rgb(${v},${v},${Math.min(255, v + 4)})`;
      c.fillRect(0, y, size, 1);
      const bv = Math.round(128 + (rng() - 0.5) * 32);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(0, y, size, 1);
    }
  } else if (kind === 'rubber') {
    normalStrength = 2.6;
    c.fillStyle = '#f8f8f8';
    c.fillRect(0, 0, size, size);
    b.fillStyle = '#787878';
    b.fillRect(0, 0, size, size);
    for (let y = 8; y < size; y += 16) {
      for (let x = 8; x < size; x += 16) {
        const off = (Math.floor(y / 16) % 2) * 8;
        c.fillStyle = 'rgba(0,0,0,0.09)';
        c.beginPath(); c.arc((x + off) % size, y, 4.0, 0, Math.PI * 2); c.fill();
        b.fillStyle = '#c4c4c4';
        b.beginPath(); b.arc((x + off) % size, y, 4.0, 0, Math.PI * 2); b.fill();
      }
    }
  } else {
    // ceramic
    normalStrength = 1.0;
    c.fillStyle = '#f8fafc';
    c.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    for (let i = 0; i < 1200; i++) {
      const x = rng() * size, y = rng() * size;
      const d = Math.round(218 + rng() * 32);
      c.fillStyle = `rgba(${d},${d + 2},${Math.min(255, d + 4)},0.25)`;
      c.fillRect(x, y, 2, 2);
      const bv = Math.round(125 + rng() * 8);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.fillRect(x, y, 2, 2);
    }
  }

  const repeat = kind === 'plaster' ? 6 : kind === 'cardboard' ? 1 : kind === 'wood' ? 1 : 2;
  const nCanvas = heightToNormalCanvas(bCanvas, normalStrength);
  const map = finalize(colCanvas, true, repeat);
  const bumpMap = finalize(bCanvas, false, repeat);
  const normalMap = finalize(nCanvas, false, repeat);
  texCache.set(kind, map);
  bumpCache.set(kind, bumpMap);
  normalCache.set(kind, normalMap);
  return { map, bumpMap, normalMap };
}
