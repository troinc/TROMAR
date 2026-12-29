import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type DragEvent, type ReactNode } from 'react';
import {
  Atom, Camera, ChevronDown, Focus, Globe2, Maximize2, MousePointer2, Move, Rotate3d, RotateCcw, Scaling, SlidersHorizontal, Spline, Sun, Upload,
} from 'lucide-react';
import { SceneEngine, type HardwareInfo, type PaintHit, type PhysicsDragHandler, type SculptOptions, type SubmeshInfo, type ToolboxHitCallback } from '../engine/SceneEngine';
import type * as THREE from 'three';
import type { DeviceProfile } from '../engine/device';
import type { TestSceneId } from '../engine/presets';
import { useRenderStats } from '../engine/statsStore';

function ViewportStatsHud() {
  const stats = useRenderStats();
  return (
    <div className="pointer-events-none absolute bottom-3 right-3 z-20 rounded-xl border border-white/[0.08] bg-ink-925/85 px-3 py-2 font-mono text-[10px] leading-relaxed text-slate-400 shadow-pop backdrop-blur">
      <div className="mb-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Render WebGL</div>
      {stats ? (
        <>
          <div><span className="text-slate-200">{stats.fps}</span> FPS · <span className="text-slate-200">{stats.ms.toFixed(1)}</span> ms{stats.tier ? <> · <span className="text-emerald-300">{stats.tier}</span></> : null}</div>
          <div><span className="text-slate-200">{stats.calls}</span> draw calls · <span className="text-slate-200">{stats.triangles.toLocaleString('es')}</span> triángulos</div>
          {stats.autoScale !== undefined && (
            <div>Escala auto <span className="text-slate-200">{Math.round((stats.autoScale ?? 1) * 100)}%</span> · DPR <span className="text-slate-200">{stats.pixelRatio?.toFixed(2) ?? '1.00'}</span></div>
          )}
        </>
      ) : <div>Midiendo…</div>}
    </div>
  );
}
import type {
  EditSubMode, GizmoTool, GrabInteractionMode, GrassPaintMode, PaintLayer, ProjectDoc, Projection, RenderStats, TransformSpace, TransformState, Vec3, ViewMode, Workspace,
} from '../types';
import { cx, Toggle } from './ui';

export interface ViewportHandle {
  focus: () => void;
  resetCamera: () => void;
  capture: () => string | null;
  getWorldPose: (id: string) => TransformState | null;
  applyWorldPoses: (poses: { id: string; position: Vec3; rotation: Vec3 }[]) => void;
  applyLocalTransforms: (items: { id: string; position: Vec3; rotation: Vec3; scale: Vec3 }[]) => void;
  clearSimOverrides: () => void;
  setActiveCameraNode: (nodeId: string | null) => void;
  setPovMode: (enabled: boolean, startPos?: Vec3) => void;
  setPovKey: (code: string, down: boolean) => void;
  setPovStick: (fwd: number, right: number) => void;
  setPovExternalPhysics: (enabled: boolean) => void;
  setPovPosition: (pos: Vec3) => void;
  setPovThirdPerson: (enabled: boolean) => void;
  setPlayAvatar: (enabled: boolean, pos?: Vec3) => void;
  setPlayCharacter: (nodeId: string | null) => void;
  getPovInput: () => { yaw: number; fwd: number; right: number; sprint: boolean; jump: boolean } | null;
  setPhysicsDrag: (handler: PhysicsDragHandler | null) => void;
  setPaintMode: (enabled: boolean, onPaint: ((nodeId: string, hit: PaintHit) => void) | null) => void;
  setPaintOptions: (opts: { layer: PaintLayer; radius: number; erase: boolean; bounce: number; friction: number }) => void;
  undoPaintStroke: () => { nodeId: string; vertexPaint?: import('../types').VertexPaintData } | null;
  setSculptMode: (opts: SculptOptions | null, onCommit: ((nodeId: string, geo: THREE.BufferGeometry) => void) | null) => void;
  setToolboxPlaceMode: (cb: ToolboxHitCallback | null) => void;
  setGrassPaintMode: (mode: GrassPaintMode, cb: ((mode: GrassPaintMode, worldPos: Vec3) => void) | null) => void;
  setEditSubMode: (mode: EditSubMode) => void;
  setPovCameraRaycaster: (fn: ((origin: Vec3, dir: Vec3, maxDist: number) => number) | null) => void;
  setPovMouseCallbacks: (cbs: {
    onAttack?: () => void;
    onGrabStart?: () => void;
    onGrabEnd?: () => void;
    onPartGrabStart?: (id: string, worldPos: Vec3) => boolean;
    onPartGrabMove?: (id: string, worldPos: Vec3) => void;
    onPartGrabEnd?: (id: string) => void;
    leftAttack?: boolean;
    rightGrabHold?: boolean;
    doubleClickThrow?: boolean;
  } | null) => void;
  getCachedModel: (resId: string, byteLength: number) => THREE.Object3D | null;
  getModelClips: (nodeId: string) => string[];
  listSubmeshes: (nodeId: string) => SubmeshInfo[];
  extractNodeGeometry: (nodeId: string) => THREE.BufferGeometry | null;
  raycastCrosshair: (maxDist?: number) => { nodeId: string; worldPoint: Vec3; normal: Vec3; dir: Vec3; distance: number } | null;
  getCrosshairCarryPoint: (distance?: number) => Vec3 | null;
  attackAtCrosshair: (maxDist?: number) => { nodeId: string; worldPoint: Vec3; dir: Vec3; distance: number; strength: number; surfaceType: import('../types').SurfaceType } | null;
  pokeEnvironment: (worldPoint: Vec3, normal: Vec3) => void;
  spawnParticles: (preset: import('../types').ParticlePreset, worldPoint: Vec3, count?: number, color?: string) => void;
  markDirty: () => void;
  getCanvas: () => HTMLCanvasElement | null;
  getHardwareInfo: () => HardwareInfo | null;
  getDeviceProfile: () => DeviceProfile | null;
}

