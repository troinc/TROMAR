import type { Keyframe, SceneNode, TransformState } from '../types';
import { uid } from './assets';

export const TIMELINE_DURATION = 10;
const EPS = 0.0005;

export function trackForNode(keyframes: Keyframe[], nodeId: string): Keyframe[] {
  return keyframes.filter((k) => k.nodeId === nodeId).sort((a, b) => a.time - b.time);
}

export function keyframeNodeIds(keyframes: Keyframe[]): string[] {
  return [...new Set(keyframes.map((k) => k.nodeId))];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function lerpTransform(a: TransformState, b: TransformState, t: number): TransformState {
  return {
    position: { x: lerp(a.position.x, b.position.x, t), y: lerp(a.position.y, b.position.y, t), z: lerp(a.position.z, b.position.z, t) },
    rotation: { x: lerp(a.rotation.x, b.rotation.x, t), y: lerp(a.rotation.y, b.rotation.y, t), z: lerp(a.rotation.z, b.rotation.z, t) },
    scale: { x: lerp(a.scale.x, b.scale.x, t), y: lerp(a.scale.y, b.scale.y, t), z: lerp(a.scale.z, b.scale.z, t) },
  };
}

export function sampleTrack(track: Keyframe[], time: number): TransformState | null {
  if (!track.length) return null;
  if (time <= track[0].time) return track[0].transform;
  const last = track[track.length - 1];
  if (time >= last.time) return last.transform;
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i], b = track[i + 1];
    if (time >= a.time && time <= b.time) {
      const span = b.time - a.time;
      const t = span > EPS ? (time - a.time) / span : 0;
      return lerpTransform(a.transform, b.transform, t);
    }
  }
  return last.transform;
}

const closeVec = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.z - b.z) < 1e-4;

/**
 * Evalúa la animación en `time` y devuelve una lista nueva de nodos con las
 * transformaciones interpoladas de los nodos que tengan pistas.
 */
export function evaluateNodesAt(nodes: SceneNode[], keyframes: Keyframe[], time: number): SceneNode[] {
  if (!keyframes.length) return nodes;
  const tracks = new Map<string, Keyframe[]>();
  for (const k of keyframes) {
    const arr = tracks.get(k.nodeId);
    if (arr) arr.push(k); else tracks.set(k.nodeId, [k]);
  }
  let changed = false;
  const next = nodes.map((node) => {
    const track = tracks.get(node.id);
    if (!track) return node;
    const sample = sampleTrack(track, time);
    if (!sample) return node;
    if (closeVec(sample.position, node.position) && closeVec(sample.rotation, node.rotation) && closeVec(sample.scale, node.scale)) return node;
    changed = true;
    return {
      ...node,
      position: { ...sample.position },
      rotation: { ...sample.rotation },
      scale: { ...sample.scale },
    };
  });
  return changed ? next : nodes;
}

/** Inserta o reemplaza el keyframe del nodo en el tiempo indicado. */
export function upsertKeyframe(keyframes: Keyframe[], node: SceneNode, time: number): Keyframe[] {
  const t = Math.max(0, Math.min(TIMELINE_DURATION, Math.round(time * 100) / 100));
  const transform: TransformState = {
    position: { ...node.position }, rotation: { ...node.rotation }, scale: { ...node.scale },
  };
  const idx = keyframes.findIndex((k) => k.nodeId === node.id && Math.abs(k.time - t) < 0.011);
  if (idx >= 0) {
    const copy = keyframes.slice();
    copy[idx] = { ...copy[idx], time: t, transform };
    return copy;
  }
  return [...keyframes, { id: uid('kf'), nodeId: node.id, time: t, transform }];
}

export function findKeyframeAt(keyframes: Keyframe[], nodeId: string, time: number, tolerance = 0.03): Keyframe | null {
  let best: Keyframe | null = null;
  let bestDist = tolerance + 1e-9;
  for (const k of keyframes) {
    if (k.nodeId !== nodeId) continue;
    const d = Math.abs(k.time - time);
    if (d <= bestDist) { best = k; bestDist = d; }
  }
  return best;
}

export function removeKeyframe(keyframes: Keyframe[], nodeId: string, time: number): Keyframe[] {
  return keyframes.filter((k) => !(k.nodeId === nodeId && Math.abs(k.time - time) < 0.011));
}

export function removeTrack(keyframes: Keyframe[], nodeId: string): Keyframe[] {
  return keyframes.filter((k) => k.nodeId !== nodeId);
}

export type ChannelKey = 'px' | 'py' | 'pz' | 'rx' | 'ry' | 'rz' | 'sx' | 'sy' | 'sz';

export const CHANNEL_DEFS: { key: ChannelKey; label: string; color: string }[] = [
  { key: 'px', label: 'Posición X', color: '#FB7185' },
  { key: 'py', label: 'Posición Y', color: '#34D399' },
  { key: 'pz', label: 'Posición Z', color: '#38BDF8' },
  { key: 'rx', label: 'Rotación X', color: '#FB7185' },
  { key: 'ry', label: 'Rotación Y', color: '#34D399' },
  { key: 'rz', label: 'Rotación Z', color: '#38BDF8' },
  { key: 'sx', label: 'Escala X', color: '#FB7185' },
  { key: 'sy', label: 'Escala Y', color: '#34D399' },
  { key: 'sz', label: 'Escala Z', color: '#38BDF8' },
];

export function channelValue(tr: TransformState, key: ChannelKey): number {
  switch (key) {
    case 'px': return tr.position.x;
    case 'py': return tr.position.y;
    case 'pz': return tr.position.z;
    case 'rx': return tr.rotation.x;
    case 'ry': return tr.rotation.y;
    case 'rz': return tr.rotation.z;
    case 'sx': return tr.scale.x;
    case 'sy': return tr.scale.y;
    case 'sz': return tr.scale.z;
  }
}
