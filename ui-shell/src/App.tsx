import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  BookOpen, CheckCircle2, Cuboid, DiamondPlus, Globe2, Info, Keyboard, Pause, Play, RotateCcw, Settings, TriangleAlert, Upload, X,
} from 'lucide-react';
import TopBar from './components/TopBar';
import LeftPanel, { type LeftTab } from './components/LeftPanel';
import Viewport, { type ViewportHandle } from './components/Viewport';
import Inspector from './components/Inspector';
import BottomPanel from './components/BottomPanel';
import ExportPanel from './components/ExportPanel';
import MaterialsPanel from './components/MaterialsPanel';
import PhysicsPanel from './components/PhysicsPanel';
import AnimationPanel from './components/AnimationPanel';
import TourGuide, { type TourStep } from './components/TourGuide';
import DraftsModal from './components/DraftsModal';
import SettingsModal from './components/SettingsModal';
import UpdateBanner from './components/UpdateBanner';
import EasyPanel from './components/EasyPanel';
import WorldPanel from './components/WorldPanel';
import ToolboxPanel from './components/ToolboxPanel';
import ModelingPanel, { type MeshOpId } from './components/ModelingPanel';
import DetailEditor, { type DetailTarget } from './components/DetailEditor';
import GamePanel from './components/GamePanel';
import GameHudOverlay, { type PlayGameStatus } from './components/GameHudOverlay';
import { AudioEngine, DEFAULT_AUDIO_MIXER } from './engine/audio';
import {
  DEFAULT_GAME_HUD, computeNpcStep, createPrefabFromNode, ensureSceneSlots, instantiatePrefab,
  loadPlayerState, savePlayerState, syncPrefabInstances,
} from './engine/gameSystems';
import { QUALITY_PRESET_SETTINGS } from './engine/postfx';
import { Button } from './components/ui';
import {
  DEFAULT_RENDER_SETTINGS, applyWorldPoses, createCameraNode, createEmptyProject, createGroupNode, createLightNode, createModelNode, createPrimitiveNode,
  deleteSubtrees, localPoseFromWorld, makeClipboard, parseProject, pasteClipboard, reparentNode, serializeProject,
  uniqueMaterialName, uniqueNodeName, uniqueResourceName, withGeometryParams, worldPoseOf, type ClipboardPayload,
} from './engine/project';
import { buildGeometry } from './engine/geometry';
import { analyzeObject3D, createBoneRigNodes, rebuildNodeToGlb, type ModelDiagnostics } from './engine/modelTools';
import {
  autoSmoothNormals, bevelChamferGeometry, dissolveEdges, geometryToGlbBytes, laplacianSmoothGeometry,
  mergeWorldGeometries, mirrorGeometry, subdivideGeometry, weldVertices,
} from './engine/meshOps';
import { buildAutoRigSpecFromObject } from './engine/rig';
import { TOOLBOX_ITEMS, buildToolboxNode, type ToolboxItemDef } from './engine/toolbox';
import type { CommunityItem } from './engine/community';
import { sampleTerrainHeight } from './engine/geometry';
import { exportSingleNode } from './engine/exporters';
import { createDefaultMaterial } from './engine/materials';
import { statsStore } from './engine/statsStore';
import {
  AUDIO_EXTS, MODEL_EXTS, TEXTURE_EXTS, downloadBytes, formatBytes, mimeForExt, parseModelBytes, sanitizeFileName, textToBytes,
  textureDimensions, uid,
} from './engine/assets';
import {
  TIMELINE_DURATION, evaluateNodesAt, removeKeyframe as removeKeyframeFrom, removeTrack, upsertKeyframe, type ChannelKey,
} from './engine/animation';
import { localBounds, PRIMITIVE_LABEL } from './engine/geometry';
import { errorMessage, isAbortError, pickSaveFile, supportsSavePicker, writeFileHandle } from './engine/fs';
import { PhysicsWorld, type PhysicsPose } from './engine/physics';
import { ScriptRunner } from './engine/scripting';
import { ViewportRecorder, getPreferredRecordingFormat, supportsRecording } from './engine/recorder';
import {
  AUTO_DRAFT_ID, clearAllDrafts, deleteDrafts, listDrafts, loadDraft, saveDraft, type DraftMeta,
} from './engine/drafts';
import type { HardwareInfo } from './engine/SceneEngine';
import {
  ANIM_PRESETS, WORLD_NODE_TAG, buildTerrainPreset, buildWorldPreset, buildTestScene, generatePresetKeyframes,
  type AnimPresetId, type TerrainBuildResult, type TestSceneId, type WorldBuildResult,
} from './engine/presets';
import {
  DEFAULT_WORLD_SETTINGS, applyCloudPreset, applySkyPreset, normalizeWorldSettings, skyPresetLabel, terrainPresetLabel,
  type WorldPresetId,
} from './engine/world';
import { recommendedRenderSettings } from './engine/device';
import { LIGHT_LABEL } from './data/options';
import type {
  BottomTab, CloudPresetId, ConsoleEntry, ConsoleLevel, EditSubMode, GizmoTool, GrabInteractionMode, GrassPaintMode, InfoModal, LightType, MaterialDef, PaintLayer, PaintedZone, PanelKey, PrimitiveType, ProjectDoc,
  Projection, RenderSettings, RenderStats, ResourceItem, SceneNode, SculptBrush, SkyPresetId, TerrainPresetId, Toast, ToolboxBrushMode, TransformSpace, TransformState, UiMode, ViewMode, Workspace, WorldSettings,
} from './types';

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const q4 = (n: number) => Math.round(n * 10000) / 10000;
const LEFT_DEFAULT = 272, RIGHT_DEFAULT = 316, BOTTOM_DEFAULT = 208;
const PHYSICS_KEYS = ['physicsEnabled', 'physicsType', 'collisionShape', 'mass', 'friction', 'restitution'];
const TOUR_STORAGE_KEY = 'tromar-tour-v1';
const UI_MODE_STORAGE_KEY = 'tromar-ui-mode-v1';

const SHORTCUTS: [string, string][] = [
  ['Q', 'Seleccionar'], ['W', 'Mover'], ['E', 'Rotar'], ['R', 'Escalar'], ['F', 'Enfocar selección'],
  ['F5', 'Play Mode / Detener'], ['Espacio', 'Reproducir / Pausar'], ['Ctrl+N', 'Nuevo proyecto'], ['Ctrl+O', 'Abrir proyecto'],
  ['Ctrl+S', 'Guardar proyecto'], ['Ctrl+Shift+S', 'Guardar como'], ['Ctrl+E', 'Exportar proyecto'],
  ['Ctrl+Z / Ctrl+Y', 'Deshacer / Rehacer'], ['Ctrl+C / X / V', 'Copiar / Cortar / Pegar'],
  ['Ctrl+D', 'Duplicar'], ['F2', 'Renombrar'], ['Supr', 'Eliminar'], ['?', 'Mostrar atajos'],
  ['Doble clic', 'Editor detallado por pieza'], ['V', 'Play Mode: 1.ª / 3.ª persona'],
];

const isModelExt = (ext: string) => (MODEL_EXTS as readonly string[]).includes(ext);
const isTextureExt = (ext: string) => (TEXTURE_EXTS as readonly string[]).includes(ext);

/** Copia un transform completo en el documento y actualiza la clave en `time` si el nodo ya está animado. */
function applyTransformToDoc(prev: ProjectDoc, id: string, tr: TransformState, time: number): ProjectDoc {
  const target = prev.nodes.find((n) => n.id === id);
  if (!target) return prev;
  const nextNode: SceneNode = {
    ...target,
    position: { ...tr.position },
    rotation: { ...tr.rotation },
    scale: { x: Math.max(0.001, tr.scale.x), y: Math.max(0.001, tr.scale.y), z: Math.max(0.001, tr.scale.z) },
  };
  const nodes = prev.nodes.map((n) => (n.id === id ? nextNode : n));
  let keyframes = prev.keyframes;
  if (prev.keyframes.some((k) => k.nodeId === id)) keyframes = upsertKeyframe(prev.keyframes, nextNode, time);
  return { ...prev, nodes, keyframes };
}

function setChannel(tr: TransformState, ch: ChannelKey, v: number): TransformState {
  const next: TransformState = {
    position: { ...tr.position }, rotation: { ...tr.rotation }, scale: { ...tr.scale },
  };
  switch (ch) {
    case 'px': next.position.x = v; break;
    case 'py': next.position.y = v; break;
    case 'pz': next.position.z = v; break;
    case 'rx': next.rotation.x = v; break;
    case 'ry': next.rotation.y = v; break;
    case 'rz': next.rotation.z = v; break;
    case 'sx': next.scale.x = Math.max(0.001, v); break;
    case 'sy': next.scale.y = Math.max(0.001, v); break;
    case 'sz': next.scale.z = Math.max(0.001, v); break;
  }
  return next;
}

/** Quita del documento los nodos creados por presets de mundo (etiqueta `world-preset`) y sus descendientes. */
function stripWorldNodes(cur: ProjectDoc): ProjectDoc {
  const remove = new Set<string>(cur.nodes.filter((n) => n.tag === WORLD_NODE_TAG).map((n) => n.id));
  if (!remove.size) return cur;
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of cur.nodes) {
      if (n.parentId && remove.has(n.parentId) && !remove.has(n.id)) { remove.add(n.id); grew = true; }
    }
  }
  return {
    ...cur,
    nodes: cur.nodes.filter((n) => !remove.has(n.id)),
    keyframes: cur.keyframes.filter((k) => !remove.has(k.nodeId)),
  };
}

/** Reemplaza el mundo anterior por el resultado de un preset (conserva objetos, modelos y animaciones del usuario). */
function withWorldResult(cur: ProjectDoc, res: { nodes: SceneNode[]; materials: MaterialDef[] }): ProjectDoc {
  const base = stripWorldNodes(cur);
  const known = new Set(base.materials.map((m) => m.id));
  const newMaterials = res.materials.filter((m) => !known.has(m.id));
  return { ...base, nodes: [...base.nodes, ...res.nodes], materials: [...base.materials, ...newMaterials] };
}

function uniqueCopyName(materials: MaterialDef[], base: string): string {
  const names = new Set(materials.map((m) => m.name));
  let cand = `${base}_copia`;
  let i = 2;
  while (names.has(cand)) cand = `${base}_copia ${i++}`;
  return cand;
}

