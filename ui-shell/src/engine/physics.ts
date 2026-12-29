import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { ResourceItem, SceneNode, Vec3 } from '../types';
import { buildGeometry } from './geometry';
import { parseModelBytes } from './assets';
import { extractTrimeshBuffers } from './modelTools';
import { clusterPaintedZones } from './vertexPaint';

export interface PhysicsPose { id: string; position: Vec3; rotation: Vec3 }

export interface PhysicsStartOptions {
  ground: boolean;
  gravity: number;
  resources?: ResourceItem[];
  /** Reutiliza modelos ya parseados en SceneEngine para no duplicar RAM ni re-parsear GLB. */
  getCachedModel?: (resId: string, byteLength: number) => THREE.Object3D | null;
  /** En Play Mode convierte todas las mallas visibles sin físicas en colisionadores fijos sólidos. */
  includeAllMeshesAsColliders?: boolean;
  /** IDs de nodos controlados por keyframes de animación (cuerpos cinemáticos). */
  kinematicIds?: Set<string>;
  /** Activa el controlador de personaje POV (cápsula Rapier con colisiones y empuje). */
  playerStart?: Vec3;
  getPose: (id: string) => { position: Vec3; rotation: Vec3; scale: Vec3 } | null;
  onTick: (poses: PhysicsPose[]) => void;
}

interface BodyEntry {
  body: RAPIER.RigidBody;
  dynamic: boolean;
  prevPos: Vec3;
  currPos: Vec3;
  prevQuat: THREE.Quaternion;
  currQuat: THREE.Quaternion;
}

/** Función pura de interpolación de pose para pantallas de 120/144 Hz (también cubierta por tests). */
export function interpolatePose(
  prevPos: Vec3,
  currPos: Vec3,
  prevQuat: THREE.Quaternion,
  currQuat: THREE.Quaternion,
  alpha: number,
): { position: Vec3; quaternion: THREE.Quaternion } {
  const a = Math.max(0, Math.min(1, alpha));
  return {
    position: {
      x: prevPos.x + (currPos.x - prevPos.x) * a,
      y: prevPos.y + (currPos.y - prevPos.y) * a,
      z: prevPos.z + (currPos.z - prevPos.z) * a,
    },
    quaternion: prevQuat.clone().slerp(currQuat, a),
  };
}

let initialized: Promise<void> | null = null;
async function ensureRapier() {
  if (!initialized) initialized = RAPIER.init();
  await initialized;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const STEP = 1 / 60;

function quatFromDeg(r: Vec3): { x: number; y: number; z: number; w: number } {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r.x * DEG, r.y * DEG, r.z * DEG, 'XYZ'));
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

export class PhysicsWorld {
  private world: RAPIER.World;
  private bodies = new Map<string, BodyEntry>();
  private colliderToId = new Map<number, string>();
  private playerBody: RAPIER.RigidBody | null = null;
  private playerCollider: RAPIER.Collider | null = null;
  private playerController: RAPIER.KinematicCharacterController | null = null;
  private playerVelY = 0;
  private playerGrounded = false;
  private playerEyeOffset = 0.85;
  private onPlayerPos: ((eyePos: Vec3) => void) | null = null;
  private playerInput = { yaw: 0, fwd: 0, right: 0, sprint: false, jump: false };
  private grabbed: { id: string; entry: BodyEntry; target: Vec3; lastPos: Vec3; lastTime: number; vel: Vec3 } | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private running = false;
  private onTick: (poses: PhysicsPose[]) => void;
  private tmpEuler = new THREE.Euler();
  private tmpQuat = new THREE.Quaternion();

  private constructor(world: RAPIER.World, onTick: (poses: PhysicsPose[]) => void) {
    this.world = world;
    this.onTick = onTick;
  }

