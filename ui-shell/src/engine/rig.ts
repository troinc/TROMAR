import * as THREE from 'three';
import type { AutoRigSpec } from '../types';

/* ============================================================================
 * Auto-rig real con THREE.Skeleton + SkinnedMesh + pesos automáticos por
 * distancia a los huesos (12 huesos humanoides) y poses procedurales en vivo.
 * Permite que cualquier modelo importado (GLB/OBJ) o primitiva se deforme de
 * verdad con huesos visibles (SkeletonHelper) y animaciones adaptables.
 * ========================================================================== */

export interface AutoRigRuntime {
  skeleton: THREE.Skeleton;
  bones: Record<string, THREE.Bone>;
  restRot: Record<string, THREE.Euler>;
  helper: THREE.SkeletonHelper;
  rootBone: THREE.Bone;
  skinnedMeshes: THREE.SkinnedMesh[];
}

export function buildAutoRigSpecFromObject(root: THREE.Object3D): AutoRigSpec {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3(1, 2, 1);
  const center = new THREE.Vector3(0, 1, 0);
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
  }
  return {
    enabled: true,
    height: Math.max(0.4, Math.round(size.y * 1000) / 1000),
    width: Math.max(0.25, Math.round(size.x * 1000) / 1000),
    centerX: Math.round(center.x * 1000) / 1000,
    centerZ: Math.round(center.z * 1000) / 1000,
    minY: box.isEmpty() ? 0 : Math.round(box.min.y * 1000) / 1000,
    showHelper: true,
    pose: 'idle',
  };
}

/**
 * Construye una jerarquía de 12 huesos Three.js, convierte las mallas hijas de
 * `container` en `THREE.SkinnedMesh` con pesos automáticos (4 influencias por
 * vértice) y añade un `SkeletonHelper` visible.
 */
export function attachAutoRig(container: THREE.Object3D, spec: AutoRigSpec): AutoRigRuntime | null {
  const H = Math.max(0.4, spec.height);
  const W = Math.max(0.25, spec.width);
  const cx = spec.centerX;
  const cz = spec.centerZ;
  const by = spec.minY;

  const bones: Record<string, THREE.Bone> = {};
  const mk = (name: string, parent: THREE.Object3D | null, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    bones[name] = b;
    return b;
  };

  const rootBone = mk('root', null, cx, by + H * 0.5, cz);
  const hip = mk('hip', rootBone, 0, -H * 0.02, 0);
  const torso = mk('torso', hip, 0, H * 0.16, 0);
  mk('head', torso, 0, H * 0.24, 0);
  const shL = mk('shoulderL', torso, -W * 0.24, H * 0.14, 0);
  mk('handL', shL, -W * 0.18, -H * 0.18, 0);
  const shR = mk('shoulderR', torso, W * 0.24, H * 0.14, 0);
  mk('handR', shR, W * 0.18, -H * 0.18, 0);
  const legL = mk('legL', hip, -W * 0.11, -H * 0.06, 0);
  mk('footL', legL, 0, -H * 0.4, 0);
  const legR = mk('legR', hip, W * 0.11, -H * 0.06, 0);
  mk('footR', legR, 0, -H * 0.4, 0);

  const boneList = Object.values(bones);
  container.add(rootBone);
  container.updateMatrixWorld(true);

  const restRot: Record<string, THREE.Euler> = {};
  for (const [k, b] of Object.entries(bones)) restRot[k] = b.rotation.clone();

  // Posiciones de referencia en espacio local del contenedor
  const invContainer = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const boneLocalPos = boneList.map((b) => {
    const wp = new THREE.Vector3();
    b.getWorldPosition(wp);
    return wp.applyMatrix4(invContainer);
  });

  const skeleton = new THREE.Skeleton(boneList);

  const toConvert: THREE.Mesh[] = [];
  container.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !m.userData?.isPaintOverlay && !m.userData?.isLightMarker) {
      toConvert.push(m);
    }
  });
  if (!toConvert.length) {
    container.remove(rootBone);
    return null;
  }

  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  const tmpV = new THREE.Vector3();
  const meshToContainer = new THREE.Matrix4();

  for (const mesh of toConvert) {
    const geo = mesh.geometry.clone();
    const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos || pos.count === 0) { geo.dispose(); continue; }

    meshToContainer.multiplyMatrices(invContainer, mesh.matrixWorld);
    const vCount = pos.count;
    const skinIndices = new Uint16Array(vCount * 4);
    const skinWeights = new Float32Array(vCount * 4);

    // Asignación automática de 4 pesos por inverso de distancia⁴ (suave y natural)
    for (let i = 0; i < vCount; i++) {
      tmpV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(meshToContainer);
      // Guardar top 4 huesos más cercanos (saltar 'root' índice 0 para evitar rigidez total)
      const topIdx = [1, 1, 1, 1];
      const topDist = [Infinity, Infinity, Infinity, Infinity];
      for (let bi = 1; bi < boneLocalPos.length; bi++) {
        const bp = boneLocalPos[bi];
        const d2 = (tmpV.x - bp.x) ** 2 + (tmpV.y - bp.y) ** 2 + (tmpV.z - bp.z) ** 2;
        if (d2 < topDist[3]) {
          topDist[3] = d2; topIdx[3] = bi;
          for (let s = 3; s > 0; s--) {
            if (topDist[s] < topDist[s - 1]) {
              const td = topDist[s - 1]; topDist[s - 1] = topDist[s]; topDist[s] = td;
              const ti = topIdx[s - 1]; topIdx[s - 1] = topIdx[s]; topIdx[s] = ti;
            }
          }
        }
      }
      let sum = 0;
      const ws = [0, 0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const w = 1 / Math.max(0.0005, topDist[k] * topDist[k]);
        ws[k] = w;
        sum += w;
      }
      const invSum = sum > 0 ? 1 / sum : 1;
      for (let k = 0; k < 4; k++) {
        skinIndices[i * 4 + k] = topIdx[k];
        skinWeights[i * 4 + k] = ws[k] * invSum;
      }
    }

    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const mat = mesh.material;
    const sm = new THREE.SkinnedMesh(geo, mat);
    sm.name = mesh.name;
    sm.position.copy(mesh.position);
    sm.quaternion.copy(mesh.quaternion);
    sm.scale.copy(mesh.scale);
    sm.castShadow = mesh.castShadow;
    sm.receiveShadow = mesh.receiveShadow;
    sm.userData = { ...mesh.userData };
    sm.bind(skeleton, mesh.matrixWorld.clone());
    // Reemplazar en el árbol original manteniendo jerarquía
    const parent = mesh.parent;
    if (parent) {
      parent.add(sm);
      parent.remove(mesh);
    }
    skinnedMeshes.push(sm);
  }

  const helper = new THREE.SkeletonHelper(rootBone);
  helper.visible = spec.showHelper !== false;
  helper.renderOrder = 30;
  const hm = helper.material as THREE.LineBasicMaterial;
  hm.depthTest = false;
  hm.transparent = true;
  hm.opacity = 0.9;
  helper.userData.isRigHelper = true;
  container.add(helper);

  return { skeleton, bones, restRot, helper, rootBone, skinnedMeshes };
}

