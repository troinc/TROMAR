import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { QualityPresetId, RenderSettings } from '../types';

/* ============================================================================
 * Post-procesado ligero y real (EffectComposer):
 * - Bloom selectivo (sol, emisivos, chispas)
 * - Vignette + Color Grading (contraste, saturación, calidez) en 1 solo pase
 * - Presets Bajo / Medio / Alto / Ultra (en «Bajo» se omite el composer para
 *   mantener 30+ FPS en PCs de oficina y hasta 60 FPS en móvil).
 * ========================================================================== */

const ColorGradeVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uVignette: { value: 0.25 },
    uContrast: { value: 1.0 },
    uSaturation: { value: 1.0 },
    uWarmth: { value: 0.0 },
    uAoStrength: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision mediump float;
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uVignette;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uAoStrength;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;
      // Oclusión/rebote de contacto ligero en espacio de pantalla (sin pase extra de profundidad)
      if (uAoStrength > 0.001) {
        vec2 px = 2.0 / max(uResolution, vec2(1.0));
        vec3 n1 = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb;
        vec3 n2 = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
        vec3 n3 = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb;
        vec3 n4 = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
        vec3 avg = (n1 + n2 + n3 + n4) * 0.25;
        float lumaC = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float lumaA = dot(avg, vec3(0.2126, 0.7152, 0.0722));
        float crease = clamp((lumaA - lumaC) * 2.2, 0.0, 0.32);
        // Rebote sutil del color vecino sobre zonas de sombra
        col = mix(col, col * (1.0 - crease * uAoStrength) + avg * (crease * 0.35 * uAoStrength), uAoStrength);
      }
      // Contraste
      col = (col - 0.5) * uContrast + 0.5;
      // Saturación
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      // Calidez (atardecer / cinematográfico)
      col.r += uWarmth * 0.09;
      col.b -= uWarmth * 0.07;
      // Viñeta suave
      float d = length(vUv - 0.5);
      float vig = 1.0 - smoothstep(0.32, 0.85, d) * uVignette;
      col *= vig;
      gl_FragColor = vec4(max(col, 0.0), texel.a);
    }
  `,
};

export const QUALITY_PRESET_SETTINGS: Record<QualityPresetId, Partial<RenderSettings>> = {
  low: {
    qualityPreset: 'low',
    renderScale: 0.7,
    shadows: false,
    iblEnabled: false,
    bloomEnabled: false,
    bloomStrength: 0,
    vignetteEnabled: false,
    vignetteStrength: 0,
    ssaoEnabled: false,
    planarReflections: false,
  },
  medium: {
    qualityPreset: 'medium',
    renderScale: 0.9,
    shadows: true,
    iblEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.25,
    vignetteEnabled: true,
    vignetteStrength: 0.2,
    ssaoEnabled: false,
    planarReflections: false,
  },
  high: {
    qualityPreset: 'high',
    renderScale: 1.0,
    shadows: true,
    iblEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.4,
    vignetteEnabled: true,
    vignetteStrength: 0.28,
    ssaoEnabled: true,
    planarReflections: true,
  },
  ultra: {
    qualityPreset: 'ultra',
    renderScale: 1.25,
    shadows: true,
    iblEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.55,
    vignetteEnabled: true,
    vignetteStrength: 0.34,
    ssaoEnabled: true,
    planarReflections: true,
  },
};

export class PostFxPipeline {
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private gradePass: ShaderPass;
  private width = 1;
  private height = 1;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.25, 0.45, 0.92);
    this.gradePass = new ShaderPass(ColorGradeVignetteShader);
    this.gradePass.uniforms.uResolution.value.set(this.width, this.height);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.gradePass);
  }

  resize(w: number, h: number, dpr: number) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    this.gradePass.uniforms.uResolution.value.set(this.width * dpr, this.height * dpr);
    // Bloom a resolución reducida (0.35x) para ahorrar fill-rate en gráficas integradas de escritorio
    this.bloomPass.setSize(Math.max(1, Math.floor(this.width * 0.35)), Math.max(1, Math.floor(this.height * 0.35)));
  }

  shouldUse(rs?: RenderSettings): boolean {
    if (!rs) return false;
    if (rs.qualityPreset === 'low') return false;
    const anyGrade = rs.vignetteEnabled || (rs.contrast ?? 1) !== 1 || (rs.saturation ?? 1) !== 1 || (rs.warmth ?? 0) !== 0;
    const hasBloom = rs.bloomEnabled === true && (rs.bloomStrength ?? 0.2) > 0.01;
    // En perfil medio omite EffectComposer salvo que Bloom o gradación de color estén activos explícitamente
    if (rs.qualityPreset === 'medium') return Boolean(hasBloom || (rs.vignetteEnabled && (rs.vignetteStrength ?? 0) > 0.01));
    return Boolean(hasBloom || rs.ssaoEnabled || anyGrade);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, rs: RenderSettings) {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.bloomPass.enabled = rs.bloomEnabled === true && (rs.bloomStrength ?? 0.2) > 0.01;
    this.bloomPass.strength = rs.bloomStrength ?? 0.25;
    this.gradePass.uniforms.uVignette.value = rs.vignetteEnabled ? (rs.vignetteStrength ?? 0.22) : 0;
    this.gradePass.uniforms.uContrast.value = rs.contrast ?? 1.0;
    this.gradePass.uniforms.uSaturation.value = rs.saturation ?? 1.0;
    this.gradePass.uniforms.uWarmth.value = rs.warmth ?? 0.0;
    this.gradePass.uniforms.uAoStrength.value = (rs.ssaoEnabled && (rs.qualityPreset === 'high' || rs.qualityPreset === 'ultra')) ? 0.65 : 0.0;
    this.composer.render();
  }

  dispose() {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
