import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { inferProceduralTex, inferSurfaceType } from '../src/engine/proceduralTextures.ts';
import { computeDeformationForSurface } from '../src/engine/impactSystem.ts';
import { interpolatePose } from '../src/engine/physics.ts';
import { normalizeRenderSettings } from '../src/engine/project.ts';
import { layerToCode, PAINT_CODE_EXCLUDE } from '../src/engine/vertexPaint.ts';

test('cajas usan textura de cartón corrugado y superficie cardboard', () => {
  assert.equal(inferProceduralTex('Caja_Carton'), 'cardboard');
  assert.equal(inferProceduralTex('Caja dinámica'), 'cardboard');
  assert.equal(inferProceduralTex('Tabla_Madera'), 'wood');
  assert.equal(inferSurfaceType({ name: 'Caja_Carton', metalness: 0, roughness: 0.9 }), 'cardboard');
  assert.equal(inferSurfaceType({ name: 'Bola_Acero', metalness: 0.95, roughness: 0.15 }), 'metal');
  assert.equal(inferSurfaceType({ name: 'Bola_Rebote_Goma', metalness: 0, roughness: 0.6 }), 'rubber');
});

test('reacción al golpe depende del tipo de material (chispas SOLO en metal)', () => {
  const metal = computeDeformationForSurface('metal', 0.9);
  assert.equal(metal.emitSparks, true);

  const cardboard = computeDeformationForSurface('cardboard', 0.8);
  assert.equal(cardboard.emitSparks, false);
  assert.equal(cardboard.shouldDeform, true);
  assert.ok(cardboard.depthFactor > 0);

  const rubber = computeDeformationForSurface('rubber', 1.0);
  assert.equal(rubber.emitSparks, false);
  assert.equal(rubber.shouldDeform, false);
  assert.ok(rubber.impulseScale > 1.2);

  const stoneWeak = computeDeformationForSurface('stone', 0.35);
  assert.equal(stoneWeak.emitSparks, false);
  assert.equal(stoneWeak.shouldDeform, false);

  const stoneHard = computeDeformationForSurface('stone', 1.0);
  assert.equal(stoneHard.emitSparks, false);
  assert.equal(stoneHard.shouldDeform, true);
});

test('interpolación física 60Hz -> 120/144Hz interpola posición y rotación', () => {
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const mid = interpolatePose({ x: 0, y: 0, z: 0 }, { x: 10, y: 4, z: -2 }, q0, q1, 0.5);
  assert.equal(mid.position.x, 5);
  assert.equal(mid.position.y, 2);
  assert.equal(mid.position.z, -1);
  assert.ok(Math.abs(mid.quaternion.angleTo(q0) - Math.PI / 4) < 0.001);
});

test('ajustes de render permiten intensidades personalizadas sin tope rígido', () => {
  const rs = normalizeRenderSettings({ exposure: 6.5, hemiIntensity: 12.0, bloomStrength: 3.5 });
  assert.equal(rs.exposure, 6.5);
  assert.equal(rs.hemiIntensity, 12.0);
  assert.equal(rs.bloomStrength, 3.5);
});

test('máscara pintar «Sin física» usa código de exclusión', () => {
  assert.equal(layerToCode('none'), PAINT_CODE_EXCLUDE);
});