/** Aplica animaciones procedurales reales sobre el esqueleto (idle, walk, run, jump, wave). */
export function applyAutoRigPose(runtime: AutoRigRuntime, pose: AutoRigSpec['pose'], time: number) {
  const { bones, restRot } = runtime;
  for (const [k, b] of Object.entries(bones)) {
    const r = restRot[k];
    if (r) b.rotation.copy(r);
  }
  if (!pose || pose === 'none') return;

  const t = time;
  if (pose === 'idle') {
    if (bones.torso) bones.torso.rotation.x += Math.sin(t * 2.2) * 0.04;
    if (bones.head) bones.head.rotation.y += Math.sin(t * 1.1) * 0.08;
    if (bones.shoulderL) bones.shoulderL.rotation.z += Math.sin(t * 2.2) * 0.05;
    if (bones.shoulderR) bones.shoulderR.rotation.z -= Math.sin(t * 2.2) * 0.05;
  } else if (pose === 'walk' || pose === 'run') {
    const freq = pose === 'run' ? 9.5 : 5.2;
    const amp = pose === 'run' ? 0.65 : 0.38;
    const s = Math.sin(t * freq);
    if (bones.legL) bones.legL.rotation.x += s * amp;
    if (bones.legR) bones.legR.rotation.x -= s * amp;
    if (bones.shoulderL) bones.shoulderL.rotation.x -= s * amp * 0.85;
    if (bones.shoulderR) bones.shoulderR.rotation.x += s * amp * 0.85;
    if (bones.torso) {
      bones.torso.rotation.y += s * 0.09;
      bones.torso.rotation.x += pose === 'run' ? 0.16 : 0.04;
    }
    if (bones.hip) bones.hip.position.y += Math.abs(Math.cos(t * freq)) * (pose === 'run' ? 0.06 : 0.025);
  } else if (pose === 'jump') {
    const s = Math.sin(t * 3.2);
    if (bones.shoulderL) bones.shoulderL.rotation.z += 0.9 + s * 0.25;
    if (bones.shoulderR) bones.shoulderR.rotation.z -= 0.9 + s * 0.25;
    if (bones.legL) bones.legL.rotation.x += -0.35 + s * 0.2;
    if (bones.legR) bones.legR.rotation.x += -0.2 - s * 0.2;
  } else if (pose === 'wave') {
    if (bones.shoulderR) {
      bones.shoulderR.rotation.z -= 1.85;
      bones.shoulderR.rotation.x += Math.sin(t * 6.5) * 0.25;
    }
    if (bones.handR) bones.handR.rotation.z += Math.sin(t * 7.5) * 0.45;
    if (bones.head) bones.head.rotation.z += Math.sin(t * 2.5) * 0.08;
  }
}
