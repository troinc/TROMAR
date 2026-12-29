import type { SceneNode, Vec3 } from '../types';

export interface ScriptTemplate {
  id: string;
  label: string;
  code: string;
}

export const SCRIPT_TEMPLATES: ScriptTemplate[] = [
  {
    id: 'player',
    label: 'Control jugador (WASD + Espacio)',
    code: `// Movimiento jugable con WASD / Flechas y Espacio para saltar
const speed = 5.0;
const turnSpeed = 120.0;
const mx = input.axis('horizontal');
const mz = input.axis('vertical');
node.position.x += mx * speed * dt;
node.position.z += mz * speed * dt;
if (input.isKey('KeyQ')) node.rotation.y += turnSpeed * dt;
if (input.isKey('KeyE')) node.rotation.y -= turnSpeed * dt;
if (input.isKey('Space')) {
  node.position.y = Math.min(3.5, node.position.y + 4.5 * dt);
} else if (node.position.y > 0.5) {
  node.position.y = Math.max(0.5, node.position.y - 6.0 * dt);
}`,
  },
  {
    id: 'spin',
    label: 'Rotar continuo',
    code: `// Rota el objeto continuamente en el eje Y
node.rotation.y += 90 * dt;`,
  },
  {
    id: 'float',
    label: 'Flotar suave',
    code: `// Movimiento vertical suave basado en el tiempo
if (node.userData.baseY === undefined) node.userData.baseY = node.position.y;
node.position.y = node.userData.baseY + Math.sin(time * 2.4) * 0.45;
node.rotation.y += 28 * dt;`,
  },
  {
    id: 'patrol',
    label: 'Patrulla (ida y vuelta)',
    code: `// Se mueve de lado a lado en el eje X
if (node.userData.baseX === undefined) node.userData.baseX = node.position.x;
node.position.x = node.userData.baseX + Math.sin(time * 1.5) * 2.5;`,
  },
];

export interface ScriptInput {
  isKey: (code: string) => boolean;
  axis: (name: 'horizontal' | 'vertical') => number;
}

export interface LiveTransform {
  id: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

interface MutableNode {
  id: string;
  name: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  userData: Record<string, unknown>;
}

type CompiledFn = (
  node: MutableNode,
  dt: number,
  time: number,
  input: ScriptInput,
  scene: { find: (name: string) => MutableNode | null },
  log: (msg: string) => void,
) => void;

interface Entry {
  node: MutableNode;
  fn: CompiledFn;
  failed: boolean;
}

export interface ScriptError {
  nodeId: string;
  nodeName: string;
  message: string;
}

/**
 * Ejecutor ligero de scripts JS por objeto para el Play Mode de TROMAR.
 * Mantiene el estado mutable en memoria sin tocar React en cada fotograma.
 */
export class ScriptRunner {
  private entries: Entry[] = [];
  private byName = new Map<string, MutableNode>();
  private byId = new Map<string, MutableNode>();
  private pressed = new Set<string>();
  private onError: (err: ScriptError) => void;
  private onLog: (msg: string) => void;
  private input: ScriptInput;
  private sceneApi: { find: (name: string) => MutableNode | null };

  constructor(nodes: SceneNode[], opts: { onLog: (msg: string) => void; onError: (err: ScriptError) => void }) {
    this.onLog = opts.onLog;
    this.onError = opts.onError;

    for (const n of nodes) {
      const m: MutableNode = {
        id: n.id,
        name: n.name,
        position: { ...n.position },
        rotation: { ...n.rotation },
        scale: { ...n.scale },
        userData: {},
      };
      this.byId.set(n.id, m);
      this.byName.set(n.name, m);
    }

    this.input = {
      isKey: (code) => this.pressed.has(code),
      axis: (name) => {
        if (name === 'horizontal') {
          const r = this.pressed.has('KeyD') || this.pressed.has('ArrowRight') ? 1 : 0;
          const l = this.pressed.has('KeyA') || this.pressed.has('ArrowLeft') ? 1 : 0;
          return r - l;
        }
        const b = this.pressed.has('KeyS') || this.pressed.has('ArrowDown') ? 1 : 0;
        const f = this.pressed.has('KeyW') || this.pressed.has('ArrowUp') ? 1 : 0;
        return b - f;
      },
    };
    this.sceneApi = { find: (name) => this.byName.get(name) ?? null };

    for (const n of nodes) {
      if (!n.scriptEnabled || !n.scriptCode?.trim()) continue;
      const m = this.byId.get(n.id)!;
      try {
        // Aislamiento seguro en modo estricto sin acceso directo a window/document/fetch/localStorage
        // eslint-disable-next-line no-new-func
        const fn = new Function(
          'node', 'dt', 'time', 'input', 'scene', 'log',
          'window', 'document', 'globalThis', 'fetch', 'XMLHttpRequest', 'localStorage', 'sessionStorage', 'indexedDB', 'eval', 'Function',
          `"use strict";\n${n.scriptCode}`,
        ) as CompiledFn;
        this.entries.push({ node: m, fn, failed: false });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.onError({ nodeId: n.id, nodeName: n.name, message: `Error de sintaxis: ${message}` });
      }
    }
  }

  get scriptCount() { return this.entries.length; }

  setKey(code: string, down: boolean) {
    if (down) this.pressed.add(code);
    else this.pressed.delete(code);
  }

  clearKeys() { this.pressed.clear(); }

  /** Avanza todos los scripts activos un paso `dt` y devuelve las transformaciones modificadas. */
  step(dt: number, elapsed: number): LiveTransform[] {
    if (!this.entries.length) return [];
    const out: LiveTransform[] = [];
    for (const entry of this.entries) {
      if (entry.failed) continue;
      try {
        (entry.fn as unknown as (...args: unknown[]) => void)(
          entry.node, dt, elapsed, this.input, this.sceneApi, this.onLog,
          undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        );
        const { id, position, rotation, scale } = entry.node;
        out.push({
          id,
          position: { x: position.x, y: position.y, z: position.z },
          rotation: { x: rotation.x, y: rotation.y, z: rotation.z },
          scale: {
            x: Math.max(0.001, scale.x),
            y: Math.max(0.001, scale.y),
            z: Math.max(0.001, scale.z),
          },
        });
      } catch (err) {
        entry.failed = true;
        const message = err instanceof Error ? err.message : String(err);
        this.onError({ nodeId: entry.node.id, nodeName: entry.node.name, message });
      }
    }
    return out;
  }

  getAllTransforms(): LiveTransform[] {
    return this.entries.map(({ node }) => ({
      id: node.id,
      position: { ...node.position },
      rotation: { ...node.rotation },
      scale: { ...node.scale },
    }));
  }
}
