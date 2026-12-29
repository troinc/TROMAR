/**
 * PUENTE UI <-> CORE NATIVO (RUST / TROMAR-BRIDGE)
 * ------------------------------------------------
 * En navegador/Vercel la app corre en WebGL2 + Rapier3D WASM (`bridgeReady = false`).
 * En escritorio nativo, `core-engine-rust/crates/tromar-bridge` ya expone la C-ABI real:
 *   - tromar_create() / tromar_shutdown(engine)
 *   - tromar_load_tromar_json(engine, json_utf8)
 *   - tromar_entity_count(engine) / tromar_body_count(engine)
 *   - tromar_step_physics(engine, dt)
 *   - tromar_apply_impulse(engine, node_id, ix, iy, iz)
 *   - tromar_get_transform(engine, node_id, out6)
 *   - tromar_init_gpu_headless(engine, width, height)
 *   - tromar_render_rgba(engine, out_rgba, out_len)
 * Y el ejecutable nativo `core-engine-rust/crates/tromar-native` ya abre ventana wgpu + Rapier3D.
 */
import type { Projection, SceneNode, Vec3 } from '../types';

/** false en navegador/Vercel (usa WebGL2 + Rapier WASM). true cuando Tauri IPC esté enlazado. */
export const bridgeReady = false;

export async function bridgeLoadScene(): Promise<SceneNode[]> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: Conectar lógica real de carga de escena (.tromar / glTF)
  return [];
}

export async function bridgeSaveScene(_nodes: SceneNode[]): Promise<void> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: serializar a disco desde Rust (sin bloquear la UI)
  void _nodes;
}

export async function bridgeSetTransform(_nodeId: string, _patch: Partial<SceneNode>): Promise<void> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: enviar Transform al ECS (bevy_ecs) del core
  void _nodeId; void _patch;
}

export async function bridgeSetVec3(_nodeId: string, _field: 'position' | 'rotation' | 'scale', _value: Vec3): Promise<void> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: actualizar un vector del Transform en el ECS
  void _nodeId; void _field; void _value;
}

export async function bridgeAddEntity(_node: SceneNode): Promise<void> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: crear entidad + componentes en el ECS
  void _node;
}

export async function bridgeSetPhysics(_nodeId: string, _enabled: boolean, _type: string): Promise<void> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: crear/actualizar cuerpo rígido en rapier3d o Jolt
  void _nodeId; void _enabled; void _type;
}

export async function bridgeSetViewport(_mode: string, _projection: Projection): Promise<void> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: configurar cámara/pipeline en tromar-render (wgpu)
  void _mode; void _projection;
}

export async function bridgePlayAnimation(_nodeId: string, _clip: string, _playing: boolean): Promise<void> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: reproducir/pausar clip en el motor de animación nativo
  void _nodeId; void _clip; void _playing;
}

export async function bridgeExportProject(_formats: string[], _dest: string): Promise<void> {
  // TODO [FASE 2 - RUST/C++ BRIDGE]: empaquetar GLB/FBX/OBJ/MCADDON/Binario desde Rust
  void _formats; void _dest;
}