  static async start(nodes: SceneNode[], opts: PhysicsStartOptions): Promise<PhysicsWorld> {
    await ensureRapier();
    const world = new RAPIER.World({ x: 0, y: Number.isFinite(opts.gravity) ? opts.gravity : -9.81, z: 0 });
    const pw = new PhysicsWorld(world, opts.onTick);
    await pw.build(nodes, opts);

    pw.last = performance.now();
    pw.running = true;
    const loop = (now: number) => {
      if (!pw.running) return;
      pw.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, Math.max(0, (now - pw.last) / 1000));
      pw.last = now;
      pw.acc = Math.min(pw.acc + dt, 0.25);
      let steps = 0;
      while (pw.acc >= STEP && steps < 5) {
        // Guardar estado previo in-place para evitar asignaciones de GC en cada paso de 60 Hz
        for (const entry of pw.bodies.values()) {
          if (!entry.dynamic) continue;
          const t = entry.body.translation();
          const r = entry.body.rotation();
          entry.prevPos.x = entry.currPos.x;
          entry.prevPos.y = entry.currPos.y;
          entry.prevPos.z = entry.currPos.z;
          entry.prevQuat.copy(entry.currQuat);
          entry.currPos.x = t.x;
          entry.currPos.y = t.y;
          entry.currPos.z = t.z;
          entry.currQuat.set(r.x, r.y, r.z, r.w);
        }
        if (pw.grabbed && pw.grabbed.entry.dynamic) {
          const b = pw.grabbed.entry.body;
          const t = b.translation();
          const dx = pw.grabbed.target.x - t.x;
          const dy = pw.grabbed.target.y - t.y;
          const dz = pw.grabbed.target.z - t.z;
          b.wakeUp();
          b.setLinvel({ x: dx * 22, y: dy * 22, z: dz * 22 }, true);
          b.setAngvel({ x: b.angvel().x * 0.85, y: b.angvel().y * 0.85, z: b.angvel().z * 0.85 }, true);
        }
        pw.stepPlayerInternal(STEP);
        pw.world.timestep = STEP;
        pw.world.step();
        pw.acc -= STEP;
        steps += 1;
      }
      if (steps > 0) {
        for (const entry of pw.bodies.values()) {
          if (!entry.dynamic) continue;
          const t = entry.body.translation();
          const r = entry.body.rotation();
          entry.currPos.x = t.x;
          entry.currPos.y = t.y;
          entry.currPos.z = t.z;
          entry.currQuat.set(r.x, r.y, r.z, r.w);
        }
      }
      const alpha = Math.max(0, Math.min(1, pw.acc / STEP));
      pw.emitPoses(alpha);
      if (pw.playerBody && pw.onPlayerPos) {
        const pt = pw.playerBody.translation();
        pw.onPlayerPos({ x: pt.x, y: pt.y + pw.playerEyeOffset, z: pt.z });
      }
    };
    pw.raf = requestAnimationFrame(loop);
    return pw;
  }

  private async build(nodes: SceneNode[], opts: PhysicsStartOptions) {
    /* Suelo de simulación explícito (no forma parte de la escena exportada) */
    if (opts.ground) {
      const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.1, 0));
      const desc = RAPIER.ColliderDesc.cuboid(60, 0.1, 60).setFriction(0.85).setRestitution(0.05);
      this.world.createCollider(desc, groundBody);
    }

    const modelCache = new Map<string, THREE.Object3D>();
    for (const node of nodes) {
      if (node.kind !== 'mesh' || !node.visible) continue;
      if (node.primitive === 'grass' || node.primitive === 'water' || node.primitive === 'spawn') continue;
      /* Las zonas pintadas de colisión/ambas convierten la malla en colisionador aunque no tenga físicas activadas. */
      const hasCollisionPaint = node.paintedZones?.some((z) => (z.layer ?? 'both') !== 'physics' && z.layer !== 'none') === true;
      const explicitPhysics = node.physicsEnabled || hasCollisionPaint;
      const isKinematicAnim = opts.kinematicIds?.has(node.id) === true;
      if (!explicitPhysics && !opts.includeAllMeshesAsColliders) continue;
      const pose = opts.getPose(node.id) ?? { position: node.position, rotation: node.rotation, scale: node.scale };
      const rot = quatFromDeg(pose.rotation);
      let bodyDesc: RAPIER.RigidBodyDesc;
      let isDynamic = false;
      if (explicitPhysics && node.physicsType === 'Dinámica' && !isKinematicAnim) {
        bodyDesc = RAPIER.RigidBodyDesc.dynamic();
        isDynamic = true;
      } else if ((explicitPhysics && node.physicsType === 'Cinemática') || isKinematicAnim) {
        bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased();
      } else {
        bodyDesc = RAPIER.RigidBodyDesc.fixed();
      }
      bodyDesc.setTranslation(pose.position.x, pose.position.y, pose.position.z).setRotation(rot);
      const body = this.world.createRigidBody(bodyDesc);

      let modelObj: THREE.Object3D | null = null;
      if (node.primitive === 'model' && node.modelResourceId && opts.resources) {
        modelObj = modelCache.get(node.modelResourceId) ?? null;
        if (!modelObj) {
          const res = opts.resources.find((r) => r.id === node.modelResourceId && r.category === 'Modelos');
          if (res) {
            const cached = opts.getCachedModel?.(res.id, res.data.byteLength);
            if (cached) {
              modelObj = cached;
              modelCache.set(res.id, cached);
            } else {
              try {
                const parsed = await parseModelBytes(res.data, res.ext);
                modelObj = parsed.object;
                modelCache.set(res.id, modelObj);
              } catch { /* fallback a caja */ }
            }
          }
        }
      }

      const colliderNode = !explicitPhysics && node.primitive === 'terrain'
        ? { ...node, collisionShape: 'Malla (trimesh)' }
        : node;
      const collider = this.colliderFor(colliderNode, pose.scale, modelObj);
      if (!collider) {
        this.world.removeRigidBody(body);
        continue;
      }
      const baseFriction = explicitPhysics ? node.friction : 0.7;
      const baseBounce = explicitPhysics ? node.restitution : 0.1;
      collider.setFriction(Math.max(0, Math.min(2, baseFriction))).setRestitution(Math.max(0, Math.min(1, baseBounce)));
      if (isDynamic) collider.setMass(Math.max(0.01, node.mass));
      const col = this.world.createCollider(collider, body);
      this.colliderToId.set(col.handle, node.id);

      /*
       * Colisionadores locales reales por zona pintada: cada clúster de pintura crea
       * un sub-colisionador esférico posicionado en la región pintada con SU PROPIO
       * rebote y fricción (no se promedia toda la malla).
       */
      if (node.paintedZones?.length) {
        const sx = Math.abs(pose.scale.x) || 1;
        const sy = Math.abs(pose.scale.y) || 1;
        const sz = Math.abs(pose.scale.z) || 1;
        const maxS = Math.max(sx, sy, sz);
        const activeZones = node.paintedZones.filter((z) => z.layer !== 'none');
        const clusters = activeZones.length ? clusterPaintedZones(activeZones, baseBounce, baseFriction, 16) : [];
        for (const c of clusters) {
          const rScaled = Math.max(0.06, c.radius * maxS);
          const subDesc = RAPIER.ColliderDesc.ball(rScaled)
            .setTranslation(c.x * sx, c.y * sy, c.z * sz)
            .setFriction(Math.max(0, Math.min(2, c.friction)))
            .setRestitution(Math.max(0, Math.min(1, c.bounce)))
            .setDensity(0)
            .setSensor(c.layer === 'physics' && !isDynamic);
          const subCol = this.world.createCollider(subDesc, body);
          this.colliderToId.set(subCol.handle, node.id);
        }
      }

      const initQ = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
      this.bodies.set(node.id, {
        body,
        dynamic: isDynamic,
        prevPos: { ...pose.position },
        currPos: { ...pose.position },
        prevQuat: initQ.clone(),
        currQuat: initQ,
      });
    }

    /* Cápsula del jugador POV (Play Mode) */
    if (opts.playerStart) {
      const startY = Math.max(0.9, opts.playerStart.y - this.playerEyeOffset);
      const pDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(opts.playerStart.x, startY, opts.playerStart.z);
      const pBody = this.world.createRigidBody(pDesc);
      const pCol = this.world.createCollider(RAPIER.ColliderDesc.capsule(0.45, 0.36).setFriction(0.0), pBody);
      const controller = this.world.createCharacterController(0.03);
      controller.setUp({ x: 0, y: 1, z: 0 });
      controller.enableAutostep(0.42, 0.25, true);
      controller.enableSnapToGround(0.35);
      controller.setApplyImpulsesToDynamicBodies(true);
      controller.setCharacterMass(65);
      this.playerBody = pBody;
      this.playerCollider = pCol;
      this.playerController = controller;
      this.playerVelY = 0;
      this.playerGrounded = false;
    }
  }

  private colliderFor(node: SceneNode, worldScale: Vec3, modelObj: THREE.Object3D | null): RAPIER.ColliderDesc | null {
    const sx = Math.abs(worldScale.x) || 1, sy = Math.abs(worldScale.y) || 1, sz = Math.abs(worldScale.z) || 1;
    const shape = node.collisionShape;
    const geo = buildGeometry(node);
    let size = new THREE.Vector3(1, 1, 1);
    if (geo) {
      geo.computeBoundingBox();
      geo.boundingBox?.getSize(size);
    } else if (modelObj) {
      const box = new THREE.Box3().setFromObject(modelObj);
      if (!box.isEmpty()) box.getSize(size);
    }
    const scaled = new THREE.Vector3(Math.max(0.01, size.x * sx), Math.max(0.01, size.y * sy), Math.max(0.01, size.z * sz));

    try {
      if (shape === 'Malla (trimesh)') {
        const isDynamic = node.physicsType === 'Dinámica';
        if (geo) {
          const pos = geo.attributes.position as THREE.BufferAttribute;
          const verts = new Float32Array(pos.count * 3);
          for (let i = 0; i < pos.count; i++) {
            verts[i * 3] = pos.getX(i) * sx;
            verts[i * 3 + 1] = pos.getY(i) * sy;
            verts[i * 3 + 2] = pos.getZ(i) * sz;
          }
          // Cuerpos dinámicos usan convexHull en vez de trimesh (hasta 10-30x más rápido y estable en WASM)
          if (isDynamic) {
            const hull = RAPIER.ColliderDesc.convexHull(verts);
            if (hull) return hull;
            return RAPIER.ColliderDesc.cuboid(scaled.x / 2, scaled.y / 2, scaled.z / 2);
          }
          let indices: Uint32Array;
          if (geo.index) {
            indices = new Uint32Array(geo.index.array as ArrayLike<number>);
          } else {
            indices = new Uint32Array(pos.count);
            for (let i = 0; i < pos.count; i++) indices[i] = i;
          }
          const desc = RAPIER.ColliderDesc.trimesh(verts, indices);
          return desc ?? RAPIER.ColliderDesc.cuboid(scaled.x / 2, scaled.y / 2, scaled.z / 2);
        }
        if (modelObj) {
          const extracted = extractTrimeshBuffers(modelObj, { x: sx, y: sy, z: sz });
          if (extracted) {
            const desc = isDynamic
              ? RAPIER.ColliderDesc.convexHull(extracted.verts)
              : RAPIER.ColliderDesc.trimesh(extracted.verts, extracted.indices);
            if (desc) return desc;
          }
        }
      }
      if (shape === 'Esfera') {
        return RAPIER.ColliderDesc.ball(Math.max(0.02, Math.max(scaled.x, scaled.y, scaled.z) / 2));
      }
      if (shape === 'Cápsula') {
        const radius = Math.max(0.02, Math.max(scaled.x, scaled.z) / 2);
        const halfHeight = Math.max(0.01, scaled.y / 2 - radius);
        return RAPIER.ColliderDesc.capsule(halfHeight, radius);
      }
      return RAPIER.ColliderDesc.cuboid(Math.max(0.01, scaled.x / 2), Math.max(0.01, scaled.y / 2), Math.max(0.01, scaled.z / 2));
    } finally {
      geo?.dispose();
    }
  }

  private emitPoses(alpha = 1) {
    const poses: PhysicsPose[] = [];
    const e = this.tmpEuler;
    const q = this.tmpQuat;
    const a = Math.max(0, Math.min(1, alpha));
    for (const [id, entry] of this.bodies) {
      if (!entry.dynamic) continue;
      // Omite cuerpos dormidos sin movimiento para no tocar Three.js ni recalcular sombras
      if (
        entry.body.isSleeping()
        && Math.abs(entry.currPos.x - entry.prevPos.x) < 1e-4
        && Math.abs(entry.currPos.y - entry.prevPos.y) < 1e-4
        && Math.abs(entry.currPos.z - entry.prevPos.z) < 1e-4
      ) continue;
      q.copy(entry.prevQuat).slerp(entry.currQuat, a);
      e.setFromQuaternion(q, 'XYZ');
      poses.push({
        id,
        position: {
          x: entry.prevPos.x + (entry.currPos.x - entry.prevPos.x) * a,
          y: entry.prevPos.y + (entry.currPos.y - entry.prevPos.y) * a,
          z: entry.prevPos.z + (entry.currPos.z - entry.prevPos.z) * a,
        },
        rotation: { x: e.x * RAD, y: e.y * RAD, z: e.z * RAD },
      });
    }
    if (poses.length) this.onTick(poses);
  }

  setPlayerCallback(cb: ((eyePos: Vec3) => void) | null) {
    this.onPlayerPos = cb;
  }

  setPlayerInput(input: { yaw: number; fwd: number; right: number; sprint: boolean; jump: boolean }) {
    this.playerInput = input;
  }

  setKinematicPose(id: string, position: Vec3, rotation: Vec3) {
    const entry = this.bodies.get(id);
    if (!entry || entry.dynamic) return;
    entry.body.setNextKinematicTranslation(position);
    entry.body.setNextKinematicRotation(quatFromDeg(rotation));
  }

  private stepPlayerInternal(dt: number) {
    if (!this.playerBody || !this.playerCollider || !this.playerController) return;
    const { yaw, fwd, right, sprint, jump } = this.playerInput;
    const speed = sprint ? 9.2 : 5.2;
    let dx = 0;
    let dz = 0;
    if (fwd !== 0 || right !== 0) {
      const inv = 1 / Math.hypot(fwd, right);
      const nf = fwd * inv;
      const nr = right * inv;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      dx = (-sinY * nf + cosY * nr) * speed * dt;
      dz = (-cosY * nf - sinY * nr) * speed * dt;
    }

    if (jump && this.playerGrounded) {
      this.playerVelY = 6.6;
      this.playerGrounded = false;
    }
    this.playerVelY = Math.max(-30, this.playerVelY - 17.5 * dt);
    const dy = this.playerVelY * dt;

    this.playerController.computeColliderMovement(this.playerCollider, { x: dx, y: dy, z: dz });
    const corrected = this.playerController.computedMovement();
    this.playerGrounded = this.playerController.computedGrounded();
    if (this.playerGrounded && this.playerVelY < 0) this.playerVelY = 0;

    const cur = this.playerBody.translation();
    this.playerBody.setNextKinematicTranslation({
      x: cur.x + corrected.x,
      y: cur.y + corrected.y,
      z: cur.z + corrected.z,
    });

    /* Empuje extra suave sobre objetos dinámicos al chocar con el jugador */
    const nCol = this.playerController.numComputedCollisions();
    for (let i = 0; i < nCol; i++) {
      const hit = this.playerController.computedCollision(i);
      if (!hit || !hit.collider) continue;
      const nodeId = this.colliderToId.get(hit.collider.handle);
      if (!nodeId) continue;
      const entry = this.bodies.get(nodeId);
      if (entry?.dynamic && (Math.abs(dx) > 1e-4 || Math.abs(dz) > 1e-4)) {
        entry.body.wakeUp();
        entry.body.applyImpulse({ x: dx * 18, y: 0.15, z: dz * 18 }, true);
      }
    }
  }

  /** Raycast de cámara (para evitar que la cámara en 3.ª persona atraviese paredes o terreno). */
  castCameraRay(origin: Vec3, dir: Vec3, maxDist: number): number {
    const ray = new RAPIER.Ray(origin, dir);
    const exclude = this.playerCollider ?? undefined;
    const hit = this.world.castRay(ray, maxDist, true, undefined, undefined, exclude);
    return hit ? Math.max(0.5, hit.timeOfImpact - 0.25) : maxDist;
  }

  /** Aplica un golpe físico (ataque) atenuado por distancia en el punto impactado. */
  applyAttackImpulse(id: string, worldPoint: Vec3, dir: Vec3, strength: number): boolean {
    const entry = this.bodies.get(id);
    if (!entry || !entry.dynamic) return false;
    entry.body.wakeUp();
    const imp = {
      x: dir.x * strength,
      y: Math.max(0.6, dir.y * strength + strength * 0.28),
      z: dir.z * strength,
    };
    entry.body.applyImpulseAtPoint(imp, worldPoint, true);
    return true;
  }

  /** Devuelve si el cuerpo está registrado y es dinámico (para el botón Agarrar/Llevar). */
  isDynamic(id: string): boolean {
    return this.bodies.get(id)?.dynamic === true;
  }

  hasBody(id: string): boolean {
    return this.bodies.has(id);
  }

  grabBody(id: string, targetPos: Vec3): boolean {
    const entry = this.bodies.get(id);
    if (!entry) return false;
    entry.body.wakeUp();
    this.grabbed = {
      id,
      entry,
      target: { ...targetPos },
      lastPos: { ...targetPos },
      lastTime: performance.now(),
      vel: { x: 0, y: 0, z: 0 },
    };
    return true;
  }

  moveGrabbedBody(targetPos: Vec3) {
    if (!this.grabbed) return;
    const now = performance.now();
    const dt = Math.max(0.008, (now - this.grabbed.lastTime) / 1000);
    const vx = (targetPos.x - this.grabbed.lastPos.x) / dt;
    const vy = (targetPos.y - this.grabbed.lastPos.y) / dt;
    const vz = (targetPos.z - this.grabbed.lastPos.z) / dt;
    this.grabbed.vel = {
      x: Math.max(-22, Math.min(22, this.grabbed.vel.x * 0.4 + vx * 0.6)),
      y: Math.max(-22, Math.min(22, this.grabbed.vel.y * 0.4 + vy * 0.6)),
      z: Math.max(-22, Math.min(22, this.grabbed.vel.z * 0.4 + vz * 0.6)),
    };
    this.grabbed.target = { ...targetPos };
    this.grabbed.lastPos = { ...targetPos };
    this.grabbed.lastTime = now;
    if (!this.grabbed.entry.dynamic) {
      this.grabbed.entry.body.setTranslation(targetPos, true);
    }
  }

  releaseGrabbedBody() {
    if (!this.grabbed) return;
    const g = this.grabbed;
    this.grabbed = null;
    if (g.entry.dynamic) {
      g.entry.body.wakeUp();
      g.entry.body.setLinvel(g.vel, true);
    }
  }

  stop() {
    this.grabbed = null;
    this.onPlayerPos = null;
    this.playerBody = null;
    this.playerCollider = null;
    this.playerController = null;
    this.colliderToId.clear();
    this.running = false;
    cancelAnimationFrame(this.raf);
    try { this.world.free(); } catch { /* world ya liberado */ }
    this.bodies.clear();
  }

  get bodyCount() { return this.bodies.size; }
}