export default function App() {
  /* ---------------- documento y selección ---------------- */
  const [doc, setDoc] = useState<ProjectDoc>(() => createEmptyProject('Escena_Principal'));
  const docRef = useRef(doc);
  docRef.current = doc;

  const [selectedId, setSelectedId] = useState('');
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const [workspace, setWorkspace] = useState<Workspace>('Escena');
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const [gizmo, setGizmo] = useState<GizmoTool>('move');
  const [space, setSpace] = useState<TransformSpace>('Mundo');
  const spaceRef = useRef(space);
  spaceRef.current = space;
  const [viewMode, setViewMode] = useState<ViewMode>('Sólido');
  const [projection, setProjection] = useState<Projection>('Perspectiva');
  const [gridOn, setGridOn] = useState(true);
  const [showStats, setShowStats] = useState(false);
  // El contador de FPS vive en `statsStore` para NO volver a renderizar App.tsx en cada tick
  const publishStats = useCallback((s: RenderStats | null) => statsStore.set(s), []);

  /* ---------------- paneles ---------------- */
  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({ left: false, right: false, bottom: false });
  const [leftTab, setLeftTab] = useState<LeftTab>('outliner');
  const [leftW, setLeftW] = useState(LEFT_DEFAULT);
  const [rightW, setRightW] = useState(RIGHT_DEFAULT);
  const [bottomH, setBottomH] = useState(BOTTOM_DEFAULT);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 860 : false));

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 860);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  /* ---------------- recursos / materiales / renombrado ---------------- */
  const [activeMaterialId, setActiveMaterialId] = useState<string | null>(null);
  const activeMaterialIdRef = useRef<string | null>(null);
  const setActiveMaterial = useCallback((id: string | null) => {
    activeMaterialIdRef.current = id;
    setActiveMaterialId(id);
  }, []);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const renamingIdRef = useRef<string | null>(renamingId);
  renamingIdRef.current = renamingId;

  /* ---------------- animación ---------------- */
  const [bottomTab, setBottomTab] = useState<BottomTab>('timeline');
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const [loop, setLoop] = useState(true);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const [playhead, setPlayhead] = useState(0);
  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;

  /* ---------------- físicas ---------------- */
  const [simRunning, setSimRunning] = useState(false);
  const simRunningRef = useRef(simRunning);
  simRunningRef.current = simRunning;
  const [simStarting, setSimStarting] = useState(false);
  const simStartingRef = useRef(simStarting);
  simStartingRef.current = simStarting;
  const [simBodies, setSimBodies] = useState(0);
  const [simTime, setSimTime] = useState(0);
  const [simError, setSimError] = useState<string | null>(null);
  const [gravity, setGravity] = useState(-9.81);
  const gravityRef = useRef(gravity);
  gravityRef.current = gravity;
  const [ground, setGround] = useState(true);
  const groundRef = useRef(ground);
  groundRef.current = ground;
  const [canRestore, setCanRestore] = useState(false);
  const simRef = useRef<{ world: PhysicsWorld; beforeDoc: ProjectDoc } | null>(null);
  const restoreRef = useRef<{ beforeDoc: ProjectDoc } | null>(null);
  const latestSimPosesRef = useRef<Map<string, PhysicsPose>>(new Map());
  const lastSimUiTickRef = useRef(0);

  /* ---------------- Play Mode (scripts + físicas + cámara) ---------------- */
  const [playMode, setPlayMode] = useState(false);
  const playModeRef = useRef(false);
  playModeRef.current = playMode;
  const scriptRunnerRef = useRef<ScriptRunner | null>(null);
  const playPhysicsRef = useRef<PhysicsWorld | null>(null);
  const playStartDocRef = useRef<ProjectDoc | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const [gameStatus, setGameStatus] = useState<PlayGameStatus>('playing');
  const gameStatusRef = useRef<PlayGameStatus>('playing');
  gameStatusRef.current = gameStatus;
  const [playerHp, setPlayerHp] = useState(100);
  const [playerMaxHp, setPlayerMaxHp] = useState(100);
  const [playerStamina, setPlayerStamina] = useState(100);
  const [playerScore, setPlayerScore] = useState(0);
  const [playerInventory, setPlayerInventory] = useState<string[]>([]);
  const [gameDialogue, setGameDialogue] = useState<string | null>(null);
  const npcStatesRef = useRef<Map<string, { wpIndex: number; pos: { x: number; y: number; z: number } }>>(new Map());
  const triggeredEventsRef = useRef<Set<string>>(new Set());
  const collectedIdsRef = useRef<Set<string>>(new Set());
  const dialogueTimerRef = useRef<number | null>(null);
  const scoreRef = useRef(0);
  scoreRef.current = playerScore;
  const hpRef = useRef(100);
  hpRef.current = playerHp;

  useEffect(() => {
    audioRef.current = new AudioEngine();
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.applyMixer(doc.audioMixer ?? DEFAULT_AUDIO_MIXER);
  }, [doc.audioMixer]);

  /* ---------------- grabación de video ---------------- */
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recSupported = useMemo(() => supportsRecording(), []);
  const recorderRef = useRef<ViewportRecorder | null>(null);
  const recTimerRef = useRef<number | null>(null);

  /* ---------------- info de hardware GPU/CPU ---------------- */
  const [hardwareInfo, setHardwareInfo] = useState<HardwareInfo | null>(null);

  /* ---------------- modo de interfaz (Fácil / Medio / Detallado) y pintura física ---------------- */
  const [uiMode, setUiMode] = useState<UiMode>(() => {
    try {
      const saved = window.localStorage.getItem(UI_MODE_STORAGE_KEY);
      if (saved === 'easy' || saved === 'medium' || saved === 'detailed') return saved;
    } catch { /* ignore */ }
    return typeof window !== 'undefined' && window.innerWidth < 860 ? 'easy' : 'medium';
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paintPhysicsMode, setPaintPhysicsMode] = useState(false);
  /** Capa que pinta el pincel 3D: solo física (rebote/fricción), solo colisión o ambas. */
  const [paintLayer, setPaintLayer] = useState<PaintLayer>('both');
  const [paintBounce, setPaintBounce] = useState(0.35);
  const [paintFriction, setPaintFriction] = useState(0.7);
  const [paintRadius, setPaintRadius] = useState(0.28);
  const [paintErase, setPaintErase] = useState(false);
  /** Modelado estilo Blender: inspección sub-objeto y escultura 3D en vivo. */
  const [editSubMode, setEditSubMode] = useState<EditSubMode>('none');
  const [sculptBrush, setSculptBrush] = useState<SculptBrush>('none');
  const [sculptRadius, setSculptRadius] = useState(0.65);
  const [sculptStrength, setSculptStrength] = useState(0.45);
  const [sculptSymmetryX, setSculptSymmetryX] = useState(false);
  /** Caja de herramientas tipo Roblox (Toolbox). */
  const [toolboxItemId, setToolboxItemId] = useState<string | null>(null);
  const [toolboxBrushMode, setToolboxBrushMode] = useState<ToolboxBrushMode>('place');
  const [scatterRadius, setScatterRadius] = useState(5);
  const [scatterDensity, setScatterDensity] = useState(3);
  /** Intro animada en Play Mode (si hay cámara animada). */
  const introTimerRef = useRef<{ camId: string; duration: number } | null>(null);
  /** Play Mode: tercera persona (cámara detrás del personaje u «óvulo»). */
  const [thirdPerson, setThirdPerson] = useState(false);
  const thirdPersonRef = useRef(false);
  thirdPersonRef.current = thirdPerson;
  const playUsesAvatarRef = useRef(false);
  /** Play Mode: modo de interacción del botón Agarrar (Tocar entorno vs Agarrar y llevar). */
  const [grabMode, setGrabMode] = useState<GrabInteractionMode>('carry');
  const grabModeRef = useRef<GrabInteractionMode>('carry');
  grabModeRef.current = grabMode;
  const [carryingObject, setCarryingObject] = useState(false);
  const carryingRef = useRef<{ id: string; dist: number } | null>(null);
  const [grassPaintMode, setGrassPaintMode] = useState<GrassPaintMode>('none');
  /** Editor detallado por piezas (doble clic en objeto, recurso o escenario). */
  const [detailTarget, setDetailTarget] = useState<DetailTarget>(null);
  const detailTargetRef = useRef<DetailTarget>(null);
  detailTargetRef.current = detailTarget;

  /* ---------------- borradores / autoguardado (IndexedDB) ---------------- */
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsList, setDraftsList] = useState<DraftMeta[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);
  const draftReadyRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  /** ID único de borrador del proyecto actual (permite guardar varios proyectos como borradores separados). */
  const activeDraftIdRef = useRef<string>(uid('draft'));

  /* ---------------- UI efímera ---------------- */
  const [exportOpen, setExportOpen] = useState(false);
  const [infoModal, setInfoModal] = useState<InfoModal>(null);
  const [tourOpen, setTourOpen] = useState(() => {
    try { return window.localStorage.getItem(TOUR_STORAGE_KEY) !== 'done'; } catch { return false; }
  });
  const [tourIndex, setTourIndex] = useState(0);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const logSeq = useRef(1);
  const toastSeq = useRef(1);
  const [importing, setImporting] = useState(false);

  /* ---------------- referencias de historial / archivos ---------------- */
  const historyRef = useRef<{ past: ProjectDoc[]; future: ProjectDoc[]; lastKey: string; lastAt: number }>({ past: [], future: [], lastKey: '', lastAt: 0 });
  const [hist, setHist] = useState({ undo: false, redo: false });
  const clipboardRef = useRef<ClipboardPayload | null>(null);
  const [canPaste, setCanPaste] = useState(false);
  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const viewportRef = useRef<ViewportHandle | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const openInputRef = useRef<HTMLInputElement | null>(null);
  const dragStartDocRef = useRef<ProjectDoc | null>(null);

  /* ---------------- utilidades ---------------- */
  const log = useCallback((level: ConsoleLevel, text: string) => {
    setLogs((s) => [...s.slice(-199), { id: logSeq.current++, level, text, time: new Date().toTimeString().slice(0, 8) }]);
  }, []);

  const pushToast = useCallback((text: string, tone: Toast['tone'] = 'default') => {
    const id = toastSeq.current++;
    setToasts((s) => [...s.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((s) => s.filter((t) => t.id !== id)), 3200);
  }, []);

  const syncHist = useCallback(() => {
    const h = historyRef.current;
    setHist({ undo: h.past.length > 0, redo: h.future.length > 0 });
  }, []);

  const pushHistory = useCallback((key?: string, force = false) => {
    const h = historyRef.current;
    const now = performance.now();
    if (!force && key && h.lastKey === key && now - h.lastAt < 900) { h.lastAt = now; return; }
    h.past.push(docRef.current);
    if (h.past.length > 80) h.past.shift();
    h.future = [];
    h.lastKey = key ?? '';
    h.lastAt = now;
    syncHist();
  }, [syncHist]);

  const pushHistorySnapshot = useCallback((snapshot: ProjectDoc) => {
    const h = historyRef.current;
    h.past.push(snapshot);
    if (h.past.length > 80) h.past.shift();
    h.future = [];
    h.lastKey = '';
    h.lastAt = 0;
    syncHist();
  }, [syncHist]);

  const commitDoc = useCallback((updater: ProjectDoc | ((prev: ProjectDoc) => ProjectDoc), opts: { key?: string; force?: boolean; record?: boolean } = {}) => {
    const prev = docRef.current;
    const next = typeof updater === 'function' ? (updater as (p: ProjectDoc) => ProjectDoc)(prev) : updater;
    if (next === prev) return false;
    if (opts.record !== false) pushHistory(opts.key, opts.force === true);
    docRef.current = next;
    setDoc(next);
    setDirty(true);
    return true;
  }, [pushHistory]);

  const blockedBySim = useCallback(() => {
    if (playModeRef.current) {
      pushToast('Detén Play Mode antes de modificar la escena', 'warn');
      log('warn', '[Play Mode] Acción bloqueada: el juego está en ejecución.');
      return true;
    }
    if (!simRef.current) return false;
    pushToast('Detén la simulación física antes de modificar la escena', 'warn');
    log('warn', '[Físicas] Acción bloqueada: hay una simulación en curso.');
    return true;
  }, [log, pushToast]);

  const selectNode = useCallback((id: string) => {
    setSelectedId(id);
    const node = docRef.current.nodes.find((n) => n.id === id);
    if (node?.kind === 'mesh' && node.primitive !== 'model' && node.materialId) setActiveMaterial(node.materialId);
  }, [setActiveMaterial]);

  /* ---------------- valores derivados ---------------- */
  const selected = doc.nodes.find((n) => n.id === selectedId) ?? null;
  const activeMaterial = doc.materials.find((m) => m.id === activeMaterialId) ?? null;
  const simLocked = simRunning || simStarting || playMode;

  const evaluatedNodes = useMemo(
    () => (simRunning || playing || playMode ? doc.nodes : evaluateNodesAt(doc.nodes, doc.keyframes, playhead)),
    [doc.nodes, doc.keyframes, playhead, simRunning, playing, playMode],
  );
  const viewportDoc = useMemo(
    () => (evaluatedNodes === doc.nodes ? doc : { ...doc, nodes: evaluatedNodes }),
    [doc, evaluatedNodes],
  );
  const evalSelected = evaluatedNodes.find((n) => n.id === selectedId) ?? null;
  const evalTransform: TransformState | null = evalSelected
    ? { position: evalSelected.position, rotation: evalSelected.rotation, scale: evalSelected.scale }
    : null;

  /* ---------------- historial ---------------- */
  const applyDocFromHistory = useCallback((next: ProjectDoc) => {
    docRef.current = next;
    setDoc(next);
    setDirty(true);
    if (selectedIdRef.current && !next.nodes.some((n) => n.id === selectedIdRef.current)) setSelectedId('');
    if (activeMaterialIdRef.current && !next.materials.some((m) => m.id === activeMaterialIdRef.current)) {
      setActiveMaterial(next.materials[0]?.id ?? null);
    }
    setPlaying(false);
    setSimError(null);
  }, [setActiveMaterial]);

  const undo = useCallback(() => {
    if (blockedBySim()) return;
    const h = historyRef.current;
    if (!h.past.length) return;
    const prev = h.past.pop()!;
    h.future.push(docRef.current);
    h.lastKey = ''; h.lastAt = 0;
    syncHist();
    applyDocFromHistory(prev);
    log('info', '[Editar] Deshacer.');
  }, [applyDocFromHistory, blockedBySim, log, syncHist]);

  const redo = useCallback(() => {
    if (blockedBySim()) return;
    const h = historyRef.current;
    if (!h.future.length) return;
    const next = h.future.pop()!;
    h.past.push(docRef.current);
    h.lastKey = ''; h.lastAt = 0;
    syncHist();
    applyDocFromHistory(next);
    log('info', '[Editar] Rehacer.');
  }, [applyDocFromHistory, blockedBySim, log, syncHist]);

  /* ---------------- workspaces y paneles ---------------- */
  const togglePanel = (k: PanelKey) => setPanels((p) => {
    const nextVal = !p[k];
    if (isMobile && nextVal && (k === 'left' || k === 'right')) {
      return { ...p, left: k === 'left', right: k === 'right' };
    }
    return { ...p, [k]: nextVal };
  });

  const openBottomTab = useCallback((tab: BottomTab) => {
    setPanels((p) => ({ ...p, bottom: true }));
    setBottomTab(tab);
  }, []);

  const changeWorkspace = useCallback((w: Workspace) => {
    setWorkspace(w);
    if (w === 'Exportar') {
      setPanels((p) => ({ ...p, right: false }));
      publishStats(null);
    } else if (w === 'Animación') {
      setPanels((p) => ({ ...p, right: true, bottom: true }));
      setBottomTab('timeline');
    } else {
      setPanels((p) => ({ ...p, right: true }));
    }
  }, []);

  const resetLayout = () => {
    setLeftW(LEFT_DEFAULT); setRightW(RIGHT_DEFAULT); setBottomH(BOTTOM_DEFAULT);
    setPanels({ left: false, right: false, bottom: false });
    pushToast('Diseño restablecido');
  };

  const startResize = (kind: 'left' | 'right' | 'bottom') => (e: React.PointerEvent) => {
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, lw0 = leftW, rw0 = rightW, h0 = bottomH;
    document.body.style.cursor = kind === 'bottom' ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (ev: PointerEvent) => {
      if (kind === 'left') setLeftW(clamp(lw0 + (ev.clientX - sx), 236, 420));
      else if (kind === 'right') setRightW(clamp(rw0 - (ev.clientX - sx), 292, 440));
      else setBottomH(clamp(h0 - (ev.clientY - sy), 150, 360));
    };
    const up = () => {
      document.body.style.cursor = ''; document.body.style.userSelect = '';
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* ---------------- archivo: guardar / abrir / nuevo ---------------- */
  const saveAs = useCallback(async () => {
    const cur = docRef.current;
    const fileName = `${sanitizeFileName(cur.projectName, 'Escena_Principal')}.tromar`;
    const text = serializeProject(cur);
    try {
      if (supportsSavePicker()) {
        const handle = await pickSaveFile({
          suggestedName: fileName,
          types: [{ description: 'Proyecto TROMAR', accept: { 'application/json': ['.tromar'] } }],
        });
        if (!handle) return;
        await writeFileHandle(handle, text);
        fileHandleRef.current = handle;
        setDirty(false);
        log('info', `[Proyecto] Guardado como «${handle.name}» (${formatBytes(textToBytes(text).byteLength)}).`);
        pushToast(`Guardado: ${handle.name}`, 'success');
      } else {
        const bytes = textToBytes(text);
        downloadBytes(fileName, bytes, 'application/json');
        fileHandleRef.current = null;
        setDirty(false);
        log('info', `[Proyecto] Descargado «${fileName}» (${formatBytes(bytes.byteLength)}). Este navegador no ofrece selector de archivos; se usa descarga directa.`);
        pushToast(`Proyecto descargado: ${fileName}`, 'success');
      }
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = errorMessage(err, 'No se pudo guardar el proyecto.');
      log('error', `[Proyecto] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast]);

  const save = useCallback(async () => {
    const handle = fileHandleRef.current;
    if (!handle) { await saveAs(); return; }
    try {
      const text = serializeProject(docRef.current);
      await writeFileHandle(handle, text);
      setDirty(false);
      log('info', `[Proyecto] Guardado en «${handle.name}».`);
      pushToast('Proyecto guardado', 'success');
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = errorMessage(err, 'No se pudo guardar el proyecto.');
      log('error', `[Proyecto] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast, saveAs]);

  const resetTransient = useCallback(() => {
    setPlaying(false);
    playheadRef.current = 0;
    setPlayhead(0);
    setSimError(null);
    restoreRef.current = null;
    setCanRestore(false);
  }, []);

  const newProject = useCallback(() => {
    if (blockedBySim()) return;
    // Guarda el proyecto actual como su propio borrador antes de abrir uno nuevo
    const prev = docRef.current;
    if (prev.nodes.length > 0 || prev.resources.length > 0 || prev.keyframes.length > 0) {
      void saveDraft(activeDraftIdRef.current, {
        ...prev,
        session: {
          gravity: gravityRef.current,
          ground: groundRef.current,
          workspace: workspaceRef.current,
          viewMode,
        },
      }, false).catch(() => undefined);
    }
    activeDraftIdRef.current = uid('draft');
    commitDoc(createEmptyProject('Escena_Principal'), { force: true });
    setSelectedId('');
    setRenamingId(null);
    resetTransient();
    fileHandleRef.current = null;
    setActiveMaterial(null);
    log('info', '[Proyecto] Proyecto anterior conservado en Borradores; nuevo proyecto creado.');
    pushToast('Nuevo proyecto creado (anterior guardado en Borradores)', 'success');
  }, [blockedBySim, commitDoc, log, pushToast, resetTransient, setActiveMaterial, viewMode]);

  const openProject = useCallback(() => {
    if (blockedBySim()) return;
    openInputRef.current?.click();
  }, [blockedBySim]);

  const handleOpenFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      let next = parseProject(text);
      const scriptCount = next.nodes.filter((n) => n.scriptEnabled && n.scriptCode?.trim()).length;
      if (scriptCount > 0) {
        const allow = window.confirm(
          `Este proyecto importado contiene ${scriptCount} script(s) JavaScript.\n¿Deseas permitir su ejecución en Play Mode?\n(Pulsa Cancelar para abrirlo de forma segura con scripts desactivados.)`,
        );
        if (!allow) {
          next = { ...next, nodes: next.nodes.map((n) => (n.scriptEnabled ? { ...n, scriptEnabled: false } : n)) };
          log('warn', `[Seguridad] Scripts desactivados al importar «${file.name}» por decisión del usuario.`);
        }
      }
      historyRef.current = { past: [], future: [], lastKey: '', lastAt: 0 };
      syncHist();
      docRef.current = next;
      setDoc(next);
      setDirty(false);
      setSelectedId('');
      setRenamingId(null);
      resetTransient();
      fileHandleRef.current = null;
      setActiveMaterial(next.materials[0]?.id ?? null);
      log('info', `[Proyecto] Abierto «${file.name}»: ${next.nodes.length} objeto(s), ${next.materials.length} material(es), ${next.resources.length} recurso(s), ${next.keyframes.length} clave(s).`);
      pushToast(`Proyecto abierto: ${next.projectName}`, 'success');
    } catch (err) {
      const msg = errorMessage(err, 'No se pudo abrir el proyecto.');
      log('error', `[Proyecto] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast, resetTransient, setActiveMaterial, syncHist]);

  /* ---------------- importación de recursos ---------------- */
  const triggerImport = useCallback(() => {
    if (blockedBySim()) return;
    importInputRef.current?.click();
  }, [blockedBySim]);

  const handleImportFiles = useCallback(async (files: File[]) => {
    if (!files.length || simRef.current) return;
    setImporting(true);
    let next = docRef.current;
    const addedModels: string[] = [];
    const addedTextures: string[] = [];
    const addedAudios: string[] = [];
    const errors: string[] = [];
    let lastNodeId = '';
    for (const file of files) {
      const ext = (file.name.split('.').pop() ?? '').toLowerCase();
      try {
        const data = new Uint8Array(await file.arrayBuffer());
        if (isModelExt(ext)) {
          const parsed = await parseModelBytes(data, ext);
          const res: ResourceItem = {
            id: uid('res'), name: uniqueResourceName(next.resources, file.name), category: 'Modelos', ext,
            bytes: data.byteLength, mime: mimeForExt(ext), data, meta: parsed.meta,
          };
          const node = createModelNode(next.nodes, res);
          const box = new THREE.Box3().setFromObject(parsed.object);
          if (!box.isEmpty()) {
            const size = box.getSize(new THREE.Vector3());
            if (Number.isFinite(box.min.y) && Number.isFinite(size.x)) {
              node.position = { x: 0, y: q4(-box.min.y), z: 0 };
            }
          }
          // Mecánica estilo escaner_v89.html: al importar un modelo aparece listo con huesos, físicas y colisiones
          node.rigEnabled = true;
          node.physicsEnabled = true;
          node.physicsType = 'Dinámica';
          node.collisionShape = 'Malla (trimesh)';
          try {
            const autoSpec = buildAutoRigSpecFromObject(parsed.object);
            node.autoRig = { ...autoSpec, enabled: true, showHelper: true, pose: 'idle' };
          } catch { /* modelo sin geometría para auto-rig */ }
          next = { ...next, resources: [...next.resources, res], nodes: [...next.nodes, node] };
          lastNodeId = node.id;
          addedModels.push(`«${res.name}» → ${node.name} (${parsed.meta.vertices.toLocaleString('es')} vért · ${parsed.meta.polygons.toLocaleString('es')} tri)`);
        } else if (isTextureExt(ext)) {
          const dim = await textureDimensions(data, mimeForExt(ext));
          const res: ResourceItem = {
            id: uid('res'), name: uniqueResourceName(next.resources, file.name), category: 'Texturas', ext,
            bytes: data.byteLength, mime: mimeForExt(ext), data, meta: { vertices: 0, polygons: 0, width: dim.width, height: dim.height },
          };
          next = { ...next, resources: [...next.resources, res] };
          addedTextures.push(`«${res.name}» (${dim.width}×${dim.height} px, ${formatBytes(res.bytes)})`);
        } else if ((AUDIO_EXTS as readonly string[]).includes(ext)) {
          const res: ResourceItem = {
            id: uid('res'), name: uniqueResourceName(next.resources, file.name), category: 'Audio', ext,
            bytes: data.byteLength, mime: mimeForExt(ext), data,
          };
          next = { ...next, resources: [...next.resources, res] };
          addedAudios.push(`«${res.name}» (${formatBytes(res.bytes)})`);
        } else {
          errors.push(`${file.name}: formato no soportado (.${ext || '?'})`);
        }
      } catch (err) {
        errors.push(`${file.name}: ${errorMessage(err, 'no se pudo leer el archivo')}`);
      }
    }
    setImporting(false);
    if (next !== docRef.current) {
      commitDoc(next, { force: true });
      if (lastNodeId) setSelectedId(lastNodeId);
      if (!activeMaterialIdRef.current && next.materials.length) setActiveMaterial(next.materials[0].id);
      if (uiMode === 'easy') {
        setPanels((p) => ({ ...p, right: true, left: isMobile ? false : p.left }));
      } else {
        setPanels((p) => ({ ...p, left: true }));
        setLeftTab('resources');
      }
    }
    for (const m of addedModels) log('info', `[Recursos] Modelo importado y añadido a la escena: ${m}.`);
    for (const t of addedTextures) log('info', `[Recursos] Textura importada: ${t}.`);
    for (const a of addedAudios) log('info', `[Recursos] Audio 3D importado: ${a}.`);
    for (const e of errors) { log('error', `[Recursos] ${e}.`); pushToast(`No se pudo importar ${e}`, 'error'); }
    if (addedModels.length + addedTextures.length + addedAudios.length > 0) {
      pushToast(`${addedModels.length + addedTextures.length + addedAudios.length} recurso(s) importado(s)`, 'success');
    }
  }, [commitDoc, log, pushToast, setActiveMaterial]);

  /* ---------------- selección / escena ---------------- */
  const addPrimitive = useCallback((prim: Exclude<PrimitiveType, 'model'>) => {
    if (simRef.current) { pushToast('Detén la simulación física antes de añadir objetos', 'warn'); return; }
    const cur = docRef.current;
    let materials = cur.materials;
    let matId = activeMaterialIdRef.current && materials.some((m) => m.id === activeMaterialIdRef.current)
      ? activeMaterialIdRef.current
      : materials[0]?.id;
    if (!matId) {
      const m = createDefaultMaterial(uid('mat'), uniqueMaterialName(materials));
      materials = [...materials, m];
      matId = m.id;
    }
    const node = createPrimitiveNode(cur.nodes, prim, matId);
    const b = localBounds(node);
    if (b) node.position = { x: 0, y: q4(-b.min.y), z: 0 };
    commitDoc({ ...cur, materials, nodes: [...cur.nodes, node] }, { force: true });
    setActiveMaterial(matId);
    setSelectedId(node.id);
    log('info', `[Escena] Añadido «${node.name}» · ${PRIMITIVE_LABEL[prim]} · ${(node.vertices ?? 0).toLocaleString('es')} vért · ${(node.polygons ?? 0).toLocaleString('es')} tri.`);
  }, [commitDoc, log, pushToast, setActiveMaterial]);

  const addEntity = useCallback((kind: 'camera' | 'light' | 'group', lightType?: LightType) => {
    if (simRef.current) { pushToast('Detén la simulación física antes de añadir objetos', 'warn'); return; }
    const cur = docRef.current;
    const node = kind === 'camera' ? createCameraNode(cur.nodes) : kind === 'light' ? createLightNode(cur.nodes, lightType ?? 'directional') : createGroupNode(cur.nodes);
    commitDoc({ ...cur, nodes: [...cur.nodes, node] }, { force: true });
    setSelectedId(node.id);
    const desc = kind === 'camera' ? 'Cámara' : kind === 'light' ? `Luz ${LIGHT_LABEL[node.lightType ?? 'directional'].toLowerCase()}` : 'Grupo';
    log('info', `[Escena] Añadido «${node.name}» (${desc}).`);
  }, [commitDoc, log, pushToast]);

  const toggleVisible = useCallback((id: string) => {
    commitDoc((prev) => ({ ...prev, nodes: prev.nodes.map((n) => (n.id === id ? { ...n, visible: !n.visible } : n)) }));
  }, [commitDoc]);

  const toggleLock = useCallback((id: string) => {
    commitDoc((prev) => ({ ...prev, nodes: prev.nodes.map((n) => (n.id === id ? { ...n, locked: !n.locked } : n)) }));
  }, [commitDoc]);

  const reparent = useCallback((id: string, parentId: string | null) => {
    if (simRef.current) { pushToast('Detén la simulación física antes de cambiar la jerarquía', 'warn'); return; }
    const cur = docRef.current;
    const node = cur.nodes.find((n) => n.id === id);
    if (!node) return;
    if (node.locked) { pushToast('El objeto está bloqueado', 'warn'); return; }
    const nodes = reparentNode(cur.nodes, id, parentId);
    if (!nodes) return;
    commitDoc({ ...cur, nodes });
    const parentName = parentId ? cur.nodes.find((n) => n.id === parentId)?.name : null;
    log('info', `[Jerarquía] «${node.name}» → ${parentId ? `«${parentName ?? '?'}»` : 'raíz de la escena'}.`);
  }, [commitDoc, log, pushToast]);

  const patchNode = useCallback((id: string, patch: Partial<SceneNode>, opts: { coalesce?: boolean } = {}) => {
    const key = opts.coalesce ? `node:${id}:${Object.keys(patch).sort().join(',')}` : undefined;
    commitDoc((prev) => {
      const target = prev.nodes.find((n) => n.id === id);
      if (!target) return prev;
      const isTransform = 'position' in patch || 'rotation' in patch || 'scale' in patch || 'parentId' in patch;
      if (target.locked && isTransform) return prev;
      if (simRef.current && Object.keys(patch).some((k) => PHYSICS_KEYS.includes(k))) return prev;
      if (patch.name !== undefined) {
        const clean = patch.name.trim();
        if (clean !== '' && prev.nodes.some((n) => n.id !== id && n.name === clean)) return prev;
      }
      return { ...prev, nodes: prev.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
    }, { key });
  }, [commitDoc]);

  const changeUiMode = useCallback((mode: UiMode) => {
    setUiMode(mode);
    try { window.localStorage.setItem(UI_MODE_STORAGE_KEY, mode); } catch { /* ignore */ }
    if (mode === 'detailed') setShowStats(true);
    if (mode === 'easy') {
      setWorkspace('Escena');
      setPanels((p) => ({ ...p, right: true, left: isMobile ? false : p.left }));
    }
    log('info', `[Config] Modo de interfaz: ${mode === 'easy' ? 'Fácil' : mode === 'detailed' ? 'Detallado' : 'Medio'}.`);
  }, [isMobile, log]);

  const clearPaintedZones = useCallback((id: string) => {
    patchNode(id, { paintedZones: [], vertexPaint: undefined });
    log('info', '[Físicas] Marcas pintadas (3D y por vértice) eliminadas.');
  }, [patchNode, log]);

  const undoPaintStroke = useCallback(() => {
    const res = viewportRef.current?.undoPaintStroke();
    if (!res) { pushToast('No hay trazos de pintura que deshacer', 'default'); return; }
    commitDoc((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === res.nodeId ? { ...n, vertexPaint: res.vertexPaint } : n)),
    }), { force: true });
    pushToast('Trazo de pintura deshecho', 'default');
  }, [commitDoc, pushToast]);

  const addCustomRole = useCallback((role: string) => {
    const clean = role.trim();
    if (!clean) return;
    commitDoc((prev) => {
      const existing = prev.customRoles ?? [];
      if (existing.includes(clean)) return prev;
      return { ...prev, customRoles: [...existing, clean] };
    }, { force: true });
    log('info', `[Roles] Nuevo rol creado: «${clean}».`);
    pushToast(`Rol creado: ${clean}`, 'success');
  }, [commitDoc, log, pushToast]);

  const useCommunityItem = useCallback(async (item: CommunityItem) => {
    if (blockedBySim()) return;
    try {
      if (item.category === 'atmosfera' && item.payload?.world) {
        commitDoc((prev) => ({
          ...prev,
          world: normalizeWorldSettings(item.payload!.world),
          ...(item.payload!.render ? { render: { ...(prev.render ?? DEFAULT_RENDER_SETTINGS), ...item.payload!.render } } : {}),
        }), { force: true });
        pushToast(`Atmósfera aplicada: ${item.name}`, 'success');
        return;
      }
      if (item.category === 'materiales' && item.payload?.material) {
        const cur = docRef.current;
        const m: MaterialDef = { ...item.payload.material, id: uid('mat'), name: uniqueMaterialName(cur.materials, item.name) };
        commitDoc({ ...cur, materials: [...cur.materials, m] }, { force: true });
        setActiveMaterial(m.id);
        pushToast(`Material añadido: ${m.name}`, 'success');
        return;
      }
      if (item.category === 'herramientas' && item.payload?.scriptCode) {
        const id = selectedIdRef.current;
        if (!id) { pushToast('Selecciona un objeto para aplicar esta herramienta/script', 'warn'); return; }
        patchNode(id, { scriptEnabled: true, scriptCode: item.payload.scriptCode });
        pushToast(`Script aplicado: ${item.name}`, 'success');
        return;
      }
      if (item.data && (item.ext === 'tromar' || (item.category === 'escenarios' && item.ext === 'json'))) {
        const loaded = parseProject(new TextDecoder().decode(item.data));
        docRef.current = loaded;
        setDoc(loaded);
        setSelectedId('');
        setActiveMaterial(loaded.materials[0]?.id ?? null);
        setDirty(true);
        pushToast(`Escenario cargado: ${item.name}`, 'success');
        return;
      }
      if (item.data && isModelExt(item.ext)) {
        const parsed = await parseModelBytes(item.data, item.ext);
        const cur = docRef.current;
        const res: ResourceItem = {
          id: uid('res'),
          name: uniqueResourceName(cur.resources, `${item.name}.${item.ext}`),
          category: 'Modelos',
          ext: item.ext,
          bytes: item.data.byteLength,
          mime: mimeForExt(item.ext),
          data: item.data,
          meta: parsed.meta,
        };
        const node = createModelNode(cur.nodes, res);
        commitDoc({ ...cur, resources: [...cur.resources, res], nodes: [...cur.nodes, node] }, { force: true });
        setSelectedId(node.id);
        pushToast(`Modelo añadido: ${item.name}`, 'success');
        return;
      }
      if (item.data && isTextureExt(item.ext)) {
        const dim = await textureDimensions(item.data, mimeForExt(item.ext));
        const cur = docRef.current;
        const res: ResourceItem = {
          id: uid('res'),
          name: uniqueResourceName(cur.resources, `${item.name}.${item.ext}`),
          category: 'Texturas',
          ext: item.ext,
          bytes: item.data.byteLength,
          mime: mimeForExt(item.ext),
          data: item.data,
          meta: { vertices: 0, polygons: 0, width: dim.width, height: dim.height },
        };
        commitDoc({ ...cur, resources: [...cur.resources, res] }, { force: true });
        pushToast(`Textura añadida a Recursos: ${item.name}`, 'success');
        return;
      }
      pushToast('Elemento guardado en biblioteca', 'default');
    } catch (err) {
      pushToast(errorMessage(err, 'No se pudo aplicar el elemento de comunidad.'), 'error');
    }
  }, [blockedBySim, commitDoc, patchNode, pushToast, setActiveMaterial]);

  /* ---------------- editor detallado por piezas (doble clic) ---------------- */
  const openNodeDetail = useCallback((id: string) => {
    if (!id || !docRef.current.nodes.some((n) => n.id === id)) return;
    selectNode(id);
    setDetailTarget({ type: 'node', id });
  }, [selectNode]);

  const openResourceDetail = useCallback((id: string) => {
    if (!docRef.current.resources.some((r) => r.id === id)) return;
    setDetailTarget({ type: 'resource', id });
  }, []);

  /* Sincronizar opciones de pintura 3D, escultura, Edit Mode y Toolbox con el motor WebGL */
  useEffect(() => {
    viewportRef.current?.setPaintOptions({
      layer: paintLayer,
      radius: paintRadius,
      erase: paintErase,
      bounce: paintBounce,
      friction: paintFriction,
    });
  }, [paintLayer, paintRadius, paintErase, paintBounce, paintFriction]);

  useEffect(() => {
    viewportRef.current?.setEditSubMode(editSubMode);
  }, [editSubMode]);

  /* Pintar / unir / subir pasto realista directamente sobre terrenos y montañas */
  useEffect(() => {
    if (grassPaintMode === 'none') {
      viewportRef.current?.setGrassPaintMode('none', null);
      return;
    }
    setPaintPhysicsMode(false);
    setSculptBrush('none');
    viewportRef.current?.setGrassPaintMode(grassPaintMode, (mode, worldPos) => {
      commitDoc((prev) => {
        let targetGrass = prev.nodes.find((n) => n.id === selectedIdRef.current && n.primitive === 'grass')
          ?? prev.nodes.find((n) => n.primitive === 'grass');
        let nodes = prev.nodes;
        let materials = prev.materials;
        if (!targetGrass) {
          if (mode === 'erase') return prev;
          let gMat = materials.find((m) => m.name === 'Pasto_Realista');
          if (!gMat) {
            gMat = { ...createDefaultMaterial(uid('mat'), 'Pasto_Realista'), color: '#64ad40', roughness: 0.88, metalness: 0 };
            materials = [...materials, gMat];
          }
          targetGrass = createPrimitiveNode(nodes, 'grass', gMat.id);
          targetGrass.name = uniqueNodeName(nodes, 'Pasto pintado');
          targetGrass.position = { x: 0, y: 0, z: 0 };
          targetGrass.scatterItems = [];
          nodes = [...nodes, targetGrass];
        }
        const ox = targetGrass.position.x, oy = targetGrass.position.y, oz = targetGrass.position.z;
        const lx = worldPos.x - ox, ly = worldPos.y - oy, lz = worldPos.z - oz;
        const curItems = [...(targetGrass.scatterItems ?? [])];
        if (mode === 'add') {
          for (let i = 0; i < 24; i++) {
            const ang = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * 2.2;
            const ix = lx + Math.cos(ang) * r;
            const iz = lz + Math.sin(ang) * r;
            curItems.push({
              x: Math.round(ix * 1000) / 1000,
              y: Math.round(ly * 1000) / 1000,
              z: Math.round(iz * 1000) / 1000,
              ry: Math.round(Math.random() * 628) / 100,
              s: Math.round((0.75 + Math.random() * 0.65) * 100) / 100,
              tilt: Math.round((Math.random() - 0.5) * 26) / 100,
              hue: Math.round((Math.random() - 0.5) * 14) / 100,
            });
          }
          if (curItems.length > 4500) curItems.splice(0, curItems.length - 4500);
        } else if (mode === 'raise') {
          for (let i = 0; i < curItems.length; i++) {
            const it = curItems[i];
            if (Math.hypot(it.x - lx, it.z - lz) <= 3.0) {
              curItems[i] = { ...it, s: Math.min(2.6, Math.round((it.s + 0.16) * 100) / 100), y: Math.round((it.y + 0.08) * 1000) / 1000 };
            }
          }
        } else if (mode === 'erase') {
          const kept = curItems.filter((it) => Math.hypot(it.x - lx, it.z - lz) > 2.5);
          curItems.length = 0;
          curItems.push(...kept);
        }
        const gId = targetGrass.id;
        return {
          ...prev,
          materials,
          nodes: nodes.map((n) => (n.id === gId ? { ...n, scatterItems: curItems } : n)),
        };
      }, { key: `grass:${grassPaintMode}` });
    });
    return () => { viewportRef.current?.setGrassPaintMode('none', null); };
  }, [grassPaintMode, commitDoc]);

  useEffect(() => {
    if (!paintPhysicsMode) {
      viewportRef.current?.setPaintMode(false, null);
      return;
    }
    setSculptBrush('none');
    setToolboxItemId(null);
    viewportRef.current?.setPaintMode(true, (nodeId, hit) => {
      const layer = paintLayer;
      const zone: PaintedZone = {
        x: q4(hit.x), y: q4(hit.y), z: q4(hit.z),
        nx: q4(hit.nx), ny: q4(hit.ny), nz: q4(hit.nz),
        r: q4(hit.r),
        layer,
        ...(layer !== 'collision' ? { bounce: q4(paintBounce), friction: q4(paintFriction) } : {}),
      };
      commitDoc((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          if (paintErase) {
            const kept = (n.paintedZones ?? []).filter((z) => Math.hypot(z.x - hit.x, z.y - hit.y, z.z - hit.z) > Math.max(0.2, hit.r * 1.35));
            return {
              ...n,
              paintedZones: kept.length ? kept : undefined,
              vertexPaint: hit.vertexPaint,
            };
          }
          const zones = [...(n.paintedZones ?? []), zone];
          return {
            ...n,
            physicsEnabled: layer === 'collision' ? n.physicsEnabled : true,
            collisionShape: n.primitive === 'model' ? 'Malla (trimesh)' : n.collisionShape,
            paintedZones: zones.length > 300 ? zones.slice(zones.length - 300) : zones,
            ...(hit.vertexPaint !== undefined ? { vertexPaint: hit.vertexPaint } : {}),
          };
        }),
      }), { key: `paint:${nodeId}` });
    });
    return () => { viewportRef.current?.setPaintMode(false, null); };
  }, [paintPhysicsMode, paintLayer, paintBounce, paintFriction, paintErase, commitDoc]);

  /* Escultura 3D en vivo: guarda la geometría esculpida como GLB dentro del borrador único */
  const handleSculptCommit = useCallback(async (nodeId: string, geo: THREE.BufferGeometry) => {
    const cur = docRef.current;
    const target = cur.nodes.find((n) => n.id === nodeId);
    if (!target) { geo.dispose(); return; }
    try {
      const matColor = cur.materials.find((m) => m.id === target.materialId)?.color ?? '#a7b0c0';
      const { bytes, meta } = await geometryToGlbBytes(geo, target.name, matColor);
      geo.dispose();
      const resName = uniqueResourceName(cur.resources, `${sanitizeFileName(target.name, 'escultura')}_sculpt.glb`);
      const newRes: ResourceItem = {
        id: uid('res'), name: resName, category: 'Modelos', ext: 'glb',
        bytes: bytes.byteLength, mime: mimeForExt('glb'), data: bytes, meta,
      };
      commitDoc((prev) => ({
        ...prev,
        resources: [...prev.resources, newRes],
        nodes: prev.nodes.map((n) => (n.id === nodeId
          ? { ...n, primitive: 'model', modelResourceId: newRes.id, params: undefined, vertices: meta.vertices, polygons: meta.polygons, uvs: meta.uvs }
          : n)),
      }), { force: true });
      log('info', `[Escultura] «${target.name}» esculpido y guardado en el proyecto (${meta.polygons.toLocaleString('es')} tri).`);
    } catch (err) {
      geo.dispose();
      pushToast(errorMessage(err, 'No se pudo guardar la escultura.'), 'error');
    }
  }, [commitDoc, log, pushToast]);

  useEffect(() => {
    if (sculptBrush === 'none' || !selectedId) {
      viewportRef.current?.setSculptMode(null, null);
      return;
    }
    setPaintPhysicsMode(false);
    setToolboxItemId(null);
    viewportRef.current?.setSculptMode(
      { brush: sculptBrush, radius: sculptRadius, strength: sculptStrength, symmetryX: sculptSymmetryX, targetId: selectedId },
      (nodeId, geo) => { void handleSculptCommit(nodeId, geo); },
    );
    return () => { viewportRef.current?.setSculptMode(null, null); };
  }, [sculptBrush, sculptRadius, sculptStrength, sculptSymmetryX, selectedId, handleSculptCommit]);

  /* Caja de herramientas tipo Roblox (colocar / scatter / borrar sobre el terreno) */
  const placeToolboxItemAt = useCallback((item: ToolboxItemDef, worldPos: { x: number; y: number; z: number }) => {
    const cur = docRef.current;
    let materials = cur.materials;
    const matName = `TB_${item.id}`;
    let mat = materials.find((m) => m.name === matName);
    if (!mat) {
      mat = {
        ...createDefaultMaterial(uid('mat'), matName),
        color: item.color,
        roughness: item.roughness ?? 0.8,
        metalness: item.metalness ?? 0.05,
        opacity: item.opacity ?? 1,
      };
      materials = [...materials, mat];
    }
    const terrain = cur.nodes.find((n) => n.primitive === 'terrain' && n.visible);
    const heightAt = (wx: number, wz: number) =>
      terrain ? terrain.position.y + sampleTerrainHeight(wx - terrain.position.x, wz - terrain.position.z, terrain.params) : worldPos.y;

    const created: SceneNode[] = [];
    const acc = [...cur.nodes];
    if (toolboxBrushMode === 'scatter' && item.scatterable) {
      const count = Math.max(1, Math.min(8, scatterDensity));
      const [sMin, sMax] = item.scatterScale ?? [0.8, 1.3];
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * scatterRadius;
        const px = worldPos.x + Math.cos(ang) * rr;
        const pz = worldPos.z + Math.sin(ang) * rr;
        const py = heightAt(px, pz);
        const s = sMin + Math.random() * (sMax - sMin);
        const ry = Math.random() * 360;
        const node = buildToolboxNode(acc, item, { x: px, y: py, z: pz }, mat.id, Math.round(s * 100) / 100, ry);
        acc.push(node);
        created.push(node);
      }
    } else {
      const py = item.primitive === 'terrain' ? 0 : heightAt(worldPos.x, worldPos.z);
      const node = buildToolboxNode(acc, item, { x: worldPos.x, y: py, z: worldPos.z }, mat.id, 1, 0);
      acc.push(node);
      created.push(node);
    }

    commitDoc({ ...cur, materials, nodes: acc }, { force: true });
    if (created[0]) setSelectedId(created[0].id);
    log('info', `[Toolbox] Colocado ${created.length}× «${item.label}» en el escenario.`);
  }, [toolboxBrushMode, scatterDensity, scatterRadius, commitDoc, log]);

  useEffect(() => {
    const activeItem = toolboxItemId ? TOOLBOX_ITEMS.find((it) => it.id === toolboxItemId) ?? null : null;
    if (workspace !== 'Toolbox' || (!activeItem && toolboxBrushMode !== 'erase')) {
      viewportRef.current?.setToolboxPlaceMode(null);
      return;
    }
    setPaintPhysicsMode(false);
    setSculptBrush('none');
    viewportRef.current?.setToolboxPlaceMode((worldPos) => {
      if (toolboxBrushMode === 'erase') {
        const cur = docRef.current;
        const kept = cur.nodes.filter((n) => {
          if (n.primitive === 'terrain') return true;
          const d = Math.hypot(n.position.x - worldPos.x, n.position.z - worldPos.z);
          return d > scatterRadius || (n.tag !== 'Entorno' && n.tag !== 'Arquitectura' && n.tag !== 'Spawn');
        });
        if (kept.length !== cur.nodes.length) {
          commitDoc({ ...cur, nodes: kept }, { force: true });
          log('info', `[Toolbox] Borrado(s) ${cur.nodes.length - kept.length} prop(s) cercanos.`);
        }
        return;
      }
      if (activeItem) placeToolboxItemAt(activeItem, worldPos);
    });
    return () => { viewportRef.current?.setToolboxPlaceMode(null); };
  }, [workspace, toolboxItemId, toolboxBrushMode, scatterRadius, placeToolboxItemAt, commitDoc, log]);

  /* Operaciones reales estilo Blender (weld, dissolve, bevel, subdivide, smooth, autosmooth, mirror, pivot, merge) */
  const handleRunMeshOp = useCallback(async (op: MeshOpId, param?: number) => {
    if (blockedBySim()) return;
    const cur = docRef.current;
    if (op === 'mergeAll') {
      const targets = cur.nodes.filter((n) => n.kind === 'mesh' && n.visible && n.primitive !== 'grass' && n.primitive !== 'spawn' && n.primitive !== 'water' && n.primitive !== 'model');
      if (targets.length < 2) { pushToast('Se necesitan al menos 2 mallas visibles para unir', 'warn'); return; }
      const geos: THREE.BufferGeometry[] = [];
      for (const n of targets) {
        const g = buildGeometry(n);
        if (!g) continue;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(n.position.x, n.position.y, n.position.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(n.rotation.x * Math.PI / 180, n.rotation.y * Math.PI / 180, n.rotation.z * Math.PI / 180, 'XYZ')),
          new THREE.Vector3(n.scale.x || 1, n.scale.y || 1, n.scale.z || 1),
        );
        g.applyMatrix4(m);
        geos.push(g);
      }
      try {
        const merged = mergeWorldGeometries(geos);
        geos.forEach((g) => g.dispose());
        const { bytes, meta } = await geometryToGlbBytes(merged, 'Malla_Unida', '#a7b0c0');
        merged.dispose();
        const resName = uniqueResourceName(cur.resources, 'Malla_Unida.glb');
        const newRes: ResourceItem = { id: uid('res'), name: resName, category: 'Modelos', ext: 'glb', bytes: bytes.byteLength, mime: mimeForExt('glb'), data: bytes, meta };
        const removeIds = new Set(targets.map((t) => t.id));
        const mergedNode = createModelNode(cur.nodes.filter((n) => !removeIds.has(n.id)), newRes);
        mergedNode.name = uniqueNodeName(cur.nodes.filter((n) => !removeIds.has(n.id)), 'Malla_Unida');
        commitDoc({ ...cur, resources: [...cur.resources, newRes], nodes: [...cur.nodes.filter((n) => !removeIds.has(n.id)), mergedNode] }, { force: true });
        setSelectedId(mergedNode.id);
        pushToast(`Unidas ${targets.length} mallas en 1 objeto`, 'success');
      } catch (err) {
        geos.forEach((g) => g.dispose());
        pushToast(errorMessage(err, 'No se pudieron unir las mallas.'), 'error');
      }
      return;
    }

    const id = selectedIdRef.current;
    const target = cur.nodes.find((n) => n.id === id);
    if (!target || target.kind !== 'mesh') return;

    if (op === 'pivotGround') {
      const b = localBounds(target);
      if (b) {
        patchNode(target.id, { position: { ...target.position, y: q4(-b.min.y * target.scale.y) } });
        pushToast(`«${target.name}» apoyado en el suelo`, 'success');
      }
      return;
    }

    let sourceGeo: THREE.BufferGeometry | null = viewportRef.current?.extractNodeGeometry(id) ?? buildGeometry(target);
    if (!sourceGeo && target.primitive === 'model' && target.modelResourceId) {
      const res = cur.resources.find((r) => r.id === target.modelResourceId);
      if (res) {
        const parsed = await parseModelBytes(res.data, res.ext);
        const parts: THREE.BufferGeometry[] = [];
        parsed.object.updateMatrixWorld(true);
        parsed.object.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh && m.geometry) {
            const g = m.geometry.clone();
            g.applyMatrix4(m.matrixWorld);
            parts.push(g);
          }
        });
        if (parts.length) {
          sourceGeo = mergeWorldGeometries(parts);
          parts.forEach((g) => g.dispose());
        }
      }
    }
    if (!sourceGeo) { pushToast('No se pudo extraer la geometría de este objeto', 'warn'); return; }

    try {
      let result: THREE.BufferGeometry;
      switch (op) {
        case 'weld': result = weldVertices(sourceGeo, param ?? 0.008); break;
        case 'dissolve': result = dissolveEdges(sourceGeo, param ?? 0.03); break;
        case 'bevel': result = bevelChamferGeometry(sourceGeo, param ?? 0.08); break;
        case 'subdivide': result = subdivideGeometry(sourceGeo, param ?? 0.25); break;
        case 'smooth': result = laplacianSmoothGeometry(sourceGeo, param ?? 0.35, 2); break;
        case 'autosmooth': result = autoSmoothNormals(sourceGeo, param ?? 42); break;
        case 'mirrorX': result = mirrorGeometry(sourceGeo, 'x', true); break;
        case 'mirrorY': result = mirrorGeometry(sourceGeo, 'y', true); break;
        default: result = sourceGeo.clone();
      }
      sourceGeo.dispose();
      const matColor = cur.materials.find((m) => m.id === target.materialId)?.color ?? '#a7b0c0';
      const { bytes, meta } = await geometryToGlbBytes(result, target.name, matColor);
      result.dispose();
      const resName = uniqueResourceName(cur.resources, `${sanitizeFileName(target.name, 'malla')}_${op}.glb`);
      const newRes: ResourceItem = {
        id: uid('res'), name: resName, category: 'Modelos', ext: 'glb',
        bytes: bytes.byteLength, mime: mimeForExt('glb'), data: bytes, meta,
      };
      commitDoc((prev) => ({
        ...prev,
        resources: [...prev.resources, newRes],
        nodes: prev.nodes.map((n) => (n.id === id
          ? { ...n, primitive: 'model', modelResourceId: newRes.id, params: undefined, vertices: meta.vertices, polygons: meta.polygons, uvs: meta.uvs }
          : n)),
      }), { force: true });
      log('info', `[Modelado] ${op} aplicado a «${target.name}» → ${meta.vertices.toLocaleString('es')} vért · ${meta.polygons.toLocaleString('es')} tri.`);
      pushToast(`Operación «${op}» aplicada (${meta.polygons.toLocaleString('es')} tri)`, 'success');
    } catch (err) {
      sourceGeo.dispose();
      const msg = errorMessage(err, 'No se pudo completar la operación de malla.');
      log('error', `[Modelado] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [blockedBySim, commitDoc, log, patchNode, pushToast]);

  /* Auto-rig SkinnedMesh real (12 huesos + pesos automáticos + SkeletonHelper) */
  const handleToggleAutoRig = useCallback(async (nodeId: string, enabled: boolean) => {
    if (blockedBySim()) return;
    const cur = docRef.current;
    const target = cur.nodes.find((n) => n.id === nodeId);
    if (!target || target.kind !== 'mesh') return;
    if (!enabled) {
      patchNode(nodeId, { autoRig: undefined });
      log('info', `[Huesos] Auto-rig desactivado en «${target.name}».`);
      return;
    }
    try {
      let spec;
      if (target.primitive === 'model' && target.modelResourceId) {
        const res = cur.resources.find((r) => r.id === target.modelResourceId);
        if (!res) throw new Error('Recurso no encontrado.');
        const cached = viewportRef.current?.getCachedModel(res.id, res.data.byteLength);
        const obj = cached ?? (await parseModelBytes(res.data, res.ext)).object;
        spec = buildAutoRigSpecFromObject(obj);
      } else {
        const geo = buildGeometry(target);
        if (!geo) throw new Error('Geometría no válida.');
        const m = new THREE.Mesh(geo);
        spec = buildAutoRigSpecFromObject(m);
        geo.dispose();
      }
      patchNode(nodeId, { autoRig: spec });
      log('info', `[Huesos] Auto-rig SkinnedMesh real activado en «${target.name}» (12 huesos con pesos automáticos).`);
      pushToast('Auto-rig real activado con huesos visibles', 'success');
    } catch (err) {
      pushToast(errorMessage(err, 'No se pudo generar el auto-rig.'), 'error');
    }
  }, [blockedBySim, log, patchNode, pushToast]);

  const setGeometryParams = useCallback((id: string, patch: Record<string, number>) => {
    if (simRef.current) return;
    commitDoc((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id && n.kind === 'mesh' && n.primitive !== 'model' ? withGeometryParams(n, patch) : n)),
    }), { key: `geo:${id}:${Object.keys(patch).sort().join(',')}` });
  }, [commitDoc]);

  /* ---------------- transformaciones (gizmo + inspector) ---------------- */
  const onTransformStart = useCallback(() => {
    setPlaying(false);
    dragStartDocRef.current = docRef.current;
  }, []);

  const onTransformChange = useCallback((id: string, tr: TransformState) => {
    if (dragStartDocRef.current) {
      pushHistorySnapshot(dragStartDocRef.current);
      dragStartDocRef.current = null;
    }
    commitDoc((prev) => applyTransformToDoc(prev, id, tr, playheadRef.current), { record: false });
  }, [commitDoc, pushHistorySnapshot]);

  const onTransformEnd = useCallback((id: string) => {
    dragStartDocRef.current = null;
    setDirty(true);
    const cur = docRef.current;
    const node = cur.nodes.find((n) => n.id === id);
    if (node && cur.keyframes.some((k) => k.nodeId === id)) {
      log('info', `[Animación] Clave de «${node.name}» actualizada en ${playheadRef.current.toFixed(2)} s.`);
    }
  }, [log]);

  const handleInspectorTransform = useCallback((tr: TransformState) => {
    const cur = docRef.current;
    const id = selectedIdRef.current;
    if (!id) return;
    const target = cur.nodes.find((n) => n.id === id);
    if (!target || target.locked || simRef.current) return;
    const local = spaceRef.current === 'Mundo' ? localPoseFromWorld(cur.nodes, id, tr) : tr;
    commitDoc((prev) => applyTransformToDoc(prev, id, local, playheadRef.current), { key: `tr:${id}` });
  }, [commitDoc]);

  const toggleSpace = useCallback(() => setSpace((s) => (s === 'Local' ? 'Mundo' : 'Local')), []);

  /* ---------------- edición: portapapeles, duplicar, eliminar, renombrar ---------------- */
  const copySelected = useCallback(() => {
    const cur = docRef.current;
    const id = selectedIdRef.current;
    if (!id) return;
    const payload = makeClipboard(cur, id);
    if (!payload) return;
    clipboardRef.current = payload;
    setCanPaste(true);
    log('info', `[Editar] Copiado «${payload.nodes[0].name}» (${payload.nodes.length} nodo(s)) al portapapeles interno.`);
  }, [log]);

  const deleteNodeById = useCallback((id: string) => {
    if (simRef.current) { pushToast('Detén la simulación física antes de eliminar objetos', 'warn'); return; }
    const cur = docRef.current;
    const node = cur.nodes.find((n) => n.id === id);
    if (!node) return;
    if (node.locked) { pushToast('El objeto está bloqueado; desbloquéalo en la Jerarquía', 'warn'); return; }
    const parentId = node.parentId;
    const { doc: next, removedIds: removed } = deleteSubtrees(cur, [id]);
    if (next === cur) return;
    commitDoc(next, { force: true });
    if (selectedIdRef.current && removed.has(selectedIdRef.current)) {
      setSelectedId(parentId && next.nodes.some((n) => n.id === parentId) ? parentId : '');
    }
    if (renamingIdRef.current && removed.has(renamingIdRef.current)) setRenamingId(null);
    log('info', `[Editar] Eliminado «${node.name}» (${removed.size} nodo(s)).`);
  }, [commitDoc, log, pushToast]);

  const deleteSelected = useCallback(() => {
    const id = selectedIdRef.current;
    if (id) deleteNodeById(id);
  }, [deleteNodeById]);

  const clearScene = useCallback(() => {
    if (simRef.current) { pushToast('Detén la simulación física antes de vaciar la escena', 'warn'); return; }
    const cur = docRef.current;
    if (!cur.nodes.length) return;
    const count = cur.nodes.length;
    setPlaying(false);
    playingRef.current = false;
    commitDoc({ ...cur, nodes: [], keyframes: [] }, { force: true });
    setSelectedId('');
    setRenamingId(null);
    log('info', `[Escena] Escena vaciada (${count} objeto(s) eliminados; puedes deshacer con Ctrl+Z).`);
    pushToast('Escena vaciada (Ctrl+Z para deshacer)', 'default');
  }, [commitDoc, log, pushToast]);

  const updateRenderSettings = useCallback((patch: Partial<RenderSettings>) => {
    commitDoc((prev) => ({
      ...prev,
      render: { ...(prev.render ?? DEFAULT_RENDER_SETTINGS), ...patch },
    }), { key: `render:${Object.keys(patch).sort().join(',')}` });
  }, [commitDoc]);

  const resetRenderSettings = useCallback(() => {
    commitDoc((prev) => ({
      ...prev,
      render: { ...DEFAULT_RENDER_SETTINGS },
    }), { force: true });
    log('info', '[Render] Ajustes de render y entorno restablecidos.');
    pushToast('Ajustes de render restablecidos', 'success');
  }, [commitDoc, log, pushToast]);

  const applyRecommendedRender = useCallback(() => {
    const profile = viewportRef.current?.getDeviceProfile() ?? null;
    if (!profile) { pushToast('El viewport no está visible para medir el dispositivo', 'warn'); return; }
    updateRenderSettings(recommendedRenderSettings(profile));
    log('info', `[Rendimiento] Ajustes recomendados aplicados: ${profile.label} (${profile.score}/100 · objetivo ${profile.targetFps} FPS).`);
    pushToast(`Calidad recomendada aplicada: ${profile.label}`, 'success');
  }, [log, pushToast, updateRenderSettings]);

  /* ---------------- mundo: presets de escenario, cielo, nubes y terreno ---------------- */
  const currentWorld = doc.world ?? DEFAULT_WORLD_SETTINGS;

  const updateWorld = useCallback((patch: Partial<WorldSettings>) => {
    commitDoc((prev) => ({
      ...prev,
      world: normalizeWorldSettings({ ...(prev.world ?? DEFAULT_WORLD_SETTINGS), ...patch }),
    }), { key: `world:${Object.keys(patch).sort().join(',')}` });
  }, [commitDoc]);

  const applySky = useCallback((id: SkyPresetId) => {
    commitDoc((prev) => ({ ...prev, world: applySkyPreset(prev.world ?? DEFAULT_WORLD_SETTINGS, id) }), { key: `sky:${id}` });
  }, [commitDoc]);

  const applyClouds = useCallback((id: CloudPresetId) => {
    commitDoc((prev) => ({ ...prev, world: applyCloudPreset(prev.world ?? DEFAULT_WORLD_SETTINGS, id) }), { key: `clouds:${id}` });
  }, [commitDoc]);

  const applyWorldPreset = useCallback((id: WorldPresetId) => {
    if (blockedBySim()) return;
    const cur = docRef.current;
    const res: WorldBuildResult = buildWorldPreset(id, cur);
    const merged = withWorldResult(cur, res);
    commitDoc({
      ...merged,
      world: res.world,
      render: { ...(cur.render ?? DEFAULT_RENDER_SETTINGS), ...res.render },
    }, { force: true });
    if (res.terrainNodeId) setSelectedId(res.terrainNodeId);
    if (!activeMaterialIdRef.current && merged.materials.length) setActiveMaterial(merged.materials[0].id);
    viewportRef.current?.resetCamera();
    log('info', `[Mundo] ${res.message}`);
    pushToast(res.terrainId ? `Mundo aplicado: ${terrainPresetLabel(res.terrainId)}` : 'Entorno de estudio restablecido', 'success');
  }, [blockedBySim, commitDoc, log, pushToast, setActiveMaterial]);

  const applyTerrainPreset = useCallback((id: TerrainPresetId) => {
    if (blockedBySim()) return;
    const cur = docRef.current;
    const res: TerrainBuildResult = buildTerrainPreset(id, cur);
    commitDoc(withWorldResult(cur, res), { force: true });
    if (res.terrainNodeId) setSelectedId(res.terrainNodeId);
    viewportRef.current?.resetCamera();
    log('info', `[Mundo] ${res.message}.`);
    pushToast(`Terreno aplicado: ${terrainPresetLabel(id)}`, 'success');
  }, [blockedBySim, commitDoc, log, pushToast]);

  const analyzeNode = useCallback(async (id: string): Promise<ModelDiagnostics | null> => {
    const cur = docRef.current;
    const node = cur.nodes.find((n) => n.id === id);
    if (!node || node.kind !== 'mesh') return null;
    try {
      let obj: THREE.Object3D;
      const disposeAfter: THREE.BufferGeometry[] = [];
      if (node.primitive === 'model') {
        const res = node.modelResourceId ? cur.resources.find((r) => r.id === node.modelResourceId && r.category === 'Modelos') : null;
        if (!res) throw new Error('Recurso de modelo no encontrado.');
        const parsed = await parseModelBytes(res.data, res.ext);
        obj = parsed.object;
      } else {
        const geo = buildGeometry(node);
        if (!geo) throw new Error('No se pudo construir la geometría.');
        disposeAfter.push(geo);
        obj = new THREE.Mesh(geo);
      }
      obj.scale.set(node.scale.x || 1, node.scale.y || 1, node.scale.z || 1);
      const diag = analyzeObject3D(obj);
      disposeAfter.forEach((g) => g.dispose());
      log('info', `[Análisis] «${node.name}»: ${diag.vertices.toLocaleString('es')} vért · ${diag.triangles.toLocaleString('es')} tri · ${diag.size.x}×${diag.size.y}×${diag.size.z} m · ${diag.bones} hueso(s) emb. · ${diag.openEdges} bordes abiertos.`);
      return diag;
    } catch (err) {
      const msg = errorMessage(err, 'No se pudo analizar el modelo.');
      log('error', `[Análisis] ${msg}`);
      pushToast(msg, 'error');
      return null;
    }
  }, [log, pushToast]);

  const createBoneRig = useCallback(async (id: string) => {
    if (blockedBySim()) return;
    const diag = await analyzeNode(id);
    if (!diag) return;
    const cur = docRef.current;
    const target = cur.nodes.find((n) => n.id === id);
    if (!target) return;
    const bones = createBoneRigNodes(cur.nodes, target, diag);
    commitDoc({ ...cur, nodes: [...cur.nodes, ...bones] }, { force: true });
    setSelectedId(bones[0].id);
    setPanels((p) => ({ ...p, left: true }));
    setLeftTab('outliner');
    log('info', `[Huesos] Creado rig de ${bones.length} nodos-hueso para «${target.name}».`);
    pushToast(`Rig de ${bones.length} huesos creado en «${target.name}»`, 'success');
  }, [analyzeNode, blockedBySim, commitDoc, log, pushToast]);

  const rebuildMesh = useCallback(async (id: string, ratio: number, smoothNormals: boolean) => {
    if (blockedBySim()) return;
    const cur = docRef.current;
    const target = cur.nodes.find((n) => n.id === id);
    if (!target || target.kind !== 'mesh') return;
    try {
      const resData = target.primitive === 'model' && target.modelResourceId
        ? cur.resources.find((r) => r.id === target.modelResourceId && r.category === 'Modelos') ?? null
        : null;
      const { bytes, meta } = await rebuildNodeToGlb(
        target,
        resData ? { data: resData.data, ext: resData.ext } : null,
        ratio,
        smoothNormals,
      );
      const base = sanitizeFileName(target.name, 'modelo');
      const resName = uniqueResourceName(cur.resources, `${base}_${Math.round(ratio * 100)}pct.glb`);
      const newRes: ResourceItem = {
        id: uid('res'),
        name: resName,
        category: 'Modelos',
        ext: 'glb',
        bytes: bytes.byteLength,
        mime: mimeForExt('glb'),
        data: bytes,
        meta,
      };
      const rebuiltNode: SceneNode = {
        ...target,
        primitive: 'model',
        modelResourceId: newRes.id,
        params: undefined,
        vertices: meta.vertices,
        polygons: meta.polygons,
        uvs: meta.uvs,
      };
      commitDoc({
        ...cur,
        resources: [...cur.resources, newRes],
        nodes: cur.nodes.map((n) => (n.id === id ? rebuiltNode : n)),
      }, { force: true });
      log('info', `[Reconstrucción] «${target.name}» → ${meta.polygons.toLocaleString('es')} tri (${Math.round(ratio * 100)}%, ${smoothNormals ? 'suave' : 'plano'}) guardado en Recursos como «${resName}».`);
      pushToast(`Modelo reconstruido: ${meta.polygons.toLocaleString('es')} triángulos`, 'success');
    } catch (err) {
      const msg = errorMessage(err, 'No se pudo reconstruir la malla.');
      log('error', `[Reconstrucción] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [blockedBySim, commitDoc, log, pushToast]);

  const exportSingle = useCallback(async (id: string, format: 'glb' | 'obj') => {
    try {
      const out = await exportSingleNode(docRef.current, id, format);
      downloadBytes(out.filename, out.bytes, out.mime);
      log('info', `[Exportar] Descargado «${out.filename}» (${formatBytes(out.bytes.byteLength)}).`);
      pushToast(`Descargado: ${out.filename}`, 'success');
    } catch (err) {
      const msg = errorMessage(err, 'No se pudo exportar el objeto.');
      log('error', `[Exportar] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast]);

  const cutSelected = useCallback(() => {
    if (simRef.current) { pushToast('Detén la simulación física antes de cortar objetos', 'warn'); return; }
    const cur = docRef.current;
    const id = selectedIdRef.current;
    if (!id) return;
    const node = cur.nodes.find((n) => n.id === id);
    if (!node) return;
    if (node.locked) { pushToast('El objeto está bloqueado', 'warn'); return; }
    const payload = makeClipboard(cur, id);
    if (!payload) return;
    clipboardRef.current = payload;
    setCanPaste(true);
    const { doc: next, removedIds: removed } = deleteSubtrees(cur, [id]);
    commitDoc(next, { force: true });
    setSelectedId(node.parentId && next.nodes.some((n) => n.id === node.parentId) ? node.parentId : '');
    log('info', `[Editar] Cortado «${node.name}» (${removed.size} nodo(s)) al portapapeles interno.`);
  }, [commitDoc, log, pushToast]);

  const paste = useCallback(() => {
    if (blockedBySim()) return;
    const cur = docRef.current;
    const payload = clipboardRef.current;
    if (!payload) return;
    const selNode = cur.nodes.find((n) => n.id === selectedIdRef.current);
    const parentId = selNode && selNode.kind === 'group' ? selNode.id : null;
    const res = pasteClipboard(cur, payload, parentId, { x: 0.75, y: 0, z: 0.75 });
    if (!res) return;
    commitDoc(res.doc, { force: true });
    setSelectedId(res.newRootId);
    const pasted = res.doc.nodes.find((n) => n.id === res.newRootId);
    log('info', `[Editar] Pegado «${pasted?.name ?? payload.nodes[0].name}»${parentId ? ` dentro de «${selNode?.name}»` : ' en la raíz'}.`);
  }, [blockedBySim, commitDoc, log]);

  const duplicateSelected = useCallback(() => {
    if (blockedBySim()) return;
    const cur = docRef.current;
    const id = selectedIdRef.current;
    const node = cur.nodes.find((n) => n.id === id);
    if (!node) return;
    const payload = makeClipboard(cur, id);
    if (!payload) return;
    const res = pasteClipboard(cur, payload, node.parentId, { x: 0.75, y: 0, z: 0.75 });
    if (!res) return;
    commitDoc(res.doc, { force: true });
    setSelectedId(res.newRootId);
    const dup = res.doc.nodes.find((n) => n.id === res.newRootId);
    log('info', `[Editar] Duplicado «${node.name}» → «${dup?.name ?? '?'}».`);
  }, [blockedBySim, commitDoc, log]);

  const requestRename = useCallback((id: string) => {
    setPanels((p) => ({ ...p, left: true }));
    setLeftTab('outliner');
    setRenamingId(id);
  }, []);

  const commitRename = useCallback((id: string, raw: string) => {
    setRenamingId(null);
    const cur = docRef.current;
    const node = cur.nodes.find((n) => n.id === id);
    if (!node) return;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === node.name) return;
    const name = uniqueNodeName(cur.nodes.filter((n) => n.id !== id), trimmed);
    commitDoc({ ...cur, nodes: cur.nodes.map((n) => (n.id === id ? { ...n, name } : n)) }, { force: true });
    log('info', `[Jerarquía] «${node.name}» renombrado a «${name}».`);
  }, [commitDoc, log]);

  /* ---------------- materiales ---------------- */
  const createMaterial = useCallback((assignToSelected: boolean) => {
    const cur = docRef.current;
    const m = createDefaultMaterial(uid('mat'), uniqueMaterialName(cur.materials));
    const sel = cur.nodes.find((n) => n.id === selectedIdRef.current);
    const canAssign = assignToSelected && !!sel && sel.kind === 'mesh' && sel.primitive !== 'model';
    const nodes = canAssign && sel ? cur.nodes.map((n) => (n.id === sel.id ? { ...n, materialId: m.id } : n)) : cur.nodes;
    commitDoc({ ...cur, materials: [...cur.materials, m], nodes }, { force: true });
    setActiveMaterial(m.id);
    log('info', `[Materiales] Creado «${m.name}»${canAssign && sel ? ` y asignado a «${sel.name}»` : ''}.`);
  }, [commitDoc, log, setActiveMaterial]);

  const updateMaterial = useCallback((id: string, patch: Partial<MaterialDef>) => {
    commitDoc((prev) => {
      if (!prev.materials.some((m) => m.id === id)) return prev;
      return { ...prev, materials: prev.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)) };
    }, { key: `mat:${id}:${Object.keys(patch).sort().join(',')}` });
  }, [commitDoc]);

  const duplicateMaterial = useCallback((id: string) => {
    const cur = docRef.current;
    const src = cur.materials.find((m) => m.id === id);
    if (!src) return;
    const copy: MaterialDef = { ...src, id: uid('mat'), name: uniqueCopyName(cur.materials, src.name) };
    commitDoc({ ...cur, materials: [...cur.materials, copy] }, { force: true });
    setActiveMaterial(copy.id);
    log('info', `[Materiales] Duplicado «${src.name}» → «${copy.name}».`);
  }, [commitDoc, log, setActiveMaterial]);

  const deleteMaterial = useCallback((id: string) => {
    const cur = docRef.current;
    const m = cur.materials.find((x) => x.id === id);
    if (!m) return;
    const uses = cur.nodes.filter((n) => n.materialId === id).length;
    if (uses > 0) {
      pushToast(`«${m.name}» está en uso por ${uses} objeto(s); reasígnalos antes`, 'warn');
      log('warn', `[Materiales] No se puede eliminar «${m.name}»: en uso por ${uses} nodo(s).`);
      return;
    }
    const materials = cur.materials.filter((x) => x.id !== id);
    commitDoc({ ...cur, materials }, { force: true });
    if (activeMaterialIdRef.current === id) setActiveMaterial(materials[0]?.id ?? null);
    log('info', `[Materiales] Eliminado «${m.name}».`);
  }, [commitDoc, log, pushToast, setActiveMaterial]);

  const assignMaterial = useCallback((nodeId: string, materialId: string) => {
    const cur = docRef.current;
    const node = cur.nodes.find((n) => n.id === nodeId);
    const mat = cur.materials.find((m) => m.id === materialId);
    if (!node || !mat) return;
    if (node.kind !== 'mesh' || node.primitive === 'model') {
      pushToast('Los modelos importados conservan sus propios materiales', 'warn');
      return;
    }
    setActiveMaterial(mat.id);
    if (node.materialId === mat.id) return;
    commitDoc({ ...cur, nodes: cur.nodes.map((n) => (n.id === nodeId ? { ...n, materialId: mat.id } : n)) }, { force: true });
    log('info', `[Materiales] «${mat.name}» asignado a «${node.name}».`);
  }, [commitDoc, log, pushToast, setActiveMaterial]);

  const openMaterial = useCallback((materialId: string) => {
    if (!docRef.current.materials.some((m) => m.id === materialId)) return;
    setActiveMaterial(materialId);
    changeWorkspace('Materiales');
  }, [changeWorkspace, setActiveMaterial]);

  /* ---------------- recursos (texturas / modelos) ---------------- */
  const applyTexture = useCallback((resId: string, channel: 'map' | 'normalMap') => {
    const cur = docRef.current;
    const res = cur.resources.find((r) => r.id === resId && r.category === 'Texturas');
    const mat = cur.materials.find((m) => m.id === activeMaterialIdRef.current);
    if (!res) return;
    if (!mat) { pushToast('Crea un material antes de aplicar texturas', 'warn'); return; }
    const matId = mat.id;
    const matName = mat.name;
    const patch = channel === 'map' ? { mapResourceId: res.id } : { normalMapResourceId: res.id };
    commitDoc({ ...cur, materials: cur.materials.map((m) => (m.id === matId ? { ...m, ...patch } : m)) }, { force: true });
    log('info', `[Materiales] Textura «${res.name}» → ${channel === 'map' ? 'mapa base' : 'mapa normal'} de «${matName}».`);
  }, [commitDoc, log, pushToast]);

  const instantiateModel = useCallback((resId: string) => {
    if (simRef.current) { pushToast('Detén la simulación física antes de instanciar modelos', 'warn'); return; }
    const cur = docRef.current;
    const res = cur.resources.find((r) => r.id === resId && r.category === 'Modelos');
    if (!res) return;
    const node = createModelNode(cur.nodes, res);
    commitDoc({ ...cur, nodes: [...cur.nodes, node] }, { force: true });
    setSelectedId(node.id);
    log('info', `[Escena] Instanciado modelo «${res.name}» como «${node.name}».`);
  }, [commitDoc, log, pushToast]);

  const deleteResource = useCallback((resId: string) => {
    const cur = docRef.current;
    const res = cur.resources.find((r) => r.id === resId);
    if (!res) return;
    const usedByNode = cur.nodes.some((n) => n.modelResourceId === resId);
    const usedByMat = cur.materials.some((m) => m.mapResourceId === resId || m.normalMapResourceId === resId);
    if (usedByNode || usedByMat) { pushToast('El recurso está en uso; quita sus referencias antes de eliminarlo', 'warn'); return; }
    commitDoc({ ...cur, resources: cur.resources.filter((r) => r.id !== resId) }, { force: true });
    log('info', `[Recursos] Eliminado «${res.name}».`);
  }, [commitDoc, log, pushToast]);

  /* ---------------- animación ---------------- */
  const seekTo = useCallback((t: number) => {
    const v = clamp(Math.round(t * 1000) / 1000, 0, TIMELINE_DURATION);
    setPlaying(false);
    if (v === playheadRef.current) return;
    playheadRef.current = v;
    setPlayhead(v);
  }, []);

  const togglePlay = useCallback((force?: boolean) => {
    const next = force ?? !playingRef.current;
    if (next) {
      if (playModeRef.current) { pushToast('Detén Play Mode antes de reproducir el timeline', 'warn'); return; }
      if (simRef.current) { pushToast('Detén la simulación física antes de reproducir animación', 'warn'); return; }
      if (!docRef.current.keyframes.length) {
        pushToast('Crea al menos un keyframe para reproducir', 'warn');
        log('warn', '[Animación] No hay keyframes en el proyecto.');
        return;
      }
      if (playheadRef.current >= TIMELINE_DURATION - 1e-3) { playheadRef.current = 0; setPlayhead(0); }
      setPanels((p) => (p.bottom ? p : { ...p, bottom: true }));
      setBottomTab('timeline');
    } else {
      setPlayhead(playheadRef.current);
    }
    playingRef.current = next;
    setPlaying(next);
  }, [log, pushToast]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const info = viewportRef.current?.getHardwareInfo() ?? null;
      if (info) setHardwareInfo(info);
    }, 120);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!playing || playMode) return;
    let raf = 0;
    let last = performance.now();
    let lastUi = last;
    const step = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      let t = playheadRef.current + dt;
      if (t >= TIMELINE_DURATION) {
        if (loopRef.current) {
          t = t % TIMELINE_DURATION;
        } else {
          playheadRef.current = TIMELINE_DURATION;
          setPlayhead(TIMELINE_DURATION);
          playingRef.current = false;
          setPlaying(false);
          viewportRef.current?.clearSimOverrides();
          return;
        }
      }
      playheadRef.current = Math.round(t * 1000) / 1000;
      const cur = docRef.current;
      if (cur.keyframes.length) {
        const evalNodes = evaluateNodesAt(cur.nodes, cur.keyframes, playheadRef.current);
        if (evalNodes !== cur.nodes) {
          viewportRef.current?.applyLocalTransforms(
            evalNodes.filter((n, i) => n !== cur.nodes[i]).map((n) => ({
              id: n.id, position: n.position, rotation: n.rotation, scale: n.scale,
            })),
          );
        }
      }
      if (now - lastUi >= 100) {
        lastUi = now;
        setPlayhead(playheadRef.current);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      if (!playModeRef.current && !simRef.current) {
        viewportRef.current?.clearSimOverrides();
      }
    };
  }, [playing, playMode]);

  const addKeyframe = useCallback((nodeId: string, time?: number) => {
    const cur = docRef.current;
    const t = clamp(time ?? playheadRef.current, 0, TIMELINE_DURATION);
    const target = evaluateNodesAt(cur.nodes, cur.keyframes, t).find((n) => n.id === nodeId);
    if (!target) return;
    const keyframes = upsertKeyframe(cur.keyframes, target, t);
    if (keyframes === cur.keyframes) return;
    commitDoc({ ...cur, keyframes }, { force: true });
    log('info', `[Animación] Keyframe de «${target.name}» en ${t.toFixed(2)} s.`);
  }, [commitDoc, log]);

  const removeKeyframeAt = useCallback((nodeId: string, time: number) => {
    const cur = docRef.current;
    const node = cur.nodes.find((n) => n.id === nodeId);
    const keyframes = removeKeyframeFrom(cur.keyframes, nodeId, time);
    if (keyframes === cur.keyframes || keyframes.length === cur.keyframes.length) return;
    commitDoc({ ...cur, keyframes }, { force: true });
    log('info', `[Animación] Keyframe eliminado de «${node?.name ?? nodeId}» en ${time.toFixed(2)} s.`);
  }, [commitDoc, log]);

  const removeTrackByNode = useCallback((nodeId: string) => {
    const cur = docRef.current;
    const count = cur.keyframes.filter((k) => k.nodeId === nodeId).length;
    if (!count) return;
    const keyframes = removeTrack(cur.keyframes, nodeId);
    commitDoc({ ...cur, keyframes }, { force: true });
    const node = cur.nodes.find((n) => n.id === nodeId);
    log('info', `[Animación] Pista eliminada de «${node?.name ?? nodeId}» (${count} clave(s)).`);
  }, [commitDoc, log]);

  const updateKeyframe = useCallback((kfId: string, patch: { time?: number; channel?: ChannelKey; value?: number }, record = true) => {
    commitDoc((prev) => {
      const k = prev.keyframes.find((x) => x.id === kfId);
      if (!k) return prev;
      const time = patch.time !== undefined ? clamp(Math.round(patch.time * 100) / 100, 0, TIMELINE_DURATION) : k.time;
      const transform = patch.channel !== undefined && patch.value !== undefined ? setChannel(k.transform, patch.channel, patch.value) : k.transform;
      return { ...prev, keyframes: prev.keyframes.map((x) => (x.id === kfId ? { ...x, time, transform } : x)) };
    }, record ? { key: `kf:${kfId}:${patch.channel ?? 't'}` } : { record: false });
  }, [commitDoc]);

  const applyAnimPreset = useCallback((nodeId: string, preset: AnimPresetId, intensity: number, cycles: number) => {
    if (blockedBySim()) return;
    const cur = docRef.current;
    const node = cur.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const generated = generatePresetKeyframes(node, preset, { intensity, cycles });
    const otherKeys = cur.keyframes.filter((k) => k.nodeId !== nodeId);
    commitDoc({ ...cur, keyframes: [...otherKeys, ...generated] }, { force: true });
    playheadRef.current = 0;
    setPlayhead(0);
    playingRef.current = true;
    setPlaying(true);
    setPanels((p) => (p.bottom ? p : { ...p, bottom: true }));
    setBottomTab('timeline');
    const label = ANIM_PRESETS.find((x) => x.id === preset)?.label ?? preset;
    log('info', `[Animación] Preset «${label}» aplicado a «${node.name}» (${generated.length} claves).`);
    pushToast(`Animación «${label}» aplicada a ${node.name}`, 'success');
  }, [blockedBySim, commitDoc, log, pushToast]);

  const loadTestScene = useCallback((id: TestSceneId) => {
    if (blockedBySim()) return;
    const res = buildTestScene(id);
    commitDoc(res.doc, { force: true });
    setSelectedId(res.selectId);
    setActiveMaterial(res.doc.materials[0]?.id ?? null);
    setRenamingId(null);
    setSimError(null);
    restoreRef.current = null;
    setCanRestore(false);
    setViewMode(res.viewMode);
    setWorkspace(res.workspace);
    setPanels({
      left: !isMobile,
      right: !isMobile,
      bottom: !isMobile && res.workspace === 'Animación',
    });
    if (res.workspace === 'Animación') {
      setBottomTab('timeline');
      playheadRef.current = 0;
      setPlayhead(0);
      playingRef.current = true;
      setPlaying(true);
    } else {
      playingRef.current = false;
      setPlaying(false);
      playheadRef.current = 0;
      setPlayhead(0);
    }
    window.setTimeout(() => viewportRef.current?.resetCamera(), 80);
    log('info', `[Pruebas] ${res.message}`);
    pushToast(res.message, 'success');
  }, [blockedBySim, commitDoc, log, pushToast, setActiveMaterial]);

  /* ---------------- físicas (Rapier) ---------------- */
  const startSim = useCallback(async () => {
    if (simRef.current || simStartingRef.current) return;
    const before = docRef.current;
    if (!before.nodes.some((n) => n.kind === 'mesh' && n.physicsEnabled)) {
      setSimError('Activa «Físicas activas» en al menos una malla.');
      pushToast('Ningún cuerpo con físicas activas', 'warn');
      return;
    }
    if (playingRef.current) togglePlay(false);
    simStartingRef.current = true;
    setSimStarting(true);
    setSimError(null);
    setSimTime(0);
    const started = performance.now();
    lastSimUiTickRef.current = started;
    latestSimPosesRef.current.clear();
    const token: { world: PhysicsWorld | null } = { world: null };
    try {
      const world = await PhysicsWorld.start(before.nodes, {
        ground: groundRef.current,
        gravity: gravityRef.current,
        resources: before.resources,
        getPose: (id) => worldPoseOf(before.nodes, id),
        onTick: (poses) => {
          if (simRef.current?.world !== token.world || !token.world) return;
          for (const pose of poses) latestSimPosesRef.current.set(pose.id, pose);
          viewportRef.current?.applyWorldPoses(poses);
          const now = performance.now();
          if (now - lastSimUiTickRef.current >= 100) {
            lastSimUiTickRef.current = now;
            setSimTime(Math.round(((now - started) / 1000) * 100) / 100);
          }
        },
      });
      if (world.bodyCount === 0) {
        world.stop();
        throw new Error('No se pudo crear ningún cuerpo rígido con los colisionadores actuales.');
      }
      token.world = world;
      simRef.current = { world, beforeDoc: before };
      restoreRef.current = { beforeDoc: before };
      viewportRef.current?.setPhysicsDrag({
        canGrab: (id) => simRef.current?.world.hasBody(id) === true,
        onGrab: (id, pos) => { simRef.current?.world.grabBody(id, pos); },
        onMove: (_id, pos) => { simRef.current?.world.moveGrabbedBody(pos); },
        onRelease: () => { simRef.current?.world.releaseGrabbedBody(); },
      });
      simStartingRef.current = false;
      setSimStarting(false);
      setSimRunning(true);
      setSimBodies(world.bodyCount);
      setCanRestore(true);
      log('info', `[Físicas] Simulación iniciada: ${world.bodyCount} cuerpo(s) · gravedad ${gravityRef.current} m/s² · suelo ${groundRef.current ? 'activo' : 'desactivado'}.`);
    } catch (err) {
      simStartingRef.current = false;
      setSimStarting(false);
      setSimRunning(false);
      const msg = errorMessage(err, 'No se pudo iniciar la simulación.');
      setSimError(msg);
      log('error', `[Físicas] ${msg}`);
      pushToast(`Físicas: ${msg}`, 'error');
    }
  }, [commitDoc, log, pushToast, togglePlay]);

  const stopSim = useCallback((restore: boolean) => {
    const sim = simRef.current;
    const restoreDoc = restoreRef.current?.beforeDoc ?? null;
    if (sim) {
      viewportRef.current?.setPhysicsDrag(null);
      try { sim.world.stop(); } catch { /* mundo ya liberado */ }
      simRef.current = null;
      simStartingRef.current = false;
      setSimRunning(false);
      setSimStarting(false);
      setSimBodies(0);
      const finalPoses = [...latestSimPosesRef.current.values()];
      latestSimPosesRef.current.clear();
      viewportRef.current?.clearSimOverrides();
      if (restore) {
        const target = restoreDoc ?? sim.beforeDoc;
        if (docRef.current !== target) { pushHistorySnapshot(docRef.current); applyDocFromHistory(target); }
        log('info', '[Físicas] Simulación detenida y poses restauradas.');
      } else {
        if (finalPoses.length) {
          const baseDoc = docRef.current;
          const nextNodes = applyWorldPoses(baseDoc.nodes, finalPoses);
          if (nextNodes !== baseDoc.nodes) {
            pushHistorySnapshot(baseDoc);
            const nextDoc = { ...baseDoc, nodes: nextNodes };
            docRef.current = nextDoc;
            setDoc(nextDoc);
            setDirty(true);
          }
        }
        log('info', '[Físicas] Simulación detenida; las poses quedan en la escena (Ctrl+Z para volver atrás).');
      }
    } else if (restore && restoreDoc) {
      latestSimPosesRef.current.clear();
      viewportRef.current?.clearSimOverrides();
      if (docRef.current !== restoreDoc) { pushHistorySnapshot(docRef.current); applyDocFromHistory(restoreDoc); }
      setDirty(true);
      log('info', '[Físicas] Poses previas a la simulación restauradas.');
    } else {
      return;
    }
    if (restore) { restoreRef.current = null; setCanRestore(false); }
    else setCanRestore(!!restoreRef.current);
  }, [applyDocFromHistory, log, pushHistorySnapshot]);

  /* ---------------- vista ---------------- */
  const focusSelection = useCallback(() => { viewportRef.current?.focus(); }, []);
  const resetCamera = useCallback(() => { viewportRef.current?.resetCamera(); }, []);

  const capture = useCallback(() => {
    const dataUrl = viewportRef.current?.capture();
    if (!dataUrl) {
      log('warn', '[Vista] Captura cancelada: el viewport no está visible en este workspace.');
      pushToast('No hay viewport visible que capturar', 'warn');
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${sanitizeFileName(docRef.current.projectName, 'Escena')}_captura.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    log('info', `[Vista] Captura PNG del viewport: ${a.download}.`);
    pushToast('Captura PNG descargada', 'success');
  }, [log, pushToast]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) { void document.exitFullscreen().catch(() => undefined); return; }
    const el = document.documentElement;
    if (!el.requestFullscreen) { pushToast('Pantalla completa no disponible', 'warn'); return; }
    el.requestFullscreen().catch((err) => {
      log('warn', `[Vista] Pantalla completa no disponible: ${errorMessage(err)}`);
      pushToast('No se pudo activar pantalla completa', 'warn');
    });
  }, [log, pushToast]);

  /* ---------------- autoguardado + restauración automática de borrador ---------------- */
  const refreshDrafts = useCallback(async () => {
    setDraftsLoading(true);
    try {
      setDraftsList(await listDrafts());
    } catch (err) {
      log('warn', `[Borradores] ${errorMessage(err, 'No se pudieron leer los borradores.')}`);
    } finally {
      setDraftsLoading(false);
    }
  }, [log]);

  const openDrafts = useCallback(() => {
    setDraftsOpen(true);
    void refreshDrafts();
  }, [refreshDrafts]);

  const saveDraftSnapshot = useCallback(async (password?: string) => {
    try {
      const id = uid('draft');
      const withSession: ProjectDoc = {
        ...docRef.current,
        session: {
          gravity: gravityRef.current,
          ground: groundRef.current,
          workspace: workspaceRef.current,
          viewMode,
        },
      };
      const meta = await saveDraft(id, withSession, false, password);
      await refreshDrafts();
      const extra = meta.encrypted ? ' (cifrado AES-256-GCM)' : meta.rawBytes && meta.rawBytes > meta.bytes ? ` (comprimido −${Math.round((1 - meta.bytes / meta.rawBytes) * 100)}%)` : '';
      log('info', `[Borradores] Copia guardada: «${withSession.projectName}»${extra}.`);
      pushToast(`Copia guardada${meta.encrypted ? ' (cifrada)' : ''}`, 'success');
    } catch (err) {
      const msg = errorMessage(err, 'No se pudo guardar el borrador.');
      log('error', `[Borradores] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast, refreshDrafts, viewMode]);

  const openDraftById = useCallback(async (id: string, password?: string) => {
    if (blockedBySim()) return;
    try {
      const loaded = await loadDraft(id, password);
      if (!loaded) { pushToast('El borrador ya no existe', 'warn'); await refreshDrafts(); return; }
      if (id !== AUTO_DRAFT_ID) activeDraftIdRef.current = id;
      historyRef.current = { past: [], future: [], lastKey: '', lastAt: 0 };
      syncHist();
      docRef.current = loaded.doc;
      setDoc(loaded.doc);
      if (loaded.doc.session) {
        if (typeof loaded.doc.session.gravity === 'number') setGravity(loaded.doc.session.gravity);
        if (typeof loaded.doc.session.ground === 'boolean') setGround(loaded.doc.session.ground);
        if (loaded.doc.session.viewMode) setViewMode(loaded.doc.session.viewMode);
        if (loaded.doc.session.workspace) setWorkspace(loaded.doc.session.workspace);
      }
      setDirty(false);
      setSelectedId('');
      setRenamingId(null);
      resetTransient();
      setActiveMaterial(loaded.doc.materials[0]?.id ?? null);
      setDraftsOpen(false);
      log('info', `[Borradores] Abierto «${loaded.doc.projectName}» (${loaded.doc.nodes.length} objeto(s)).`);
      pushToast(`Borrador abierto: ${loaded.doc.projectName}`, 'success');
    } catch (err) {
      const msg = errorMessage(err, 'No se pudo abrir el borrador.');
      if (msg === 'PASSWORD_REQUIRED') {
        pushToast('Introduce la contraseña para abrir este borrador cifrado', 'warn');
        return;
      }
      log('error', `[Borradores] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [blockedBySim, log, pushToast, refreshDrafts, resetTransient, setActiveMaterial, syncHist]);

  const handleDeleteDraftIds = useCallback(async (ids: string[]) => {
    try {
      await deleteDrafts(ids);
      await refreshDrafts();
      log('info', `[Borradores] Eliminado(s) ${ids.length} borrador(es).`);
      pushToast(`${ids.length} borrador(es) eliminado(s)`, 'default');
    } catch (err) {
      const msg = errorMessage(err, 'No se pudieron eliminar los borradores.');
      log('error', `[Borradores] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast, refreshDrafts]);

  const handleClearAllDrafts = useCallback(async () => {
    try {
      await clearAllDrafts();
      await refreshDrafts();
      log('info', '[Borradores] Todos los borradores eliminados.');
      pushToast('Todos los borradores eliminados', 'default');
    } catch (err) {
      const msg = errorMessage(err, 'No se pudieron borrar los borradores.');
      log('error', `[Borradores] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast, refreshDrafts]);

  /*
   * Borrador único del proyecto: todo (escena, modelos importados, materiales, animaciones,
   * físicas, pintura 3D, mundo/cielo y render) vive en el mismo ProjectDoc y se guarda en un
   * solo autoguardado. Al reabrir la página se restaura completo, aunque esté vacío.
   */
  useEffect(() => {
    let cancelled = false;
    loadDraft(AUTO_DRAFT_ID)
      .then((loaded) => {
        if (cancelled) return;
        const editedEarly = dirtyRef.current;
        if (loaded && !editedEarly) {
          docRef.current = loaded.doc;
          setDoc(loaded.doc);
          if (loaded.doc.session) {
            if (typeof loaded.doc.session.gravity === 'number') setGravity(loaded.doc.session.gravity);
            if (typeof loaded.doc.session.ground === 'boolean') setGround(loaded.doc.session.ground);
            if (loaded.doc.session.viewMode) setViewMode(loaded.doc.session.viewMode);
          }
          setActiveMaterial(loaded.doc.materials[0]?.id ?? null);
          setDirty(false);
          log('info', `[Borradores] Autoguardado restaurado: «${loaded.doc.projectName}» (${loaded.doc.nodes.length} objeto(s), ${loaded.doc.resources.length} recurso(s), ${loaded.doc.keyframes.length} clave(s)).`);
          pushToast(`Borrador restaurado: ${loaded.doc.projectName}`, 'success');
        }
        draftReadyRef.current = true;
        /* Si el usuario ya había editado antes de terminar la carga, se conserva su cambio y se guarda encima. */
        if (!cancelled && editedEarly) {
          const snap = docRef.current;
          void saveDraft(AUTO_DRAFT_ID, snap, true)
            .then(() => { if (docRef.current === snap) setDirty(false); })
            .catch(() => undefined);
        }
      })
      .catch(() => { draftReadyRef.current = true; });
    return () => { cancelled = true; };
  }, [log, pushToast, setActiveMaterial]);

  /* Guardar automáticamente 0.7 s después de cada cambio (también durante Play Mode o simulación). */
  useEffect(() => {
    if (!dirty) return;
    if (autoSaveTimerRef.current !== null) window.clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (!draftReadyRef.current) return;
      const snapshot: ProjectDoc = {
        ...docRef.current,
        session: {
          gravity: gravityRef.current,
          ground: groundRef.current,
          workspace: workspaceRef.current,
          viewMode,
        },
      };
      void saveDraft(AUTO_DRAFT_ID, snapshot, true)
        .then(() => {
          /* Solo marcar limpio si el documento no cambió mientras se escribía. */
          if (docRef.current.nodes === snapshot.nodes && docRef.current.keyframes === snapshot.keyframes) setDirty(false);
        })
        .catch(() => undefined);
      if (snapshot.nodes.length > 0 || snapshot.resources.length > 0 || snapshot.keyframes.length > 0) {
        void saveDraft(activeDraftIdRef.current, snapshot, false).catch(() => undefined);
      }
    }, 700);
    return () => {
      if (autoSaveTimerRef.current !== null) { window.clearTimeout(autoSaveTimerRef.current); autoSaveTimerRef.current = null; }
    };
  }, [doc, dirty, gravity, ground, workspace, viewMode]);

  /* Volcar el borrador justo antes de cerrar, recargar u ocultar la pestaña. */
  useEffect(() => {
    const flush = () => {
      if (!draftReadyRef.current) return;
      if (!dirtyRef.current && autoSaveTimerRef.current === null) return;
      if (autoSaveTimerRef.current !== null) { window.clearTimeout(autoSaveTimerRef.current); autoSaveTimerRef.current = null; }
      const snap = docRef.current;
      void saveDraft(AUTO_DRAFT_ID, snap, true)
        .then(() => { if (docRef.current === snap) setDirty(false); })
        .catch(() => undefined);
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  /* ---------------- Play Mode (scripts + físicas + cámara activa) ---------------- */
  const stopPlayMode = useCallback(() => {
    if (!playModeRef.current) return;
    playModeRef.current = false;
    setPlayMode(false);
    scriptRunnerRef.current?.clearKeys();
    scriptRunnerRef.current = null;
    if (playPhysicsRef.current) {
      try { playPhysicsRef.current.stop(); } catch { /* mundo ya liberado */ }
      playPhysicsRef.current = null;
    }
    playStartDocRef.current = null;
    introTimerRef.current = null;
    carryingRef.current = null;
    setCarryingObject(false);
    thirdPersonRef.current = false;
    playUsesAvatarRef.current = false;
    setThirdPerson(false);
    audioRef.current?.stopAll();
    if (dialogueTimerRef.current) { window.clearTimeout(dialogueTimerRef.current); dialogueTimerRef.current = null; }
    setGameDialogue(null);
    npcStatesRef.current.clear();
    triggeredEventsRef.current.clear();
    collectedIdsRef.current.clear();
    viewportRef.current?.setPovCameraRaycaster(null);
    viewportRef.current?.setPovMouseCallbacks(null);
    viewportRef.current?.setPlayAvatar(false);
    viewportRef.current?.setPlayCharacter(null);
    viewportRef.current?.setPovThirdPerson(false);
    viewportRef.current?.setPovMode(false);
    viewportRef.current?.setActiveCameraNode(null);
    viewportRef.current?.clearSimOverrides();
    log('info', '[Play Mode] Juego detenido; escena restaurada.');
  }, [log]);

  const showDialogueToast = useCallback((text: string, ms = 3600) => {
    setGameDialogue(text);
    if (dialogueTimerRef.current) window.clearTimeout(dialogueTimerRef.current);
    dialogueTimerRef.current = window.setTimeout(() => setGameDialogue(null), ms);
  }, []);

  const switchSceneSlot = useCallback((sceneId: string) => {
    commitDoc((d) => {
      const { scenes, activeSceneId } = ensureSceneSlots(d);
      if (sceneId === activeSceneId) return d;
      const savedScenes = scenes.map((s) => (
        s.id === activeSceneId
          ? { ...s, nodes: d.nodes, keyframes: d.keyframes, world: d.world, render: d.render }
          : s
      ));
      const target = savedScenes.find((s) => s.id === sceneId);
      if (!target) return d;
      return {
        ...d,
        scenes: savedScenes,
        activeSceneId: target.id,
        nodes: target.nodes,
        keyframes: target.keyframes,
        world: target.world ?? d.world,
        render: target.render ?? d.render,
      };
    });
    setSelectedId('');
    pushToast('Escena cargada', 'success');
  }, [commitDoc, pushToast]);

  const fireGameEvent = useCallback((trigger: 'enter' | 'touch' | 'attack' | 'hit', sourceNodeId?: string, worldPoint?: { x: number; y: number; z: number }) => {
    const base = playStartDocRef.current ?? docRef.current;
    const rules = (base.events ?? []).filter((r) => r.enabled && r.trigger === trigger && (!r.sourceNodeId || r.sourceNodeId === sourceNodeId));
    for (const r of rules) {
      const key = `${r.id}:${sourceNodeId ?? ''}`;
      if (trigger === 'enter' && triggeredEventsRef.current.has(key)) continue;
      if (trigger === 'enter') triggeredEventsRef.current.add(key);
      const amt = r.amount ?? 10;
      if (r.action === 'score') {
        const nextScore = scoreRef.current + amt;
        setPlayerScore(nextScore);
        const goal = base.hud?.victoryScore ?? DEFAULT_GAME_HUD.victoryScore;
        if (goal > 0 && nextScore >= goal) setGameStatus('victory');
      } else if (r.action === 'damage') {
        const nextHp = Math.max(0, hpRef.current - amt);
        setPlayerHp(nextHp);
        audioRef.current?.playSynthSfx('hurt');
        if (nextHp <= 0) setGameStatus('gameover');
      } else if (r.action === 'heal') {
        setPlayerHp((h) => Math.min(playerMaxHp, h + amt));
        audioRef.current?.playSynthSfx('pickup');
      } else if (r.action === 'dialogue') {
        showDialogueToast(r.value || r.name);
      } else if (r.action === 'sound') {
        const res = r.value ? base.resources.find((x) => x.category === 'Audio' && (x.id === r.value || x.name === r.value)) : undefined;
        if (res) void audioRef.current?.playResource3D(r.id, res, worldPoint ?? { x: 0, y: 1, z: 0 }, { volume: 0.9, pitch: 1, loop: false, maxDistance: 25, bus: 'sfx' });
        else audioRef.current?.playSynthSfx('pickup');
      } else if (r.action === 'spawn' && worldPoint) {
        viewportRef.current?.spawnParticles('sparks', worldPoint, 28);
      } else if (r.action === 'scene' && r.value) {
        const { scenes } = ensureSceneSlots(base);
        const target = scenes.find((s) => s.id === r.value || s.name === r.value);
        if (target) switchSceneSlot(target.id);
      } else if (r.action === 'push' && sourceNodeId && worldPoint) {
        playPhysicsRef.current?.applyAttackImpulse(sourceNodeId, worldPoint, { x: 0, y: 1, z: 0 }, amt);
      }
    }
  }, [playerMaxHp, showDialogueToast, switchSceneSlot]);

  /** Alterna 1.ª persona (POV) ↔ 3.ª persona (cámara detrás del personaje u «óvulo»). */
  const toggleThirdPerson = useCallback(() => {
    if (!playModeRef.current) return;
    const next = !thirdPersonRef.current;
    thirdPersonRef.current = next;
    setThirdPerson(next);
    viewportRef.current?.setPovThirdPerson(next);
    viewportRef.current?.setPlayAvatar(next && playUsesAvatarRef.current);
    pushToast(next ? 'Cámara en 3.ª persona · pulsa V para volver a POV' : 'Cámara en 1.ª persona (POV)', 'default');
  }, [pushToast]);

  const startPlayMode = useCallback(() => {
    if (playModeRef.current) return;
    if (simRef.current) stopSim(false);
    if (playingRef.current) {
      playingRef.current = false;
      setPlaying(false);
    }
    const snapshot = docRef.current;
    playStartDocRef.current = snapshot;
    const runner = new ScriptRunner(snapshot.nodes, {
      onLog: (msg) => log('info', `[Script] ${msg}`),
      onError: (err) => {
        log('error', `[Script · ${err.nodeName}] ${err.message}`);
        pushToast(`Script «${err.nodeName}»: ${err.message}`, 'error');
      },
    });
    scriptRunnerRef.current = runner;
    playModeRef.current = true;
    setPlayMode(true);
    setPlayerMaxHp(100);
    setPlayerHp(100);
    setPlayerStamina(100);
    setPlayerScore(0);
    setPlayerInventory([]);
    setGameDialogue(null);
    npcStatesRef.current.clear();
    triggeredEventsRef.current.clear();
    collectedIdsRef.current.clear();
    setGameStatus((snapshot.hud?.startMenuEnabled) ? 'menu' : 'playing');
    audioRef.current?.applyMixer(snapshot.audioMixer ?? DEFAULT_AUDIO_MIXER);
    audioRef.current?.startSceneAudio(snapshot.nodes, snapshot.resources);
    if (workspaceRef.current === 'Exportar') setWorkspace('Escena');
    setPanels({ left: false, right: false, bottom: false });

    /* Punto inicial: prioriza nodo «Spawn», si no usa cámara visible, si no origen seguro. */
    const spawnNode = snapshot.nodes.find((n) => n.kind === 'mesh' && n.primitive === 'spawn' && n.visible);
    const activeCam = snapshot.nodes.find((n) => n.kind === 'camera' && n.visible);
    const startPos = spawnNode
      ? { x: spawnNode.position.x, y: Math.max(1.7, spawnNode.position.y + 1.7), z: spawnNode.position.z }
      : activeCam
        ? { x: activeCam.position.x, y: Math.max(1.7, activeCam.position.y), z: activeCam.position.z }
        : { x: 0, y: 1.7, z: 5 };

    /* Intro animada: si una cámara visible tiene keyframes, se reproduce antes de pasar el control al jugador. */
    const animCam = snapshot.nodes.find((n) => n.kind === 'camera' && n.visible && snapshot.keyframes.some((k) => k.nodeId === n.id));
    if (animCam) {
      const camKeys = snapshot.keyframes.filter((k) => k.nodeId === animCam.id);
      const maxT = Math.max(1.5, Math.min(TIMELINE_DURATION, ...camKeys.map((k) => k.time)));
      introTimerRef.current = { camId: animCam.id, duration: maxT };
      viewportRef.current?.setPovMode(false);
      viewportRef.current?.setActiveCameraNode(animCam.id);
      log('info', `[Play Mode] Reproduciendo intro de cámara «${animCam.name}» (${maxT.toFixed(1)} s)…`);
    } else {
      introTimerRef.current = null;
      viewportRef.current?.setActiveCameraNode(null);
      viewportRef.current?.setPovMode(true, startPos);
    }

    /*
     * Personaje jugable: prioriza rol «Jugador» (etiqueta Player) o primer modelo con rig/auto-rig.
     * Si no hay modelo, usa el marcador «óvulo» en 3.ª persona.
     */
    const visibleModels = snapshot.nodes.filter((n) => n.kind === 'mesh' && n.primitive === 'model' && n.visible);
    const playerModel = visibleModels.find((n) => n.tag === 'Player')
      ?? visibleModels.find((n) => n.rigEnabled === true || n.autoRig?.enabled === true)
      ?? null;
    const hasCharacterModel = !!playerModel;
    playUsesAvatarRef.current = !hasCharacterModel;
    thirdPersonRef.current = false;
    setThirdPerson(false);
    viewportRef.current?.setPovThirdPerson(false);
    viewportRef.current?.setPlayCharacter(playerModel?.id ?? null);
    viewportRef.current?.setPlayAvatar(!hasCharacterModel, startPos);

    /* Físicas Rapier SIEMPRE activas en Play Mode (reutiliza caché de modelos GLB sin duplicar RAM). */
    const npcNodes = snapshot.nodes.filter((n) => n.tag === 'NPC' && n.visible);
    const animatedIds = new Set([
      ...snapshot.keyframes.map((k) => k.nodeId),
      ...snapshot.nodes.filter((n) => n.scriptEnabled && n.scriptCode?.trim()).map((n) => n.id),
      ...npcNodes.map((n) => n.id),
      ...(playerModel ? [playerModel.id] : []),
    ]);
    PhysicsWorld.start(snapshot.nodes, {
      ground: groundRef.current,
      gravity: gravityRef.current,
      resources: snapshot.resources,
      getCachedModel: (id, len) => viewportRef.current?.getCachedModel(id, len) ?? null,
      includeAllMeshesAsColliders: true,
      kinematicIds: animatedIds,
      playerStart: startPos,
      getPose: (id) => worldPoseOf(snapshot.nodes, id),
      onTick: (poses) => {
        if (!playModeRef.current) return;
        viewportRef.current?.applyWorldPoses(poses);
      },
    }).then((pw) => {
      if (!playModeRef.current) { pw.stop(); return; }
      playPhysicsRef.current = pw;
      pw.setPlayerCallback((eyePos) => {
        if (playModeRef.current) viewportRef.current?.setPovPosition(eyePos);
      });
      viewportRef.current?.setPovCameraRaycaster((o, d, m) => playPhysicsRef.current?.castCameraRay(o, d, m) ?? m);
      viewportRef.current?.setPovExternalPhysics(true);
    }).catch((err) => {
      log('error', `[Play Mode · Físicas] ${errorMessage(err)}`);
    });

    log('info', `[Play Mode] Cámara POV iniciada · ${runner.scriptCount} script(s) activo(s) · ${playerModel ? `personaje «${playerModel.name}» (${playerModel.tag === 'Player' ? 'rol Jugador' : 'rig activado'})` : 'marcador «óvulo» para 3.ª persona'}. Clic para mirar con el ratón, WASD para moverte, Shift para correr, Espacio para saltar, V para 3.ª persona, Esc para salir.`);
    pushToast('Modo POV: clic para mirar · WASD · V 3.ª persona · Esc salir', 'success');
  }, [log, pushToast, stopSim]);

  const togglePlayMode = useCallback(() => {
    if (playModeRef.current) stopPlayMode();
    else startPlayMode();
  }, [startPlayMode, stopPlayMode]);

  const toggleGrabMode = useCallback(() => {
    setGrabMode((m) => {
      const next: GrabInteractionMode = m === 'carry' ? 'touch' : 'carry';
      grabModeRef.current = next;
      if (next === 'touch' && carryingRef.current) {
        playPhysicsRef.current?.releaseGrabbedBody();
        carryingRef.current = null;
        setCarryingObject(false);
      }
      pushToast(next === 'carry' ? 'Agarrar: Llevar objeto con física' : 'Agarrar: Tocar entorno sin mover', 'default');
      return next;
    });
  }, [pushToast]);

  const runCustomHudCode = useCallback((event: 'attack' | 'grab' | 'release', node?: SceneNode | null) => {
    const code = docRef.current.hud?.customHudCode?.trim();
    if (!code) return;
    try {
      const fn = new Function('event', 'node', 'log', 'addScore', 'addHp', code);
      fn(
        event,
        node ?? null,
        (msg: unknown) => log('info', `[HUD] ${String(msg)}`),
        (pts: number) => setPlayerScore((s) => s + (Number(pts) || 0)),
        (hpDelta: number) => setPlayerHp((h) => Math.max(0, Math.min(playerMaxHp, h + (Number(hpDelta) || 0)))),
      );
    } catch (err) {
      log('error', `[HUD código] ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [log, playerMaxHp]);

  const handlePlayAttack = useCallback(() => {
    if (!playModeRef.current) return;
    setPlayerStamina((s) => Math.max(0, s - 12));
    const hit = viewportRef.current?.attackAtCrosshair(16);
    if (!hit) {
      audioRef.current?.playSynthSfx('attack');
      runCustomHudCode('attack', null);
      return;
    }
    audioRef.current?.playImpactSound(hit.surfaceType, hit.strength / 14);
    const applied = playPhysicsRef.current?.applyAttackImpulse(hit.nodeId, hit.worldPoint, hit.dir, hit.strength) ?? false;
    const node = docRef.current.nodes.find((n) => n.id === hit.nodeId);
    if (node?.combat?.scoreValue) {
      setPlayerScore((sc) => {
        const nextScore = sc + (node.combat!.scoreValue ?? 0);
        const goal = docRef.current.hud?.victoryScore ?? DEFAULT_GAME_HUD.victoryScore;
        if (goal > 0 && nextScore >= goal) setGameStatus('victory');
        return nextScore;
      });
    }
    fireGameEvent('attack', hit.nodeId, hit.worldPoint);
    runCustomHudCode('attack', node);
    log('info', `[Play Mode] Ataque sobre «${node?.name ?? 'objeto'}» a ${hit.distance.toFixed(1)} m (fuerza ${hit.strength.toFixed(1)}${applied ? ' + impulso físico' : ''}).`);
  }, [fireGameEvent, log, runCustomHudCode]);

  const handlePlayRelease = useCallback(() => {
    if (!carryingRef.current) return;
    const node = docRef.current.nodes.find((n) => n.id === carryingRef.current!.id);
    playPhysicsRef.current?.releaseGrabbedBody();
    carryingRef.current = null;
    setCarryingObject(false);
    runCustomHudCode('release', node);
  }, [runCustomHudCode]);

  const handlePlayGrab = useCallback(() => {
    if (!playModeRef.current) return;
    const pw = playPhysicsRef.current;
    if (carryingRef.current) {
      handlePlayRelease();
      pushToast('Objeto soltado', 'default');
      return;
    }
    const hit = viewportRef.current?.raycastCrosshair(12);
    if (!hit) return;
    const node = docRef.current.nodes.find((n) => n.id === hit.nodeId);
    if (node?.combat?.collectible && !collectedIdsRef.current.has(node.id)) {
      collectedIdsRef.current.add(node.id);
      const itemLabel = node.combat.itemName?.trim() || node.name;
      setPlayerInventory((inv) => [...inv, itemLabel]);
      setPlayerScore((sc) => sc + (node.combat?.scoreValue ?? 10));
      audioRef.current?.playSynthSfx('pickup');
      viewportRef.current?.spawnParticles('sparks', hit.worldPoint, 18);
      viewportRef.current?.applyLocalTransforms([{ id: node.id, position: { x: 0, y: -999, z: 0 }, rotation: node.rotation, scale: node.scale }]);
      fireGameEvent('touch', hit.nodeId, hit.worldPoint);
      runCustomHudCode('grab', node);
      pushToast(`Recogiste «${itemLabel}»`, 'success');
      return;
    }
    if (grabModeRef.current === 'touch') {
      viewportRef.current?.pokeEnvironment(hit.worldPoint, hit.normal);
      audioRef.current?.playSynthSfx('touch');
      fireGameEvent('touch', hit.nodeId, hit.worldPoint);
      runCustomHudCode('grab', node);
      pushToast(`Tocaste «${node?.name ?? 'entorno'}»`, 'default');
      return;
    }
    if (!pw || !pw.hasBody(hit.nodeId)) {
      pushToast('Este objeto no tiene cuerpo físico activo', 'warn');
      return;
    }
    const dist = Math.max(2.0, Math.min(5.0, hit.distance));
    const carryPt = viewportRef.current?.getCrosshairCarryPoint(dist) ?? hit.worldPoint;
    if (pw.grabBody(hit.nodeId, carryPt)) {
      carryingRef.current = { id: hit.nodeId, dist };
      setCarryingObject(true);
      audioRef.current?.playSynthSfx('touch');
      fireGameEvent('touch', hit.nodeId, hit.worldPoint);
      runCustomHudCode('grab', node);
    }
  }, [fireGameEvent, handlePlayRelease, pushToast, runCustomHudCode]);

  useEffect(() => {
    if (!playMode) {
      viewportRef.current?.setPovMouseCallbacks(null);
      return;
    }
    viewportRef.current?.setPovMouseCallbacks({
      onAttack: () => handlePlayAttack(),
      onGrabStart: () => { if (!carryingRef.current) handlePlayGrab(); },
      onGrabEnd: () => { if (carryingRef.current) handlePlayRelease(); },
      onPartGrabStart: (id, worldPos) => {
        const pw = playPhysicsRef.current;
        if (!pw || !pw.hasBody(id)) return false;
        return pw.grabBody(id, worldPos);
      },
      onPartGrabMove: (_id, worldPos) => {
        playPhysicsRef.current?.moveGrabbedBody(worldPos);
      },
      onPartGrabEnd: () => {
        playPhysicsRef.current?.releaseGrabbedBody();
      },
      leftAttack: doc.hud?.mouseLeftAttack !== false,
      rightGrabHold: doc.hud?.mouseRightGrabHold !== false,
      doubleClickThrow: doc.hud?.doubleClickThrow !== false,
    });
  }, [playMode, doc.hud?.mouseLeftAttack, doc.hud?.mouseRightGrabHold, doc.hud?.doubleClickThrow, handlePlayAttack, handlePlayGrab, handlePlayRelease]);

  useEffect(() => {
    if (!playMode) return;
    let raf = 0;
    const start = performance.now();
    let last = start;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); stopPlayMode(); return; }
      if (e.key === 'F5') { e.preventDefault(); stopPlayMode(); return; }
      if (e.code === 'KeyV' && !e.repeat) { e.preventDefault(); toggleThirdPerson(); return; }
      if (e.code === 'KeyF' && !e.repeat) { e.preventDefault(); handlePlayAttack(); return; }
      if (e.code === 'KeyG' && !e.repeat) { e.preventDefault(); handlePlayGrab(); return; }
      if (e.code === 'KeyT' && !e.repeat) { e.preventDefault(); toggleGrabMode(); return; }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      viewportRef.current?.setPovKey(e.code, true);
      scriptRunnerRef.current?.setKey(e.code, true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      viewportRef.current?.setPovKey(e.code, false);
      scriptRunnerRef.current?.setKey(e.code, false);
    };
    const onBlur = () => {
      scriptRunnerRef.current?.clearKeys();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const loop = (now: number) => {
      if (!playModeRef.current) return;
      const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
      const elapsed = (now - start) / 1000;
      last = now;

      const baseDoc = playStartDocRef.current ?? docRef.current;

      // Finalizar intro de cámara y ceder control al jugador
      if (introTimerRef.current && elapsed >= introTimerRef.current.duration) {
        introTimerRef.current = null;
        const spawnNode = baseDoc.nodes.find((n) => n.kind === 'mesh' && n.primitive === 'spawn' && n.visible);
        const startPos = spawnNode
          ? { x: spawnNode.position.x, y: Math.max(1.7, spawnNode.position.y + 1.7), z: spawnNode.position.z }
          : { x: 0, y: 1.7, z: 5 };
        viewportRef.current?.setActiveCameraNode(null);
        viewportRef.current?.setPovMode(true, startPos);
        if (playPhysicsRef.current) viewportRef.current?.setPovExternalPhysics(true);
        pushToast('Intro finalizada · control activo (WASD + ratón)', 'success');
      }

      const povInput = viewportRef.current?.getPovInput();
      if (povInput && playPhysicsRef.current && !introTimerRef.current) {
        playPhysicsRef.current.setPlayerInput(povInput);
      }
      if (carryingRef.current && playPhysicsRef.current) {
        const pt = viewportRef.current?.getCrosshairCarryPoint(carryingRef.current.dist);
        if (pt) playPhysicsRef.current.moveGrabbedBody(pt);
      }

      // Regeneración suave de estamina y actualización de audio 3D
      if (gameStatusRef.current === 'playing') {
        setPlayerStamina((s) => (s < 100 ? Math.min(100, s + dt * 14) : 100));
      }

      // IA de navegación para nodos «NPC» (waypoints + evitación de obstáculos)
      const npcUpdates: { id: string; position: { x: number; y: number; z: number }; rotation: { x: number; y: number; z: number }; scale: { x: number; y: number; z: number } }[] = [];
      const obstacles = baseDoc.nodes
        .filter((o) => o.kind === 'mesh' && o.visible && o.tag !== 'NPC' && o.primitive !== 'terrain' && o.primitive !== 'plane' && o.primitive !== 'grass')
        .map((o) => ({ x: o.position.x, z: o.position.z, r: Math.max(0.5, Math.max(o.scale.x, o.scale.z) * 0.5) }));
      const playerRefPos = { x: 0, y: 1.7, z: 5 };
      if (povInput) {
        audioRef.current?.updateListener(playerRefPos, povInput.yaw);
      }
      for (const n of baseDoc.nodes) {
        if (n.tag !== 'NPC' || !n.visible) continue;
        let st = npcStatesRef.current.get(n.id);
        if (!st) {
          st = { wpIndex: 0, pos: { ...n.position } };
          npcStatesRef.current.set(n.id, st);
        }
        const step = computeNpcStep(n, st.pos, playerRefPos, obstacles, dt, elapsed, st);
        st.pos = step.position;
        npcUpdates.push({ id: n.id, position: step.position, rotation: { x: n.rotation.x, y: step.rotationY, z: n.rotation.z }, scale: n.scale });
      }
      if (npcUpdates.length) {
        viewportRef.current?.applyLocalTransforms(npcUpdates);
        if (playPhysicsRef.current) {
          for (const u of npcUpdates) playPhysicsRef.current.setKinematicPose(u.id, u.position, u.rotation);
        }
      }
      if (baseDoc.keyframes.length) {
        const animTime = elapsed % TIMELINE_DURATION;
        const evalNodes = evaluateNodesAt(baseDoc.nodes, baseDoc.keyframes, animTime);
        if (evalNodes !== baseDoc.nodes) {
          const changed = evalNodes.filter((n, i) => n !== baseDoc.nodes[i]);
          viewportRef.current?.applyLocalTransforms(
            changed.map((n) => ({
              id: n.id, position: n.position, rotation: n.rotation, scale: n.scale,
            })),
          );
          if (playPhysicsRef.current) {
            for (const n of changed) playPhysicsRef.current.setKinematicPose(n.id, n.position, n.rotation);
          }
        }
      }
      const scriptTransforms = scriptRunnerRef.current?.step(dt, elapsed);
      if (scriptTransforms && scriptTransforms.length) {
        viewportRef.current?.applyLocalTransforms(scriptTransforms);
        if (playPhysicsRef.current) {
          for (const st of scriptTransforms) playPhysicsRef.current.setKinematicPose(st.id, st.position, st.rotation);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [playMode, stopPlayMode, toggleThirdPerson, handlePlayAttack, handlePlayGrab, toggleGrabMode]);

  /* ---------------- grabación de video del viewport ---------------- */
  const stopRecording = useCallback(async () => {
    const rec = recorderRef.current;
    if (!rec) return;
    recorderRef.current = null;
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    setRecording(false);
    setRecSeconds(0);
    try {
      const res = await rec.stop();
      if (res.filename) {
        if (res.whatsappCompatible) {
          log('info', `[Grabación] MP4 compatible con WhatsApp guardado en Descargas: «${res.filename}» (${res.durationSec.toFixed(1)} s · ${formatBytes(res.bytes)}).`);
          pushToast(`MP4 listo para WhatsApp: ${res.filename}`, 'success');
        } else {
          log('warn', `[Grabación] Guardado como «${res.filename}» (${formatBytes(res.bytes)}). Tu navegador no soporta grabación nativa H.264/MP4; para WhatsApp usa Chrome/Edge actualizado o convierte el WebM a MP4.`);
          pushToast(`Guardado ${res.filename} (WebM: WhatsApp requiere MP4)`, 'warn');
        }
      }
    } catch (err) {
      const msg = errorMessage(err, 'No se pudo guardar el video grabado.');
      log('error', `[Grabación] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast]);

  const toggleRecord = useCallback(() => {
    if (recorderRef.current) { void stopRecording(); return; }
    const canvas = viewportRef.current?.getCanvas();
    if (!canvas) {
      pushToast('Abre un viewport 3D visible para poder grabar', 'warn');
      return;
    }
    try {
      const fmt = getPreferredRecordingFormat();
      const rec = new ViewportRecorder(canvas, docRef.current.projectName, 30);
      recorderRef.current = rec;
      setRecording(true);
      setRecSeconds(0);
      recTimerRef.current = window.setInterval(() => {
        if (recorderRef.current) setRecSeconds(recorderRef.current.elapsedSec);
      }, 250);
      log('info', `[Grabación] Grabando en ${fmt.ext.toUpperCase()}${fmt.whatsappCompatible ? ' (H.264 compatible con WhatsApp)' : ' (fallback WebM)'}… pulsa REC de nuevo para guardar.`);
      pushToast(`Grabando en ${fmt.ext.toUpperCase()}${fmt.whatsappCompatible ? ' (WhatsApp OK)' : ''}`, 'default');
    } catch (err) {
      const msg = errorMessage(err, 'No se pudo iniciar la grabación.');
      log('error', `[Grabación] ${msg}`);
      pushToast(msg, 'error');
    }
  }, [log, pushToast, stopRecording]);

  useEffect(() => () => {
    if (recTimerRef.current !== null) window.clearInterval(recTimerRef.current);
    if (recorderRef.current) { void recorderRef.current.stop().catch(() => undefined); recorderRef.current = null; }
    if (playPhysicsRef.current) { try { playPhysicsRef.current.stop(); } catch { /* ya liberado */ } }
  }, []);

  const changeViewMode = useCallback((v: ViewMode) => {
    setViewMode(v);
    log('info', `[Vista] Visualización: ${v}.`);
  }, [log]);

  /* ---------------- atajos de teclado ---------------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod) {
        if (k === 's') { e.preventDefault(); if (e.shiftKey) void saveAs(); else void save(); return; }
        if (k === 'e') { e.preventDefault(); if (!tourOpen && !draftsOpen) setExportOpen(true); return; }
        if (infoModal || exportOpen || tourOpen || draftsOpen || typing) return;
        if (k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
        if (k === 'y') { e.preventDefault(); redo(); return; }
        if (k === 'c') { e.preventDefault(); copySelected(); return; }
        if (k === 'x') { e.preventDefault(); cutSelected(); return; }
        if (k === 'v') { e.preventDefault(); paste(); return; }
        if (k === 'd') { e.preventDefault(); duplicateSelected(); return; }
        if (k === 'n') { e.preventDefault(); newProject(); return; }
        if (k === 'o') { e.preventDefault(); openProject(); return; }
        return;
      }
      if (e.key === 'Escape') {
        if (infoModal) { setInfoModal(null); return; }
        if (sculptBrush !== 'none' && !detailTargetRef.current) {
          setSculptBrush('none');
          pushToast('Pincel de escultura desactivado', 'default');
          return;
        }
        if (paintPhysicsMode && !detailTargetRef.current) {
          setPaintPhysicsMode(false);
          pushToast('Pincel 3D desactivado', 'default');
        }
        return;
      }
      if (e.key === 'F5') { e.preventDefault(); togglePlayMode(); return; }
      if (exportOpen || infoModal || tourOpen || draftsOpen || playMode || typing || e.altKey || detailTargetRef.current) return;
      if (k === 'q') setGizmo('select');
      else if (k === 'w') setGizmo('move');
      else if (k === 'e') setGizmo('rotate');
      else if (k === 'r') setGizmo('scale');
      else if (k === 'f') focusSelection();
      else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (k === 'f2') { e.preventDefault(); if (selectedIdRef.current) requestRename(selectedIdRef.current); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
      else if (e.key === '?') setInfoModal('shortcuts');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const openTour = useCallback(() => {
    setExportOpen(false);
    setInfoModal(null);
    setTourIndex(0);
    setTourOpen(true);
  }, []);

  const closeTour = useCallback((markDone: boolean) => {
    setTourOpen(false);
    if (markDone) {
      try { window.localStorage.setItem(TOUR_STORAGE_KEY, 'done'); } catch { /* almacenamiento no disponible */ }
    }
  }, []);

  const tourSteps = useMemo<TourStep[]>(() => [
    {
      id: 'welcome',
      title: 'Bienvenido a TROMAR Engine',
      description: 'Este es tu editor 3D local (Three.js + Rapier 3D). Al abrir empieza limpio para que tú crees o importes tus propios objetos, materiales y animaciones.',
      tip: 'Todo el proyecto (objetos, modelos importados, animaciones, físicas, pintura 3D y mundo) se autoguarda en un único borrador y se restaura al reabrir. Puedes cerrar cualquier panel o sección con el botón «×» y reabrirlo desde el menú Paneles.',
      prepare: () => { setWorkspace('Escena'); },
    },
    {
      id: 'workspaces',
      title: 'Secciones (Workspaces)',
      description: 'Aquí cambias de modo de trabajo: Escena, Modelado 3D, Materiales, Animación, Físicas, Mundo y Exportar. Cada sección abre las herramientas específicas para esa tarea; «Mundo» reúne escenarios por defecto (pastoral-realista, alpino, isla…), cielos, nubes, sol, atmósfera y terrenos.',
      tip: 'Si entras a una sección (por ejemplo Modelado 3D o Exportar), siempre tienes un botón «×» para cerrarla y volver a Escena.',
      target: '[data-tour="topbar-workspaces"]',
      prepare: () => { setWorkspace('Escena'); },
    },
    {
      id: 'panels',
      title: 'Abrir y cerrar paneles',
      description: 'Desde «Paneles» puedes mostrar u ocultar la Jerarquía/Recursos (izquierda), el Inspector (derecha) y el Panel inferior (Timeline, Consola, Curvas, Archivos).',
      tip: 'Además de este menú, cada panel tiene su propia «×» en la esquina superior derecha.',
      target: '[data-tour="topbar-panels"]',
    },
    {
      id: 'outliner',
      title: 'Jerarquía y «+ Añadir»',
      description: 'Aquí ves todos los objetos de tu escena. Pulsa «+ Añadir» para crear cubos, esferas, terrenos, luces, cámaras, grupos o importar un modelo 3D.',
      tip: 'Arrastra un objeto sobre otro para emparentarlo. Haz doble clic en un objeto, recurso o escenario para abrir su editor detallado por piezas; F2 lo renombra.',
      target: '[data-tour="left-panel"]',
      prepare: () => { setWorkspace('Escena'); setPanels((p) => ({ ...p, left: true })); setLeftTab('outliner'); },
    },
    {
      id: 'resources',
      title: 'Recursos e importación 3D',
      description: 'En la pestaña Recursos se guardan tus modelos 3D importados (.glb, .gltf, .obj), texturas (.png, .jpg, .webp) y materiales PBR.',
      tip: 'También puedes arrastrar archivos 3D o imágenes directamente desde tu PC sobre el viewport central.',
      target: '[data-tour="left-panel"]',
      actionLabel: 'Importar modelo 3D o textura ahora…',
      onAction: () => triggerImport(),
      prepare: () => { setPanels((p) => ({ ...p, left: true })); setLeftTab('resources'); },
    },
    {
      id: 'modeling-bar',
      title: 'Sección Modelado 3D',
      description: 'Al elegir «Modelado 3D», aparece esta barra rápida con «Importar 3D», botones para añadir primitivas (+ Cubo, + Esfera, + Terreno, + Icoesfera, + Cuña, + Tubo, + Nudo toroidal) y el botón «×» para volver a Escena.',
      tip: 'Formatos 3D soportados ahora: GLB, GLTF y OBJ. (FBX se añadirá en Fase 2 nativa).',
      target: '[data-tour="workspace-bar"]',
      prepare: () => { setWorkspace('Modelado 3D'); setPanels((p) => ({ ...p, right: true })); },
    },
    {
      id: 'gizmos',
      title: 'Herramientas del Viewport',
      description: 'Usa estos botones o teclas rápidas para manipular objetos: Q (Seleccionar), W (Mover), E (Rotar), R (Escalar), F (Enfocar) y el cambio entre espacio Local y Mundo.',
      tip: 'Arrastra con clic izquierdo para orbitar, clic derecho para desplazar la cámara y la rueda para hacer zoom.',
      target: '[data-tour="viewport-tools"]',
    },
    {
      id: 'vista',
      title: 'Vista y modos de render',
      description: 'Abre «Vista» para alternar entre Perspectiva y Ortográfica, modos Sólido / Alámbrico / Renderizado (con sombras e iluminación IBL), rejilla y captura PNG.',
      target: '[data-tour="viewport-vista"]',
    },
    {
      id: 'inspector',
      title: 'Inspector, Materiales y Físicas',
      description: 'El panel derecho muestra los parámetros del objeto seleccionado: transformación, geometría paramétrica, material PBR, físicas Rapier y keyframes. Ciérralo cuando quieras con «×».',
      target: '[data-tour="right-panel"]',
      prepare: () => { setWorkspace('Escena'); setPanels((p) => ({ ...p, right: true })); },
    },
    {
      id: 'bottom',
      title: 'Timeline, Curvas, Consola y Archivos',
      description: 'El panel inferior reúne la Línea de Tiempo (con zoom 1×–4× y keyframes), el Editor de Curvas interactivo, la Consola de eventos y la vista del proyecto .tromar.',
      target: '[data-tour="bottom-panel"]',
      prepare: () => { setPanels((p) => ({ ...p, bottom: true })); setBottomTab('timeline'); },
    },
    {
      id: 'export',
      title: 'Guardar y Exportar',
      description: 'Desde «Exportar» (Ctrl+E) puedes validar tu escena y generar archivos reales: proyecto .tromar, GLB (glTF 2.0), OBJ+MTL con texturas, ZIP o carpeta local.',
      tip: 'Ya estás listo. Puedes volver a abrir esta guía cuando quieras desde el botón «Guía» de la barra superior.',
      target: '[data-tour="topbar-export"]',
    },
  ], [triggerImport]);

  /* ---------------- barra contextual del viewport ---------------- */
  const wsBtn = 'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[10px] font-semibold transition-colors disabled:pointer-events-none disabled:opacity-35';
  const closeWsBtn = (
    <button type="button" onClick={() => changeWorkspace('Escena')} title="Cerrar sección y volver a Escena" aria-label={`Cerrar sección ${workspace}`}
      className="ml-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.1] hover:text-white">
      <X size={13} />
    </button>
  );
  const physicsBodyCount = doc.nodes.filter((n) => n.kind === 'mesh' && n.physicsEnabled).length;

  const workspaceBar = workspace === 'Modelado 3D' ? (
    <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
      <Cuboid size={13} className="shrink-0 text-violet-300" />
      <span className="hidden font-semibold text-white sm:inline">Modelado 3D</span>
      <span className="mx-0.5 h-4 w-px shrink-0 bg-white/10" />
      <button type="button" onClick={triggerImport} title="Importar modelo 3D (.glb, .gltf, .obj) o textura (.png, .jpg, .webp)"
        className={`${wsBtn} bg-violet-600 text-white hover:bg-violet-500`}>
        <Upload size={11} /> Importar 3D
      </button>
      <button type="button" onClick={() => addPrimitive('box')} className={`${wsBtn} bg-ink-700 text-slate-200 hover:bg-ink-650`}>+ Cubo</button>
      <button type="button" onClick={() => addPrimitive('sphere')} className={`${wsBtn} bg-ink-700 text-slate-200 hover:bg-ink-650`}>+ Esfera</button>
      <button type="button" onClick={() => addPrimitive('terrain')} title="Añadir terreno procedural (relieve fBm editable)" className={`${wsBtn} hidden bg-ink-700 text-slate-200 hover:bg-ink-650 sm:inline-flex`}>+ Terreno</button>
      <button type="button" onClick={() => addPrimitive('icosphere')} title="Añadir icoesfera (esfera de triángulos estilo Blender)" className={`${wsBtn} hidden bg-ink-700 text-slate-200 hover:bg-ink-650 md:inline-flex`}>+ Icoesfera</button>
      <button type="button" onClick={() => addPrimitive('wedge')} title="Añadir cuña / rampa (prisma triangular extruido)" className={`${wsBtn} hidden bg-ink-700 text-slate-200 hover:bg-ink-650 md:inline-flex`}>+ Cuña</button>
      <button type="button" onClick={() => addPrimitive('tube')} title="Añadir tubo hueco (perfil torneado con grosor)" className={`${wsBtn} hidden bg-ink-700 text-slate-200 hover:bg-ink-650 lg:inline-flex`}>+ Tubo</button>
      <button type="button" onClick={() => addPrimitive('torusknot')} title="Añadir nudo toroidal (nudo trenzado paramétrico)" className={`${wsBtn} hidden bg-ink-700 text-slate-200 hover:bg-ink-650 lg:inline-flex`}>+ Nudo</button>
      {selected && selected.kind === 'mesh' && selected.primitive !== 'model' && (
        <span className="hidden font-mono text-[10px] text-slate-400 md:inline">
          · {(selected.vertices ?? 0).toLocaleString('es')} vért · {(selected.polygons ?? 0).toLocaleString('es')} tri
        </span>
      )}
      {closeWsBtn}
    </div>
  ) : workspace === 'Materiales' ? (
    <div className="flex items-center gap-2 text-[11px] text-slate-300">
      <span className="h-4 w-4 shrink-0 rounded border border-white/20" style={{ background: activeMaterial?.color ?? '#3a4358' }} />
      {activeMaterial ? (
        <>
          <span className="max-w-[140px] truncate font-semibold text-white">{activeMaterial.name}</span>
          <span className="hidden font-mono text-[10px] text-slate-500 sm:inline">M {activeMaterial.metalness.toFixed(2)} · R {activeMaterial.roughness.toFixed(2)} · {doc.nodes.filter((n) => n.materialId === activeMaterial.id).length} nodo(s)</span>
        </>
      ) : <span className="text-slate-400">Sin material activo</span>}
      {closeWsBtn}
    </div>
  ) : workspace === 'Animación' ? (
    <div className="flex items-center gap-1.5">
      <button type="button" aria-label={playing ? 'Pausar animación' : 'Reproducir animación'} title={playing ? 'Pausar animación (Espacio)' : 'Reproducir animación (Espacio)'}
        onClick={() => togglePlay()} disabled={!doc.keyframes.length}
        className={`${wsBtn} w-6 justify-center bg-violet-600 text-white hover:bg-violet-500`}>
        {playing ? <Pause size={12} /> : <Play size={12} />}
      </button>
      <button type="button" aria-label="Insertar keyframe" title="Insertar keyframe del objeto seleccionado en el cabezal"
        onClick={() => selected && addKeyframe(selected.id)} disabled={!selected}
        className={`${wsBtn} w-6 justify-center bg-ink-700 text-slate-200 hover:bg-ink-650`}>
        <DiamondPlus size={13} />
      </button>
      <span className="font-mono text-[10px] text-slate-200">{playhead.toFixed(2)} s</span>
      <span className="hidden font-mono text-[10px] text-slate-500 sm:inline">/ {TIMELINE_DURATION.toFixed(0)} s · {doc.keyframes.length} clave(s)</span>
      {closeWsBtn}
    </div>
  ) : workspace === 'Físicas' ? (
    <div className="flex items-center gap-1.5">
      {simRunning ? (
        <button type="button" aria-label="Detener simulación" onClick={() => stopSim(false)}
          className={`${wsBtn} bg-ink-700 text-slate-100 hover:bg-ink-650`}>Detener</button>
      ) : (
        <button type="button" aria-label="Iniciar simulación" onClick={() => void startSim()} disabled={simStarting || physicsBodyCount === 0}
          title={physicsBodyCount === 0 ? 'Activa las físicas en al menos una malla' : 'Iniciar simulación Rapier'}
          className={`${wsBtn} bg-violet-600 text-white hover:bg-violet-500`}>
          <Play size={11} /> {simStarting ? 'Iniciando…' : 'Iniciar'}
        </button>
      )}
      <button type="button" aria-label="Restaurar poses" title="Restaurar las poses previas a la simulación" onClick={() => stopSim(true)} disabled={!canRestore || simStarting}
        className={`${wsBtn} w-6 justify-center bg-ink-700 text-slate-200 hover:bg-ink-650`}>
        <RotateCcw size={12} />
      </button>
      <span className="font-mono text-[10px] text-slate-400">
        {simRunning ? `${simBodies} cuerpo(s) · ${simTime.toFixed(2)} s` : `${physicsBodyCount} cuerpo(s) listos`}
      </span>
      {closeWsBtn}
    </div>
  ) : workspace === 'Toolbox' ? (
    <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
      <Cuboid size={13} className="shrink-0 text-violet-300" />
      <span className="hidden font-semibold text-white sm:inline">Modelos de comunidad</span>
      <span className="mx-0.5 h-4 w-px shrink-0 bg-white/10" />
      <button type="button" onClick={triggerImport} className={`${wsBtn} bg-violet-600 text-white hover:bg-violet-500`}>
        <Upload size={11} /> Importar
      </button>
      {toolboxItemId && <span className="hidden truncate font-mono text-[10px] text-emerald-200 md:inline">· {TOOLBOX_ITEMS.find((i) => i.id === toolboxItemId)?.label}</span>}
      {closeWsBtn}
    </div>
  ) : workspace === 'Mundo' ? (
    <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
      <Globe2 size={13} className="shrink-0 text-emerald-300" />
      <span className="hidden font-semibold text-white sm:inline">Mundo</span>
      <span className="mx-0.5 h-4 w-px shrink-0 bg-white/10" />
      <button type="button" onClick={() => applyWorldPreset('pastoral')} title="Aplicar el mundo pastoral-realista por defecto (pradera, árboles, sol y nubes)"
        className={`${wsBtn} bg-emerald-600 text-white hover:bg-emerald-500`}>
        Pastoral-realista
      </button>
      <button type="button" onClick={() => changeWorkspace('Escena')} title="Volver a Escena"
        className={`${wsBtn} bg-ink-700 text-slate-200 hover:bg-ink-650`}>
        Escena
      </button>
      <span className="hidden truncate font-mono text-[10px] text-slate-400 md:inline">
        {skyPresetLabel(currentWorld.skyPreset)} · {currentWorld.cloudsEnabled ? 'con nubes' : 'sin nubes'}
      </span>
      {closeWsBtn}
    </div>
  ) : null;

  /* ---------------- render ---------------- */
  const statusText = playMode ? 'Play Mode activo' : recording ? 'Grabando video' : simRunning ? 'Simulación física en curso' : playing ? 'Reproduciendo animación' : 'Listo';

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-950 text-slate-100">
      <TopBar
        workspace={workspace} onWorkspace={changeWorkspace}
        projectName={doc.projectName} dirty={dirty} stats={null}
        nodeCount={doc.nodes.length} resourceCount={doc.resources.length + doc.materials.length}
        canUndo={hist.undo} canRedo={hist.redo} canPaste={canPaste} hasSelection={!!selected}
        panels={panels} onTogglePanel={togglePanel} bottomTab={bottomTab} onOpenBottomTab={openBottomTab}
        gridOn={gridOn} onToggleGrid={() => setGridOn((v) => !v)} showStats={showStats} onToggleShowStats={() => setShowStats((v) => !v)}
        onResetLayout={resetLayout} onSave={() => void save()} onSaveAs={() => void saveAs()} onNewProject={newProject} onOpenProject={openProject}
        onOpenExport={() => setExportOpen(true)} onOpenConsole={() => openBottomTab('console')}
        onUndo={undo} onRedo={redo} onCut={cutSelected} onCopy={copySelected} onPaste={paste} onDuplicate={duplicateSelected} onDelete={deleteSelected}
        onRename={() => { if (selected) requestRename(selected.id); }}
        onImport={triggerImport} onCapture={capture} onFullscreen={toggleFullscreen} onShowInfo={setInfoModal}
        onOpenTour={openTour}
        onLoadTestScene={loadTestScene}
        playMode={playMode}
        onTogglePlayMode={togglePlayMode}
        recording={recording}
        recSeconds={recSeconds}
        recSupported={recSupported}
        onToggleRecord={toggleRecord}
        onOpenDrafts={openDrafts}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="relative flex min-h-0 w-full max-w-full flex-1 flex-col overflow-hidden p-1.5 sm:p-2">
        <div className="relative flex min-h-0 flex-1 gap-1">
          {isMobile && ((panels.left) || (panels.right && workspace !== 'Exportar')) && (
            <div
              className="fixed inset-x-0 bottom-0 top-12 z-30 bg-black/50 backdrop-blur-[1px]"
              onClick={() => setPanels((p) => ({ ...p, left: false, right: false }))}
              aria-hidden="true"
            />
          )}

          {panels.left && (
            <>
              <aside
                style={isMobile ? undefined : { width: leftW }}
                className={isMobile
                  ? 'fixed bottom-2 left-2 top-14 z-40 flex min-h-0 w-[min(320px,calc(100vw-16px))] flex-col shadow-panel'
                  : 'flex min-h-0 shrink-0 flex-col'}
              >
                <LeftPanel
                  tab={leftTab} onTab={setLeftTab}
                  doc={doc} selectedId={selectedId} renamingId={renamingId} activeMaterialId={activeMaterialId}
                  onSelect={selectNode} onToggleVisible={toggleVisible} onToggleLock={toggleLock}
                  onAddPrimitive={addPrimitive} onAddEntity={addEntity} onReparent={reparent}
                  onRequestRename={requestRename} onRenameCommit={commitRename} onRenameCancel={() => setRenamingId(null)}
                  onImport={triggerImport} onInstantiateModel={instantiateModel} onDeleteResource={deleteResource}
                  onApplyTexture={applyTexture} onOpenMaterial={openMaterial}
                  onCreateMaterial={() => createMaterial(false)} onUpdateMaterial={updateMaterial} onDeleteMaterial={deleteMaterial}
                  onOpenWorkspace={changeWorkspace}
                  onDeleteNode={deleteNodeById} onClearScene={clearScene}
                  onOpenDetail={openNodeDetail} onOpenResourceDetail={openResourceDetail}
                  onClose={() => togglePanel('left')}
                />
              </aside>
              {!isMobile && (
                <div role="separator" aria-orientation="vertical" title="Arrastra para redimensionar" onPointerDown={startResize('left')}
                  className="w-1 shrink-0 cursor-col-resize rounded-full transition-colors hover:bg-violet-500/60 active:bg-violet-500" />
              )}
            </>
          )}

          {workspace === 'Exportar' ? (
            <ExportPanel variant="workspace" doc={doc} onClose={() => changeWorkspace('Escena')} onLog={log} onToast={pushToast} />
          ) : (
            <Viewport
              ref={viewportRef}
              doc={viewportDoc}
              workspace={workspace}
              selectedId={selectedId}
              gizmo={gizmo}
              space={space}
              viewMode={viewMode}
              projection={projection}
              gridOn={gridOn}
              transformLocked={simLocked || !!selected?.locked}
              showStats={showStats}
              stats={null}
              workspaceBar={workspaceBar}
              onSelect={selectNode}
              onTransformStart={onTransformStart}
              onTransformChange={onTransformChange}
              onTransformEnd={onTransformEnd}
              onGizmoSelect={setGizmo}
              onToggleSpace={toggleSpace}
              onStats={publishStats}
              onViewMode={changeViewMode}
              onProjection={setProjection}
              onToggleGrid={() => setGridOn((v) => !v)}
              onFocus={focusSelection}
              onResetCamera={resetCamera}
              onCapture={capture}
              onError={(msg) => { log('error', `[Viewport] ${msg}`); pushToast('WebGL no disponible en este navegador', 'error'); }}
              onDropFiles={(files) => void handleImportFiles(files)}
              onLoadTestScene={loadTestScene}
              onDoubleClick={(id) => { if (id) openNodeDetail(id); }}
              paintHint={paintPhysicsMode
                ? `Pincel 3D profundo · ${paintErase ? 'Borrador' : paintLayer === 'physics' ? 'Física' : paintLayer === 'collision' ? 'Colisión' : 'Física + Colisión'} (${paintRadius.toFixed(2)} m) · Esc para salir`
                : sculptBrush !== 'none'
                  ? `Escultura 3D · ${sculptBrush} (${sculptRadius.toFixed(2)} m${sculptSymmetryX ? ' · Sim. X' : ''}) · Esc para salir`
                  : workspace === 'Toolbox' && (toolboxItemId || toolboxBrushMode === 'erase')
                    ? `Modelos de comunidad · ${toolboxBrushMode === 'erase' ? 'Borrar' : `${toolboxBrushMode === 'scatter' ? 'Scatter' : 'Colocar'}: ${TOOLBOX_ITEMS.find((i) => i.id === toolboxItemId)?.label ?? ''}`}`
                    : null}
              playMode={playMode}
              onExitPlayMode={stopPlayMode}
              thirdPerson={thirdPerson}
              onToggleThirdPerson={toggleThirdPerson}
              onPlayAttack={handlePlayAttack}
              onPlayGrab={handlePlayGrab}
              grabMode={grabMode}
              onToggleGrabMode={toggleGrabMode}
              carryingObject={carryingObject}
              recording={recording}
              recSeconds={recSeconds}
            />
          )}

          {playMode && (
            <GameHudOverlay
              hud={{ ...DEFAULT_GAME_HUD, ...(doc.hud ?? {}) }}
              status={gameStatus}
              hp={playerHp}
              maxHp={playerMaxHp}
              stamina={playerStamina}
              score={playerScore}
              inventory={playerInventory}
              dialogue={gameDialogue}
              onStart={() => setGameStatus('playing')}
              onTogglePause={() => setGameStatus((s) => (s === 'paused' ? 'playing' : 'paused'))}
              onRestart={() => { stopPlayMode(); window.setTimeout(() => startPlayMode(), 60); }}
              onSaveProgress={() => {
                savePlayerState(doc.projectName, {
                  activeSceneId: doc.activeSceneId, hp: playerHp, maxHp: playerMaxHp,
                  stamina: playerStamina, score: playerScore, inventory: playerInventory,
                });
                pushToast('Partida guardada', 'success');
              }}
              onLoadProgress={() => {
                const sv = loadPlayerState(doc.projectName);
                if (!sv) { pushToast('No hay partida guardada', 'warn'); return; }
                setPlayerHp(sv.hp); setPlayerMaxHp(sv.maxHp); setPlayerStamina(sv.stamina);
                setPlayerScore(sv.score); setPlayerInventory(sv.inventory);
                setGameStatus('playing');
                pushToast('Partida cargada', 'success');
              }}
              onExit={stopPlayMode}
            />
          )}

          {panels.right && workspace !== 'Exportar' && (
            <>
              {!isMobile && (
                <div role="separator" aria-orientation="vertical" title="Arrastra para redimensionar" onPointerDown={startResize('right')}
                  className="w-1 shrink-0 cursor-col-resize rounded-full transition-colors hover:bg-violet-500/60 active:bg-violet-500" />
              )}
              <aside
                data-tour="right-panel"
                style={isMobile ? undefined : { width: rightW }}
                className={isMobile
                  ? 'fixed bottom-2 right-2 top-14 z-40 flex min-h-0 w-[min(336px,calc(100vw-16px))] flex-col shadow-panel'
                  : 'flex min-h-0 shrink-0 flex-col'}
              >
                {workspace === 'Juego' ? (
                  <GamePanel
                    doc={doc}
                    selectedId={selectedId}
                    onUpdateDoc={(fn) => commitDoc(fn)}
                    onSwitchScene={switchSceneSlot}
                    onCreateScene={(name) => {
                      const newId = uid('scene');
                      commitDoc((d) => {
                        const { scenes, activeSceneId } = ensureSceneSlots(d);
                        const saved = scenes.map((s) => (
                          s.id === activeSceneId ? { ...s, nodes: d.nodes, keyframes: d.keyframes, world: d.world, render: d.render } : s
                        ));
                        return {
                          ...d,
                          scenes: [...saved, { id: newId, name, nodes: [], keyframes: [], world: d.world, render: d.render }],
                          activeSceneId: newId,
                          nodes: [],
                          keyframes: [],
                        };
                      });
                      setSelectedId('');
                      pushToast(`Escena «${name}» creada`, 'success');
                    }}
                    onDeleteScene={(sceneId) => {
                      commitDoc((d) => {
                        const { scenes, activeSceneId } = ensureSceneSlots(d);
                        if (scenes.length <= 1) return d;
                        const remaining = scenes.filter((s) => s.id !== sceneId);
                        const nextActive = sceneId === activeSceneId ? remaining[0] : remaining.find((s) => s.id === activeSceneId) ?? remaining[0];
                        return {
                          ...d,
                          scenes: remaining,
                          activeSceneId: nextActive.id,
                          nodes: nextActive.nodes,
                          keyframes: nextActive.keyframes,
                        };
                      });
                      pushToast('Escena eliminada');
                    }}
                    onCreatePrefabFromSelected={() => {
                      if (!selectedId) return;
                      const pf = createPrefabFromNode(docRef.current, selectedId);
                      if (!pf) return;
                      commitDoc((d) => ({
                        ...d,
                        prefabs: [...(d.prefabs ?? []), pf],
                        nodes: d.nodes.map((n) => (n.id === selectedId ? { ...n, prefabId: pf.id } : n)),
                      }));
                      pushToast(`Prefab «${pf.name}» creado`, 'success');
                    }}
                    onInstantiatePrefab={(prefabId) => {
                      const pf = (docRef.current.prefabs ?? []).find((x) => x.id === prefabId);
                      if (!pf) return;
                      let newRoot = '';
                      commitDoc((d) => {
                        const res = instantiatePrefab(d, pf, { x: 1.5, y: 0, z: 0 });
                        newRoot = res.rootId;
                        return { ...d, nodes: res.nodes };
                      });
                      if (newRoot) setSelectedId(newRoot);
                      pushToast(`Instancia de «${pf.name}» añadida`, 'success');
                    }}
                    onSyncPrefabFromSelected={() => {
                      const sel = docRef.current.nodes.find((n) => n.id === selectedId);
                      if (!sel?.prefabId) return;
                      commitDoc((d) => syncPrefabInstances(d, sel.prefabId!, sel.id));
                      pushToast('Todas las instancias del prefab sincronizadas', 'success');
                    }}
                    onDeletePrefab={(prefabId) => {
                      commitDoc((d) => ({ ...d, prefabs: (d.prefabs ?? []).filter((x) => x.id !== prefabId) }));
                      pushToast('Prefab eliminado');
                    }}
                    onApplyQualityPreset={(preset) => updateRenderSettings({ ...QUALITY_PRESET_SETTINGS[preset] })}
                    onUpdateRender={updateRenderSettings}
                    onTestSound={(resId) => {
                      const res = docRef.current.resources.find((r) => r.id === resId && r.category === 'Audio');
                      if (res) void audioRef.current?.playResource3D('preview', res, { x: 0, y: 0, z: 0 }, { volume: 0.9, pitch: 1, loop: false, maxDistance: 50, bus: 'sfx' });
                    }}
                    onSavePlayerProgress={() => {
                      savePlayerState(doc.projectName, {
                        activeSceneId: doc.activeSceneId, hp: playerHp, maxHp: playerMaxHp,
                        stamina: playerStamina, score: playerScore, inventory: playerInventory,
                      });
                      pushToast('Partida del jugador guardada', 'success');
                    }}
                    onResetPlayerProgress={() => {
                      setPlayerHp(100); setPlayerStamina(100); setPlayerScore(0); setPlayerInventory([]);
                      pushToast('Estadísticas del jugador reiniciadas');
                    }}
                  />
                ) : workspace === 'Mundo' ? (
                  <WorldPanel
                    world={currentWorld}
                    render={doc.render ?? DEFAULT_RENDER_SETTINGS}
                    detailed={uiMode === 'detailed'}
                    onApplyPreset={applyWorldPreset}
                    onApplySky={applySky}
                    onApplyClouds={applyClouds}
                    onApplyTerrain={applyTerrainPreset}
                    onUpdateWorld={updateWorld}
                    onUpdateRender={updateRenderSettings}
                    onToggleBiome={(nodeId, enabled) => patchNode(nodeId, { biomeEnabled: enabled })}
                    grassPaintMode={grassPaintMode}
                    onGrassPaintMode={setGrassPaintMode}
                    onAddGrassNode={() => addPrimitive('grass')}
                    onClose={() => changeWorkspace('Escena')}
                  />
                ) : workspace === 'Toolbox' ? (
                  <ToolboxPanel
                    doc={doc}
                    selectedNode={selected}
                    world={currentWorld}
                    render={doc.render ?? DEFAULT_RENDER_SETTINGS}
                    activeMaterial={activeMaterial}
                    activeItemId={toolboxItemId}
                    onSelectItem={setToolboxItemId}
                    brushMode={toolboxBrushMode}
                    onBrushMode={setToolboxBrushMode}
                    scatterRadius={scatterRadius}
                    onScatterRadius={setScatterRadius}
                    scatterDensity={scatterDensity}
                    onScatterDensity={setScatterDensity}
                    onQuickPlaceCenter={(item) => placeToolboxItemAt(item, { x: 0, y: 0, z: 0 })}
                    onToggleBiome={(nodeId, enabled) => patchNode(nodeId, { biomeEnabled: enabled })}
                    onApplySky={applySky}
                    onApplyClouds={applyClouds}
                    onApplyWorldPreset={applyWorldPreset}
                    onUpdateWorld={updateWorld}
                    onUpdateRender={updateRenderSettings}
                    onUseCommunityItem={(it) => { void useCommunityItem(it); }}
                    onImportToProject={triggerImport}
                    onOpenWorld={() => changeWorkspace('Mundo')}
                    onClose={() => changeWorkspace('Escena')}
                  />
                ) : workspace === 'Modelado 3D' ? (
                  <ModelingPanel
                    doc={doc}
                    selectedNode={selected}
                    editSubMode={editSubMode}
                    onEditSubMode={setEditSubMode}
                    sculptBrush={sculptBrush}
                    onSculptBrush={setSculptBrush}
                    sculptRadius={sculptRadius}
                    onSculptRadius={setSculptRadius}
                    sculptStrength={sculptStrength}
                    onSculptStrength={setSculptStrength}
                    sculptSymmetryX={sculptSymmetryX}
                    onSculptSymmetryX={setSculptSymmetryX}
                    onAddPrimitive={addPrimitive}
                    onImport={triggerImport}
                    onRunMeshOp={handleRunMeshOp}
                    onRebuildSimplify={async (ratio, smooth) => {
                      if (selected) await rebuildMesh(selected.id, ratio, smooth);
                    }}
                    onClose={() => changeWorkspace('Escena')}
                  />
                ) : uiMode === 'easy' && workspace === 'Escena' ? (
                  <EasyPanel
                    doc={doc}
                    selectedNode={selected}
                    paintPhysicsMode={paintPhysicsMode}
                    onTogglePaintPhysics={setPaintPhysicsMode}
                    paintLayer={paintLayer}
                    onPaintLayer={setPaintLayer}
                    paintBounce={paintBounce}
                    onPaintBounce={setPaintBounce}
                    paintFriction={paintFriction}
                    onPaintFriction={setPaintFriction}
                    paintRadius={paintRadius}
                    onPaintRadius={setPaintRadius}
                    paintErase={paintErase}
                    onPaintErase={setPaintErase}
                    onUndoPaintStroke={undoPaintStroke}
                    editSubMode={editSubMode}
                    onEditSubMode={setEditSubMode}
                    sculptBrush={sculptBrush}
                    onSculptBrush={setSculptBrush}
                    sculptRadius={sculptRadius}
                    onSculptRadius={setSculptRadius}
                    sculptStrength={sculptStrength}
                    onSculptStrength={setSculptStrength}
                    onRunMeshOp={handleRunMeshOp}
                    onToggleAutoRig={(id, en) => { void handleToggleAutoRig(id, en); }}
                    onAddCustomRole={addCustomRole}
                    onUpdateWorld={updateWorld}
                    onApplySky={applySky}
                    onUpdateRender={updateRenderSettings}
                    onClearPaintedZones={clearPaintedZones}
                    onOpenDetail={openNodeDetail}
                    onOpenWorld={() => changeWorkspace('Mundo')}
                    onOpenWorkspace={changeWorkspace}
                    onOpenFolders={() => { setPanels((p) => ({ ...p, left: true })); setLeftTab('resources'); }}
                    onSelectNode={selectNode}
                    onPatchNode={(id, patch) => patchNode(id, patch, { coalesce: true })}
                    onApplyPreset={applyAnimPreset}
                    onImport={triggerImport}
                    onAddCube={() => addPrimitive('box')}
                    onDeleteNode={deleteNodeById}
                    onStartPlayMode={startPlayMode}
                    onStartPhysicsSim={() => void startSim()}
                    simRunning={simRunning}
                    onStopPhysicsSim={() => stopSim(false)}
                    onLoadTestScene={loadTestScene}
                    onSwitchToAdvanced={() => setSettingsOpen(true)}
                    onClose={() => togglePanel('right')}
                  />
                ) : workspace === 'Materiales' ? (
                  <MaterialsPanel
                    doc={doc} activeMaterialId={activeMaterialId} selectedNode={selected}
                    onSetActiveMaterial={setActiveMaterial} onUpdateMaterial={updateMaterial}
                    onAddMaterial={() => createMaterial(false)} onDuplicateMaterial={duplicateMaterial} onDeleteMaterial={deleteMaterial}
                    onAssignMaterial={(materialId) => { if (selected) assignMaterial(selected.id, materialId); }}
                    onImportTexture={triggerImport}
                    onClose={() => togglePanel('right')}
                  />
                ) : workspace === 'Físicas' ? (
                  <PhysicsPanel
                    doc={doc} selectedNode={selected}
                    simRunning={simRunning} simStarting={simStarting} simBodies={simBodies} simTime={simTime} simError={simError}
                    gravity={gravity} onGravity={setGravity} ground={ground} onGround={setGround}
                    canRestore={canRestore && !simStarting}
                    onStart={() => void startSim()} onStop={() => stopSim(false)} onRestore={() => stopSim(true)}
                    onSelectNode={selectNode} onUpdateNode={(id, patch) => patchNode(id, patch, { coalesce: true })}
                    paintPhysicsMode={paintPhysicsMode}
                    onTogglePaintPhysics={setPaintPhysicsMode}
                    paintLayer={paintLayer}
                    onPaintLayer={setPaintLayer}
                    paintBounce={paintBounce}
                    onPaintBounce={setPaintBounce}
                    paintFriction={paintFriction}
                    onPaintFriction={setPaintFriction}
                    paintRadius={paintRadius}
                    onPaintRadius={setPaintRadius}
                    paintErase={paintErase}
                    onPaintErase={setPaintErase}
                    onUndoPaintStroke={undoPaintStroke}
                    onClearPaintedZones={clearPaintedZones}
                    onClose={() => togglePanel('right')}
                  />
                ) : workspace === 'Animación' ? (
                  <AnimationPanel
                    doc={doc}
                    selectedNode={selected}
                    playhead={playhead}
                    playing={playing}
                    loop={loop}
                    onLoop={setLoop}
                    onTogglePlay={() => togglePlay()}
                    onSeek={seekTo}
                    onSelectNode={selectNode}
                    onAddKeyframe={addKeyframe}
                    onRemoveKeyframeAt={removeKeyframeAt}
                    onRemoveTrack={removeTrackByNode}
                    onApplyPreset={applyAnimPreset}
                    onLoadTestScene={loadTestScene}
                    onClose={() => togglePanel('right')}
                  />
                ) : (
                  <Inspector
                    node={selected} doc={doc} evalNodes={evaluatedNodes} evalTransform={evalTransform}
                    space={space} playhead={playhead} playing={playing}
                    locked={simLocked || !!selected?.locked}
                    lockedNote={simLocked
                      ? 'Simulación en curso: detén las físicas para editar la transformación.'
                      : selected?.locked ? 'Objeto bloqueado: desbloquéalo en la Jerarquía para transformarlo.' : undefined}
                    physicsLocked={simLocked}
                    onToggleSpace={toggleSpace}
                    onPatch={(patch) => { if (selected) patchNode(selected.id, patch, { coalesce: true }); }}
                    onTransform={handleInspectorTransform}
                    onParams={(patch) => { if (selected) setGeometryParams(selected.id, patch); }}
                    onSelectMaterial={(materialId) => { if (selected) assignMaterial(selected.id, materialId); }}
                    onCreateMaterial={() => createMaterial(true)}
                    onUpdateMaterial={updateMaterial}
                    onOpenMaterials={() => changeWorkspace('Materiales')}
                    onGoPhysics={() => changeWorkspace('Físicas')}
                    onOpenAnimation={() => { changeWorkspace('Animación'); openBottomTab('timeline'); }}
                    onTogglePlay={() => togglePlay()}
                    onAddKeyframe={() => { if (selected) addKeyframe(selected.id); }}
                    onRemoveKeyframeAt={(time) => { if (selected) removeKeyframeAt(selected.id, time); }}
                    onSeek={seekTo}
                    onImport={triggerImport}
                    onAddCube={() => addPrimitive('box')}
                    onDeleteNode={deleteNodeById}
                    onUpdateRender={updateRenderSettings}
                    onResetRender={resetRenderSettings}
                    onAnalyzeNode={analyzeNode}
                    onCreateBoneRig={createBoneRig}
                    onRebuildMesh={rebuildMesh}
                    onExportSingle={exportSingle}
                    hardwareInfo={hardwareInfo}
                    onStartPlayMode={startPlayMode}
                    detailedMode={uiMode === 'detailed'}
                    onOpenWorld={() => changeWorkspace('Mundo')}
                    onOpenDetail={() => { if (selected) openNodeDetail(selected.id); }}
                    onClearPaintedZones={() => { if (selected) clearPaintedZones(selected.id); }}
                    onAddCustomRole={addCustomRole}
                    onClose={() => togglePanel('right')}
                  />
                )}
              </aside>
            </>
          )}
        </div>

        {panels.bottom && (
          <>
            {!isMobile && (
              <div role="separator" aria-orientation="horizontal" title="Arrastra para redimensionar" onPointerDown={startResize('bottom')}
                className="mt-1 h-1 shrink-0 cursor-row-resize rounded-full transition-colors hover:bg-violet-500/60 active:bg-violet-500" />
            )}
            <div style={{ height: isMobile ? 'min(220px, 42dvh)' : bottomH }} className="mt-1 shrink-0">
              <BottomPanel
                tab={bottomTab} onTab={setBottomTab}
                doc={doc} selectedId={selectedId} onSelect={selectNode}
                playhead={playhead} onPlayhead={seekTo}
                playing={playing} onPlaying={(v) => togglePlay(v)}
                loop={loop} onLoop={setLoop}
                logs={logs} onClearLogs={() => setLogs([])}
                onAddKeyframe={addKeyframe} onRemoveKeyframe={removeKeyframeAt} onRemoveTrack={removeTrackByNode}
                onUpdateKeyframe={updateKeyframe} onBeginEdit={() => pushHistory('curvas', true)}
                onClose={() => togglePanel('bottom')}
              />
            </div>
          </>
        )}
      </main>

      {/* Barra de estado (respeta el área segura inferior en Android/iOS) */}
      <footer
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        className="flex min-h-[1.75rem] shrink-0 select-none items-center gap-2 overflow-hidden whitespace-nowrap border-t border-line bg-ink-900 px-3 text-[10px] text-slate-500"
      >
        <span className="flex shrink-0 items-center gap-1.5 text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {statusText}</span>
        <span className="text-slate-700">|</span>
        <span className="shrink-0">Workspace: <span className="text-slate-300">{workspace}</span></span>
        <span className="hidden text-slate-700 sm:inline">|</span>
        <span className="hidden truncate sm:inline">Selección: <span className="text-slate-300">{selected?.name ?? '—'}</span></span>
        <div className="ml-auto flex shrink-0 items-center gap-2 font-mono text-[10px]">
          <span className="hidden md:inline">{doc.nodes.length} obj · {doc.keyframes.length} claves · {doc.resources.length} rec</span>
          <span className="hidden h-1.5 w-1.5 rounded-full bg-emerald-400 lg:block" />
          <span className="hidden lg:inline">WebGL2 + Rapier3D · core Rust disponible</span>
        </div>
      </footer>

      {/* Modal de exportación */}
      {exportOpen && (
        <ExportPanel variant="modal" doc={doc} onClose={() => setExportOpen(false)} onLog={log} onToast={pushToast} />
      )}

      {/* Guía interactiva paso a paso */}
      <TourGuide
        open={tourOpen}
        steps={tourSteps}
        index={tourIndex}
        onChangeIndex={setTourIndex}
        onClose={closeTour}
      />

      {/* Editor detallado por piezas (doble clic en objeto / recurso / escenario) */}
      <DetailEditor
        doc={doc}
        target={detailTarget}
        detailed={uiMode === 'detailed'}
        onClose={() => setDetailTarget(null)}
        onOpenNode={openNodeDetail}
        onOpenResource={openResourceDetail}
        onPatchNode={patchNode}
        onSetParams={setGeometryParams}
        onAssignMaterial={assignMaterial}
        onUpdateMaterial={updateMaterial}
        onApplyPreset={applyAnimPreset}
        onRemoveTrack={removeTrackByNode}
        onCreateBoneRig={(id) => { void createBoneRig(id); }}
        onToggleAutoRig={(id, en) => { void handleToggleAutoRig(id, en); }}
        onGetModelClips={(id) => viewportRef.current?.getModelClips(id) ?? []}
        onListSubmeshes={(id) => viewportRef.current?.listSubmeshes(id) ?? []}
        onOpenPaintMode={(id) => { selectNode(id); setPaintPhysicsMode(true); changeWorkspace('Físicas'); }}
        onOpenSculptMode={(id) => { selectNode(id); setSculptBrush('raise'); changeWorkspace('Modelado 3D'); }}
        onInstantiateResource={(resId) => { instantiateModel(resId); setDetailTarget(null); }}
        onDeleteNode={deleteNodeById}
        onExportSingle={(id, fmt) => { void exportSingle(id, fmt); }}
        onAddCustomRole={addCustomRole}
      />

      {/* Gestor de borradores locales (IndexedDB) */}
      <DraftsModal
        open={draftsOpen}
        drafts={draftsList}
        loading={draftsLoading}
        currentNodeCount={doc.nodes.length}
        onClose={() => setDraftsOpen(false)}
        onOpenDraft={(id, pwd) => void openDraftById(id, pwd)}
        onSaveSnapshot={(pwd) => void saveDraftSnapshot(pwd)}
        onDeleteIds={(ids) => void handleDeleteDraftIds(ids)}
        onClearAll={() => void handleClearAllDrafts()}
      />

      {/* Configuraciones (Modo Fácil / Medio / Detallado) */}
      <SettingsModal
        open={settingsOpen}
        uiMode={uiMode}
        onChangeUiMode={changeUiMode}
        renderSettings={doc.render ?? DEFAULT_RENDER_SETTINGS}
        onUpdateRender={updateRenderSettings}
        deviceProfile={settingsOpen ? viewportRef.current?.getDeviceProfile() ?? null : null}
        onApplyRecommended={applyRecommendedRender}
        showStats={showStats}
        onToggleShowStats={() => setShowStats((v) => !v)}
        gridOn={gridOn}
        onToggleGrid={() => setGridOn((v) => !v)}
        onOpenDrafts={openDrafts}
        onOpenTour={openTour}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Modales informativos */}
      {infoModal && (
        <div className="fixed inset-0 z-[110] grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setInfoModal(null)}>
          <div role="dialog" aria-modal="true" className="fade-up w-full max-w-md overflow-hidden rounded-2xl border border-line-strong bg-ink-875 shadow-panel" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              {infoModal === 'about' ? <Info size={15} className="text-violet-300" /> : <Keyboard size={15} className="text-violet-300" />}
              <h3 className="flex-1 text-xs font-semibold uppercase tracking-[0.09em] text-slate-200">{infoModal === 'about' ? 'Acerca de TROMAR' : 'Atajos de teclado'}</h3>
              <button type="button" onClick={() => setInfoModal(null)} aria-label="Cerrar" className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white/[0.07] hover:text-white"><X size={15} /></button>
            </div>
            <div className="p-4">
              {infoModal === 'about' ? (
                <>
                  <div className="flex items-center gap-2.5">
                    <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 shadow-glow"><Settings size={17} className="text-white" /></div>
                    <div>
                      <p className="text-sm font-bold text-white">TROMAR Engine <span className="font-mono text-[10px] font-normal text-slate-400">v0.4.0</span></p>
                      <p className="text-[11px] text-slate-400">Editor 3D WebGL · lógica real en el frontend</p>
                    </div>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                    Escena 3D con Three.js, materiales PBR, animación por keyframes con curvas, físicas Rapier, importación de GLB/GLTF/OBJ y texturas, exportación real a GLB, OBJ+MTL, ZIP y proyectos <span className="font-mono text-slate-300">.tromar</span>. Todo se ejecuta localmente en tu navegador.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {['Three.js · WebGL', 'React + TS + Tailwind', 'Rapier 3D', 'GLTF/OBJ · fflate', 'Rust · wgpu (Fase 2)'].map((t) => (
                      <span key={t} className="rounded-md border border-line bg-ink-925 px-2 py-1 font-mono text-[10px] text-slate-300">{t}</span>
                    ))}
                  </div>
                  <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500"><BookOpen size={12} className="mt-0.5 shrink-0" /> Puente nativo futuro: <span className="font-mono text-slate-400">ui-shell/src/bridge/nativeBridge.ts</span> y <span className="font-mono text-slate-400">core-engine-rust/crates/tromar-bridge</span>.</p>
                </>
              ) : (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {SHORTCUTS.map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between gap-2 rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
                      <span className="text-[11px] text-slate-300">{label}</span>
                      <kbd className="shrink-0 rounded border border-line-strong bg-ink-800 px-1.5 py-0.5 font-mono text-[10px] text-violet-200">{key}</kbd>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex justify-end border-t border-line px-4 py-3">
              <Button variant="primary" onClick={() => setInfoModal(null)}>Entendido</Button>
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="pointer-events-none fixed bottom-10 right-4 z-[130] flex flex-col items-end gap-1.5">
        {toasts.map((t) => (
          <div key={t.id} className="toast-in flex max-w-xs items-center gap-2 rounded-lg border border-line-strong bg-ink-800/95 px-3 py-2 text-[11px] text-slate-200 shadow-pop backdrop-blur">
            {t.tone === 'success' ? <CheckCircle2 size={14} className="shrink-0 text-emerald-300" /> : t.tone === 'warn' || t.tone === 'error' ? <TriangleAlert size={14} className="shrink-0 text-amber-300" /> : <Info size={14} className="shrink-0 text-violet-300" />}
            <span className="min-w-0 break-words">{t.text}</span>
          </div>
        ))}
      </div>

      {/* Entradas de archivo ocultas */}
      <input ref={importInputRef} type="file" multiple accept=".glb,.gltf,.obj,.png,.jpg,.jpeg,.webp,.mp3,.ogg,.wav" aria-label="Importar recursos" className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void handleImportFiles(files);
        }} />
      <input ref={openInputRef} type="file" accept=".tromar,application/json" aria-label="Abrir proyecto" className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void handleOpenFile(file);
        }} />
      {importing && (
        <div className="pointer-events-none fixed bottom-10 left-1/2 z-[130] -translate-x-1/2 rounded-lg border border-line-strong bg-ink-800/95 px-3 py-1.5 text-[11px] text-slate-200 shadow-pop">
          Importando recursos…
        </div>
      )}
      <UpdateBanner />
    </div>
  );
}