const TOOLS: { id: GizmoTool; icon: typeof MousePointer2; label: string; key: string }[] = [
  { id: 'select', icon: MousePointer2, label: 'Seleccionar', key: 'Q' },
  { id: 'move', icon: Move, label: 'Mover', key: 'W' },
  { id: 'rotate', icon: Rotate3d, label: 'Rotar', key: 'E' },
  { id: 'scale', icon: Scaling, label: 'Escalar', key: 'R' },
];

const PROJECTIONS: Projection[] = ['Perspectiva', 'Ortográfica'];
const VIEW_MODES: ViewMode[] = ['Sólido', 'Alámbrico', 'Renderizado'];
const AXIS_COLOR: Record<'x' | 'y' | 'z', string> = { x: '#F87171', y: '#4ADE80', z: '#60A5FA' };

function updateTriad(svg: SVGSVGElement | null, axes: { x: [number, number]; y: [number, number]; z: [number, number] }) {
  if (!svg) return;
  const cx = 23, cy = 21, r = 13;
  (['x', 'y', 'z'] as const).forEach((axis) => {
    const [dx, dy] = axes[axis];
    const x2 = cx + dx * r, y2 = cy + dy * r;
    const line = svg.querySelector(`[data-axis="${axis}"]`) as SVGLineElement | null;
    if (line) { line.setAttribute('x2', x2.toFixed(1)); line.setAttribute('y2', y2.toFixed(1)); }
    const label = svg.querySelector(`[data-axis-label="${axis}"]`) as SVGTextElement | null;
    if (label) {
      const len = Math.hypot(dx, dy);
      const ox = len > 0.05 ? (dx / len) * 6 : 0;
      const oy = len > 0.05 ? (dy / len) * 6 : 0;
      label.setAttribute('x', (cx + dx * r + ox).toFixed(1));
      label.setAttribute('y', (cy + dy * r + oy + 3).toFixed(1));
    }
  });
}

interface Props {
  doc: ProjectDoc;
  workspace: Workspace;
  selectedId: string;
  gizmo: GizmoTool;
  space: TransformSpace;
  viewMode: ViewMode;
  projection: Projection;
  gridOn: boolean;
  transformLocked?: boolean;
  showStats?: boolean;
  stats?: RenderStats | null;
  workspaceBar?: ReactNode;
  onSelect: (id: string) => void;
  onTransformStart: (id: string) => void;
  onTransformChange: (id: string, transform: TransformState) => void;
  onTransformEnd: (id: string) => void;
  onGizmoSelect: (tool: GizmoTool) => void;
  onToggleSpace: () => void;
  onStats: (stats: RenderStats) => void;
  onViewMode: (v: ViewMode) => void;
  onProjection: (p: Projection) => void;
  onToggleGrid: () => void;
  onFocus: () => void;
  onResetCamera: () => void;
  onCapture: () => void;
  onError: (message: string) => void;
  onDropFiles?: (files: File[]) => void;
  onLoadTestScene?: (id: TestSceneId) => void;
  playMode?: boolean;
  onExitPlayMode?: () => void;
  thirdPerson?: boolean;
  onToggleThirdPerson?: () => void;
  onPlayAttack?: () => void;
  onPlayGrab?: () => void;
  grabMode?: GrabInteractionMode;
  onToggleGrabMode?: () => void;
  carryingObject?: boolean;
  onDoubleClick?: (id: string) => void;
  /** Texto del aviso superior cuando el pincel 3D de físicas/colisión está activo. */
  paintHint?: string | null;
  recording?: boolean;
  recSeconds?: number;
}

const Viewport = forwardRef<ViewportHandle, Props>(function Viewport(props, ref) {
  const {
    doc, workspace, selectedId, gizmo, space, viewMode, projection, gridOn, transformLocked, showStats, workspaceBar,
  } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const triadRef = useRef<SVGSVGElement>(null);
  const engineRef = useRef<SceneEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vistaOpen, setVistaOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [touchSprint, setTouchSprint] = useState(false);
  const [isTouch, setIsTouch] = useState(() =>
    typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900),
  );
  const stickPtrIdRef = useRef<number | null>(null);
  const stickOriginRef = useRef<{ cx: number; cy: number; max: number } | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    const update = () => setIsTouch(window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    if (!props.playMode) {
      stickPtrIdRef.current = null;
      stickOriginRef.current = null;
      setTouchSprint(false);
      if (knobRef.current) knobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  }, [props.playMode]);

  const cbRef = useRef(props);
  cbRef.current = props;

  useEffect(() => {
    if (!vistaOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setVistaOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [vistaOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: SceneEngine;
    try {
      engine = new SceneEngine(canvas, {
        onSelect: (id) => cbRef.current.onSelect(id),
        onTransformStart: (id) => cbRef.current.onTransformStart(id),
        onTransformChange: (id, tr) => cbRef.current.onTransformChange(id, tr),
        onTransformEnd: (id) => cbRef.current.onTransformEnd(id),
        onStats: (s) => cbRef.current.onStats(s),
        onTriad: (axes) => updateTriad(triadRef.current, axes),
        onDoubleClick: (id) => cbRef.current.onDoubleClick?.(id),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo inicializar WebGL.';
      setError(message);
      cbRef.current.onError(message);
      return;
    }
    engineRef.current = engine;
    engine.setView(cbRef.current.viewMode, cbRef.current.projection, cbRef.current.gridOn);
    engine.syncDoc(cbRef.current.doc);
    engine.setSelected(cbRef.current.selectedId);
    engine.setTool(cbRef.current.transformLocked ? 'select' : cbRef.current.gizmo, cbRef.current.space);
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => { engineRef.current?.syncDoc(doc); }, [doc]);
  useEffect(() => { engineRef.current?.setSelected(selectedId); }, [selectedId]);
  useEffect(() => { engineRef.current?.setTool(transformLocked ? 'select' : gizmo, space); }, [gizmo, space, transformLocked]);
  useEffect(() => { engineRef.current?.setView(viewMode, projection, gridOn); }, [viewMode, projection, gridOn]);

  useImperativeHandle(ref, () => ({
    focus: () => engineRef.current?.focusSelection(true),
    resetCamera: () => engineRef.current?.resetCamera(),
    capture: () => engineRef.current?.capture() ?? null,
    getWorldPose: (id) => engineRef.current?.getWorldPose(id) ?? null,
    applyWorldPoses: (poses) => engineRef.current?.applyWorldPoses(poses),
    applyLocalTransforms: (items) => engineRef.current?.applyLocalTransforms(items),
    clearSimOverrides: () => engineRef.current?.clearSimOverrides(),
    setActiveCameraNode: (nodeId) => engineRef.current?.setActiveCameraNode(nodeId),
    setPovMode: (enabled, startPos) => engineRef.current?.setPovMode(enabled, startPos),
    setPovKey: (code, down) => engineRef.current?.setPovKey(code, down),
    setPovStick: (fwd, right) => engineRef.current?.setPovStick(fwd, right),
    setPovExternalPhysics: (enabled) => engineRef.current?.setPovExternalPhysics(enabled),
    setPovPosition: (pos) => engineRef.current?.setPovPosition(pos),
    setPovThirdPerson: (enabled) => engineRef.current?.setPovThirdPerson(enabled),
    setPlayAvatar: (enabled, pos) => engineRef.current?.setPlayAvatar(enabled, pos),
    setPlayCharacter: (nodeId) => engineRef.current?.setPlayCharacter(nodeId),
    getPovInput: () => engineRef.current?.getPovInput() ?? null,
    setPhysicsDrag: (handler) => engineRef.current?.setPhysicsDrag(handler),
    setPaintMode: (enabled, onPaint) => engineRef.current?.setPaintMode(enabled, onPaint),
    setPaintOptions: (opts) => engineRef.current?.setPaintOptions(opts),
    undoPaintStroke: () => engineRef.current?.undoPaintStroke() ?? null,
    setSculptMode: (opts, onCommit) => engineRef.current?.setSculptMode(opts, onCommit),
    setToolboxPlaceMode: (cb) => engineRef.current?.setToolboxPlaceMode(cb),
    setGrassPaintMode: (mode, cb) => engineRef.current?.setGrassPaintMode(mode, cb),
    setEditSubMode: (mode) => engineRef.current?.setEditSubMode(mode),
    setPovCameraRaycaster: (fn) => engineRef.current?.setPovCameraRaycaster(fn),
    setPovMouseCallbacks: (cbs) => engineRef.current?.setPovMouseCallbacks(cbs),
    getCachedModel: (resId, byteLength) => engineRef.current?.getCachedModel(resId, byteLength) ?? null,
    getModelClips: (nodeId) => engineRef.current?.getModelClips(nodeId) ?? [],
    listSubmeshes: (nodeId) => engineRef.current?.listSubmeshes(nodeId) ?? [],
    extractNodeGeometry: (nodeId) => engineRef.current?.extractNodeGeometry(nodeId) ?? null,
    raycastCrosshair: (maxDist) => engineRef.current?.raycastCrosshair(maxDist) ?? null,
    getCrosshairCarryPoint: (distance) => engineRef.current?.getCrosshairCarryPoint(distance) ?? null,
    attackAtCrosshair: (maxDist) => engineRef.current?.attackAtCrosshair(maxDist) ?? null,
    pokeEnvironment: (wp, n) => engineRef.current?.pokeEnvironment(wp, n),
    spawnParticles: (preset, wp, count, color) => engineRef.current?.spawnParticles(preset, wp, count, color),
    markDirty: () => engineRef.current?.markDirty(),
    getCanvas: () => engineRef.current?.getCanvas() ?? null,
    getHardwareInfo: () => engineRef.current?.getHardwareInfo() ?? null,
    getDeviceProfile: () => engineRef.current?.getDeviceProfile() ?? null,
  }), []);

  const closeVista = (fn: () => void) => { setVistaOpen(false); fn(); };

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const handleDragEnter = (e: DragEvent) => {
    if (!props.onDropFiles || !hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  };
  const handleDragOver = (e: DragEvent) => {
    if (!props.onDropFiles || !hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const handleDragLeave = (e: DragEvent) => {
    if (!props.onDropFiles || !hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };
  const handleDrop = (e: DragEvent) => {
    if (!props.onDropFiles) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) props.onDropFiles(files);
  };

  return (
    <section
      data-workspace={workspace}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex min-h-0 min-w-0 flex-1 select-none flex-col overflow-hidden rounded-xl border border-line bg-[radial-gradient(ellipse_at_50%_28%,#131a2a_0%,#0b0e16_55%,#07090f_100%)]"
    >
      <canvas ref={canvasRef} aria-label="Viewport 3D" className="absolute inset-0 block h-full w-full touch-none outline-none" />

      {props.playMode && props.doc.hud?.showCrosshair !== false && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center" aria-hidden="true">
          <div className="relative h-4 w-4 opacity-75">
            <span className="absolute left-1/2 top-0 h-1.5 w-[1.5px] -translate-x-1/2 rounded-full bg-white shadow" />
            <span className="absolute bottom-0 left-1/2 h-1.5 w-[1.5px] -translate-x-1/2 rounded-full bg-white shadow" />
            <span className="absolute left-0 top-1/2 h-[1.5px] w-1.5 -translate-y-1/2 rounded-full bg-white shadow" />
            <span className="absolute right-0 top-1/2 h-[1.5px] w-1.5 -translate-y-1/2 rounded-full bg-white shadow" />
          </div>
        </div>
      )}

      {((props.playMode && props.doc.hud?.showControlsHint === true) || props.recording) && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1.5">
          {props.playMode && props.doc.hud?.showControlsHint === true && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/50 bg-emerald-950/85 px-2.5 py-1 font-mono text-[9.5px] font-semibold text-emerald-200 shadow-pop backdrop-blur sm:text-[10px]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 pulse-dot" />
              <span className="hidden sm:inline">{props.doc.hud?.controlsHintText || 'WASD mover · Clic izq. golpear · Clic der. (mantener) agarrar · Doble clic lanzar · V cámara · Esc salir'}</span>
              <span className="sm:hidden">{props.thirdPerson ? '3.ª persona' : 'POV'} · Desliza para mirar</span>
            </span>
          )}
          {props.playMode && props.doc.hud?.showControlsHint === true && props.onToggleThirdPerson && (
            <button
              type="button"
              onClick={props.onToggleThirdPerson}
              title="Cambiar entre primera persona (POV) y tercera persona (V)"
              className="pointer-events-auto shrink-0 rounded-full border border-white/25 bg-ink-950/80 px-2.5 py-1 text-[10px] font-bold text-white shadow-pop backdrop-blur hover:bg-violet-600 active:scale-95"
            >
              {props.thirdPerson ? '1.ª pers.' : '3.ª pers.'}
            </button>
          )}
          {props.recording && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-400/50 bg-red-950/85 px-2.5 py-1 font-mono text-[10px] font-semibold text-red-200 shadow-pop backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-red-400 pulse-dot" />
              REC {Math.floor((props.recSeconds ?? 0) / 60)}:{String(Math.floor((props.recSeconds ?? 0) % 60)).padStart(2, '0')}
            </span>
          )}
        </div>
      )}

      {/* Aviso de pincel 3D activo (física / colisión / ambas) */}
      {props.paintHint && !props.playMode && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 rounded-full border border-violet-400/50 bg-violet-950/90 px-3 py-1 font-mono text-[10px] font-semibold text-violet-100 shadow-pop backdrop-blur">
          <span className="h-2 w-2 shrink-0 rounded-full bg-violet-400 pulse-dot" />
          <span className="truncate">{props.paintHint}</span>
        </div>
      )}

      {/* Controles táctiles virtuales multi-touch para Play Mode en móvil */}
      {props.playMode && isTouch && (
        <>
          <div
            aria-label="Joystick de movimiento"
            className="absolute bottom-6 left-4 z-30 grid h-28 w-28 touch-none select-none place-items-center rounded-full border-2 border-white/25 bg-ink-950/50 shadow-pop backdrop-blur-sm"
            style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (stickPtrIdRef.current !== null) return;
              stickPtrIdRef.current = e.pointerId;
              const r = e.currentTarget.getBoundingClientRect();
              const max = r.width * 0.36;
              stickOriginRef.current = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, max };
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
              const rawX = e.clientX - (r.left + r.width / 2);
              const rawY = e.clientY - (r.top + r.height / 2);
              const dist = Math.hypot(rawX, rawY);
              const clampScale = dist > max ? max / dist : 1;
              const dx = rawX * clampScale;
              const dy = rawY * clampScale;
              if (knobRef.current) knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0px)`;
              const nx = Math.abs(dx / max) < 0.12 ? 0 : dx / max;
              const ny = Math.abs(dy / max) < 0.12 ? 0 : -dy / max;
              engineRef.current?.setPovStick(ny, nx);
            }}
            onPointerMove={(e) => {
              if (e.pointerId !== stickPtrIdRef.current || !stickOriginRef.current) return;
              e.stopPropagation();
              const { cx, cy, max } = stickOriginRef.current;
              const rawX = e.clientX - cx;
              const rawY = e.clientY - cy;
              const dist = Math.hypot(rawX, rawY);
              const clampScale = dist > max ? max / dist : 1;
              const dx = rawX * clampScale;
              const dy = rawY * clampScale;
              if (knobRef.current) knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0px)`;
              const nx = Math.abs(dx / max) < 0.12 ? 0 : dx / max;
              const ny = Math.abs(dy / max) < 0.12 ? 0 : -dy / max;
              engineRef.current?.setPovStick(ny, nx);
            }}
            onPointerUp={(e) => {
              if (e.pointerId !== stickPtrIdRef.current) return;
              e.stopPropagation();
              stickPtrIdRef.current = null;
              stickOriginRef.current = null;
              if (knobRef.current) knobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
              engineRef.current?.setPovStick(0, 0);
            }}
            onPointerCancel={(e) => {
              if (e.pointerId !== stickPtrIdRef.current) return;
              stickPtrIdRef.current = null;
              stickOriginRef.current = null;
              if (knobRef.current) knobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
              engineRef.current?.setPovStick(0, 0);
            }}
          >
            <div
              ref={knobRef}
              className="pointer-events-none h-11 w-11 rounded-full border-2 border-violet-300/75 bg-violet-500/55 shadow-glow"
              style={{ transform: 'translate3d(0px, 0px, 0px)' }}
            />
          </div>

          <div
            className="absolute right-4 z-30 flex flex-col items-end gap-2 select-none"
            style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
          >
            {props.onExitPlayMode && (
              <button
                type="button"
                onClick={props.onExitPlayMode}
                className="rounded-full border border-white/25 bg-red-600/85 px-3.5 py-1.5 text-[11px] font-bold text-white shadow-pop backdrop-blur active:scale-95"
              >
                Salir
              </button>
            )}
            <div className="flex items-center gap-2">
              {props.onPlayAttack && (
                <button
                  type="button"
                  onPointerDown={(e) => { e.stopPropagation(); props.onPlayAttack?.(); }}
                  className="h-14 w-14 touch-none rounded-full border-2 border-orange-300/80 bg-orange-600/80 text-[10px] font-bold text-white shadow-pop backdrop-blur active:scale-95"
                >
                  Atacar
                </button>
              )}
              {props.onPlayGrab && (
                <div className="flex flex-col items-center gap-1">
                  {props.onToggleGrabMode && (
                    <button
                      type="button"
                      onPointerDown={(e) => { e.stopPropagation(); props.onToggleGrabMode?.(); }}
                      className="rounded-full border border-white/25 bg-ink-950/80 px-2 py-0.5 text-[8.5px] font-bold text-cyan-200 backdrop-blur"
                    >
                      {props.grabMode === 'carry' ? 'Modo: Llevar' : 'Modo: Tocar'}
                    </button>
                  )}
                  <button
                    type="button"
                    onPointerDown={(e) => { e.stopPropagation(); props.onPlayGrab?.(); }}
                    className={cx(
                      'h-14 w-14 touch-none rounded-full border-2 text-[10px] font-bold text-white shadow-pop backdrop-blur active:scale-95',
                      props.carryingObject
                        ? 'border-amber-300 bg-amber-600/85'
                        : props.grabMode === 'carry'
                          ? 'border-cyan-300/80 bg-cyan-600/80'
                          : 'border-sky-300/80 bg-sky-600/75',
                    )}
                  >
                    {props.carryingObject ? 'Soltar' : props.grabMode === 'carry' ? 'Agarrar' : 'Tocar'}
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !touchSprint;
                  setTouchSprint(next);
                  engineRef.current?.setPovKey('ShiftLeft', next);
                }}
                className={cx(
                  'h-12 w-12 rounded-full border text-[10px] font-bold shadow-pop backdrop-blur active:scale-95',
                  touchSprint ? 'border-emerald-300 bg-emerald-500/75 text-white' : 'border-white/25 bg-ink-950/60 text-slate-200',
                )}
              >
                Correr
              </button>
              <button
                type="button"
                onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.setPovKey('Space', true); }}
                onPointerUp={(e) => { e.stopPropagation(); engineRef.current?.setPovKey('Space', false); }}
                onPointerCancel={() => engineRef.current?.setPovKey('Space', false)}
                className="h-16 w-16 touch-none rounded-full border-2 border-violet-300/60 bg-violet-600/75 text-xs font-bold text-white shadow-glow backdrop-blur active:scale-95"
              >
                Saltar
              </button>
            </div>
          </div>
        </>
      )}

      {/* Botones de acción en escritorio SOLO si el usuario los activa en Juego → HUD */}
      {props.playMode && !isTouch && props.doc.hud?.showActionButtons === true && (props.onPlayAttack || props.onPlayGrab) && (
        <div
          className="absolute bottom-4 right-4 z-30 flex items-end gap-2 select-none"
          style={{ transform: `scale(${props.doc.hud?.buttonScale ?? 1})`, transformOrigin: 'bottom right' }}
        >
          {props.onToggleGrabMode && (
            <button
              type="button"
              onClick={props.onToggleGrabMode}
              title="Cambiar entre Tocar entorno sin mover o Agarrar y llevar con física (tecla T)"
              className="rounded-xl border border-white/20 bg-ink-950/80 px-2.5 py-2 text-[10.5px] font-semibold text-cyan-200 shadow-pop backdrop-blur hover:bg-ink-900"
            >
              {props.grabMode === 'carry' ? 'Modo: Llevar (T)' : 'Modo: Tocar (T)'}
            </button>
          )}
          {props.onPlayGrab && (
            <button
              type="button"
              onClick={props.onPlayGrab}
              title="Agarrar o tocar el objeto apuntado (clic der. mantenido / tecla G)"
              style={{ backgroundColor: props.carryingObject ? '#d97706' : (props.doc.hud?.grabColor ?? '#0891b2') }}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border-2 border-white/30 px-4 text-xs font-bold text-white shadow-pop backdrop-blur active:scale-95"
            >
              {props.carryingObject ? 'Soltar (G)' : `${props.doc.hud?.grabLabel || 'Agarrar'} (G)`}
            </button>
          )}
          {props.onPlayAttack && (
            <button
              type="button"
              onClick={props.onPlayAttack}
              title="Atacar y deformar el objeto apuntado según la distancia (clic izq. / tecla F)"
              style={{ backgroundColor: props.doc.hud?.attackColor ?? '#ea580c' }}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border-2 border-white/30 px-4 text-xs font-bold text-white shadow-pop backdrop-blur active:scale-95"
            >
              {props.doc.hud?.attackLabel || 'Atacar'} (F)
            </button>
          )}
        </div>
      )}

      {dragOver && (
        <div className="pointer-events-none absolute inset-2 z-40 grid place-items-center rounded-xl border-2 border-dashed border-violet-400 bg-violet-950/65 backdrop-blur-[2px]">
          <div className="text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-violet-600/30 text-violet-200 ring-1 ring-inset ring-violet-400/50">
              <Upload size={22} />
            </div>
            <p className="mt-2.5 text-sm font-bold text-white">Suelta aquí para importar</p>
            <p className="mt-0.5 font-mono text-[11px] text-violet-200">Modelos: GLB, GLTF, OBJ · Texturas: PNG, JPG, WEBP</p>
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-ink-950/85 p-6 text-center">
          <div className="max-w-sm">
            <p className="text-xs font-semibold text-red-300">Viewport 3D no disponible</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">No se pudo iniciar WebGL: {error}</p>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Activa la aceleración por hardware / WebGL en el navegador para usar el editor 3D.</p>
          </div>
        </div>
      )}

      {/* Barra flotante de herramientas */}
      {!props.playMode && (
        <div data-tour="viewport-tools" className="no-scrollbar absolute left-2 top-2 z-20 flex max-w-[calc(100%-96px)] items-center gap-0.5 overflow-x-auto rounded-xl border border-white/[0.08] bg-ink-925/85 p-1 shadow-pop backdrop-blur sm:left-3 sm:top-3">
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = !transformLocked && gizmo === t.id;
            return (
              <button key={t.id} type="button" title={`${t.label} (${t.key})`} aria-label={t.label} aria-pressed={active} disabled={transformLocked}
                onClick={() => props.onGizmoSelect(t.id)}
                className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-40 sm:h-8 sm:w-8',
                  active ? 'bg-violet-600 text-white shadow-glow' : 'text-slate-300 hover:bg-white/[0.08] hover:text-white')}>
                <Icon size={14} />
              </button>
            );
          })}
          <span className="mx-0.5 h-5 w-px shrink-0 bg-white/10" />
          <button type="button" title="Enfocar selección o escena (F)" aria-label="Enfocar selección" onClick={props.onFocus}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white sm:h-8 sm:w-8">
            <Focus size={14} />
          </button>
          <button type="button" title={`Espacio del gizmo: ${space} (clic para cambiar)`} aria-label="Espacio del gizmo" onClick={props.onToggleSpace}
            className={cx('inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-1.5 text-[10px] font-semibold transition-colors sm:h-8 sm:px-2',
              space === 'Local' ? 'bg-violet-600/25 text-violet-100' : 'text-slate-300 hover:bg-white/[0.08] hover:text-white')}>
            <Globe2 size={13} /> <span className="hidden sm:inline">{space}</span>
          </button>
        </div>
      )}

      {/* Contexto del workspace activo (controles reales) */}
      {workspaceBar && !props.playMode && (
        <div data-tour="workspace-bar" className="pointer-events-none absolute left-1/2 top-12 z-20 flex max-w-[calc(100%-16px)] -translate-x-1/2 sm:top-14">
          <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-xl border border-white/[0.08] bg-ink-925/90 px-2 py-1.5 shadow-pop backdrop-blur no-scrollbar">
            {workspaceBar}
          </div>
        </div>
      )}

      {/* Menú de vista */}
      {!props.playMode && (
        <div data-tour="viewport-vista" className="absolute right-2 top-2 z-30 sm:right-3 sm:top-3">
          <button type="button" onClick={() => setVistaOpen(!vistaOpen)} aria-expanded={vistaOpen} title="Opciones de vista"
            className={cx('inline-flex h-8 items-center gap-1 rounded-xl border border-white/[0.08] px-2 text-[11px] font-semibold shadow-pop backdrop-blur transition-colors sm:h-9 sm:gap-1.5 sm:px-3',
              vistaOpen ? 'bg-violet-600 text-white' : 'bg-ink-925/85 text-slate-200 hover:bg-ink-800')}>
            <SlidersHorizontal size={13} className={vistaOpen ? 'text-white' : 'text-violet-300'} />
            <span className="hidden sm:inline">Vista</span>
            <ChevronDown size={12} className={cx('opacity-70 transition-transform', vistaOpen && 'rotate-180')} />
          </button>

        {vistaOpen && (
          <>
            <div className="fixed inset-0 z-20 cursor-default" onClick={() => setVistaOpen(false)} />
            <div className="fade-up absolute right-0 top-full z-30 mt-1.5 w-64 rounded-xl border border-line-strong bg-ink-800 p-2.5 shadow-pop">
              <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Proyección</div>
              <div className="grid grid-cols-2 gap-1">
                {PROJECTIONS.map((pj) => (
                  <button key={pj} type="button" onClick={() => closeVista(() => props.onProjection(pj))}
                    className={cx('h-7 rounded-md text-[11px] font-semibold transition-colors',
                      projection === pj ? 'bg-violet-600 text-white shadow-glow' : 'bg-ink-925 text-slate-300 hover:bg-white/[0.06] hover:text-white')}>
                    {pj}
                  </button>
                ))}
              </div>

              <div className="mb-1.5 mt-3 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Visualización</div>
              <div className="grid grid-cols-3 gap-1">
                {VIEW_MODES.map((vm) => (
                  <button key={vm} type="button" onClick={() => closeVista(() => props.onViewMode(vm))}
                    className={cx('h-7 rounded-md text-[10.5px] font-semibold transition-colors',
                      viewMode === vm ? 'bg-violet-600 text-white shadow-glow' : 'bg-ink-925 text-slate-300 hover:bg-white/[0.06] hover:text-white')}>
                    {vm}
                  </button>
                ))}
              </div>

              <div className="my-2.5 h-px bg-line" />

              <div className="flex items-center justify-between rounded-md px-0.5 py-0.5">
                <span className="text-[11px] text-slate-300">Mostrar rejilla y ejes</span>
                <Toggle checked={gridOn} onChange={(v) => { closeVista(() => { if (v !== gridOn) props.onToggleGrid(); }); }} ariaLabel="Mostrar rejilla y ejes" />
              </div>

              <div className="my-2.5 h-px bg-line" />

              <button type="button" onClick={() => closeVista(props.onFocus)}
                className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white">
                <Maximize2 size={14} className="text-violet-300" /> Encuadrar vista
              </button>
              <button type="button" onClick={() => closeVista(props.onResetCamera)}
                className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white">
                <RotateCcw size={14} className="text-violet-300" /> Restablecer cámara
              </button>
              <button type="button" onClick={() => closeVista(props.onCapture)}
                className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white">
                <Camera size={14} className="text-violet-300" /> Capturar viewport (PNG)
              </button>
            </div>
          </>
        )}
        </div>
      )}

      {/* Acceso rápido a escenas de prueba cuando la escena está vacía */}
      {!error && !props.playMode && doc.nodes.length === 0 && props.onLoadTestScene && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-16px)] -translate-x-1/2 flex-col items-center gap-1.5 sm:bottom-5">
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-ink-925/90 px-2.5 py-2 shadow-pop backdrop-blur">
            <span className="hidden px-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400 sm:inline">Escena vacía · probar:</span>
            <button type="button" onClick={() => props.onLoadTestScene?.('render')}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-ink-750 px-2 text-[10.5px] font-semibold text-slate-200 transition-colors hover:bg-violet-600 hover:text-white">
              <Sun size={11} /> Render
            </button>
            <button type="button" onClick={() => props.onLoadTestScene?.('animation')}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-ink-750 px-2 text-[10.5px] font-semibold text-slate-200 transition-colors hover:bg-violet-600 hover:text-white">
              <Spline size={11} /> Animación
            </button>
            <button type="button" onClick={() => props.onLoadTestScene?.('physics')}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-ink-750 px-2 text-[10.5px] font-semibold text-slate-200 transition-colors hover:bg-violet-600 hover:text-white">
              <Atom size={11} /> Físicas
            </button>
          </div>
        </div>
      )}

      {/* Tríada de ejes real + estado de vista */}
      <div className={cx('pointer-events-none absolute bottom-3 left-3 z-20 items-center gap-2.5 rounded-xl border border-white/[0.08] bg-ink-925/85 px-2.5 py-1.5 shadow-pop backdrop-blur', props.playMode ? 'hidden' : 'hidden sm:flex')}>
        <svg ref={triadRef} width="46" height="42" viewBox="0 0 46 42" aria-hidden="true">
          {(['x', 'y', 'z'] as const).map((axis) => (
            <line key={axis} data-axis={axis} x1="23" y1="21" x2="23" y2="21" stroke={AXIS_COLOR[axis]} strokeWidth="1.8" strokeLinecap="round" />
          ))}
          <circle cx="23" cy="21" r="2.4" fill="#0B0E15" stroke="#CBD5E1" strokeWidth="1.3" />
          {(['x', 'y', 'z'] as const).map((axis) => (
            <text key={axis} data-axis-label={axis} x="23" y="21" fontSize="8.5" fill={AXIS_COLOR[axis]} fontWeight="700" textAnchor="middle">{axis.toUpperCase()}</text>
          ))}
        </svg>
        <div className="leading-tight">
          <div className="text-[11px] font-medium text-slate-300">{projection} · {viewMode}</div>
          <div className="font-mono text-[10px] text-slate-500">{gridOn ? 'Rejilla 40 m · 0.5 m' : 'Rejilla oculta'}</div>
        </div>
      </div>

      {/* HUD de estadísticas reales (aislado: no re-renderiza App.tsx ni Viewport) */}
      {showStats && !error && <ViewportStatsHud />}
    </section>
  );
});

export default Viewport;
