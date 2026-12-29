import { useState, type ReactNode } from 'react';
import {
  Atom, Bone, Box, Camera, Code2, Cpu, Download, Globe2, Layers, Lightbulb, Loader2, Move, Palette, Pause, Play, Plus, SlidersHorizontal, Spline, Sun, Trash2, Upload, Wrench, X,
} from 'lucide-react';
import type { LightType, MaterialDef, PhysicsType, ProjectDoc, RenderSettings, SceneNode, ToneMappingMode, TransformSpace, TransformState } from '../types';
import { PRIMITIVES, PRIMITIVE_LABEL } from '../engine/geometry';
import { LIGHT_LABEL, LIGHT_TYPES, PHYSICS_TYPES, LAYERS, COLLISION_SHAPES } from '../data/options';
import RoleSelect from './RoleSelect';
import { DEFAULT_RENDER_SETTINGS, worldPoseOf } from '../engine/project';
import { trackForNode, findKeyframeAt, TIMELINE_DURATION } from '../engine/animation';
import { SCRIPT_TEMPLATES } from '../engine/scripting';
import type { HardwareInfo } from '../engine/SceneEngine';
import type { ModelDiagnostics } from '../engine/modelTools';
import { KIND_META } from './Outliner';
import MaterialFields, { ColorField } from './MaterialFields';
import NodeGameSection from './NodeGameSection';
import { Button, IconButton, NumberField, Panel, Section, Segmented, Select, Slider, Toggle, Vec3Row } from './ui';

interface Props {
  node: SceneNode | null;
  doc: ProjectDoc;
  evalNodes: SceneNode[];
  evalTransform: TransformState | null;
  space: TransformSpace;
  playhead: number;
  playing: boolean;
  locked: boolean;
  lockedNote?: string;
  physicsLocked?: boolean;
  onToggleSpace: () => void;
  onPatch: (patch: Partial<SceneNode>) => void;
  onTransform: (tr: TransformState) => void;
  onParams: (patch: Record<string, number>) => void;
  onSelectMaterial: (materialId: string) => void;
  onCreateMaterial: () => void;
  onUpdateMaterial: (id: string, patch: Partial<MaterialDef>) => void;
  onOpenMaterials: () => void;
  onGoPhysics: () => void;
  onOpenAnimation: () => void;
  onTogglePlay: () => void;
  onAddKeyframe: () => void;
  onRemoveKeyframeAt: (time: number) => void;
  onSeek: (time: number) => void;
  onImport?: () => void;
  onAddCube?: () => void;
  onDeleteNode?: (id: string) => void;
  onUpdateRender?: (patch: Partial<RenderSettings>) => void;
  onResetRender?: () => void;
  onAnalyzeNode?: (id: string) => Promise<ModelDiagnostics | null>;
  onCreateBoneRig?: (id: string) => Promise<void>;
  onRebuildMesh?: (id: string, ratio: number, smoothNormals: boolean) => Promise<void>;
  onExportSingle?: (id: string, format: 'glb' | 'obj') => Promise<void>;
  hardwareInfo?: HardwareInfo | null;
  onStartPlayMode?: () => void;
  detailedMode?: boolean;
  /** Abre el workspace Mundo (cielo, nubes, sol, terrenos). */
  onOpenWorld?: () => void;
  /** Abre el editor detallado por piezas del objeto seleccionado. */
  onOpenDetail?: () => void;
  onClearPaintedZones?: () => void;
  onAddCustomRole?: (role: string) => void;
  onClose?: () => void;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line bg-ink-925 px-2 py-1.5">
      <div className="text-[9px] font-medium uppercase tracking-[0.1em] text-slate-500">{label}</div>
      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-100">{value}</div>
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[84px_1fr] items-center gap-2">
      <span className="truncate text-[11px] text-slate-400" title={label}>{label}</span>
      {children}
    </div>
  );
}

export default function Inspector(p: Props) {
  const { node, doc, evalNodes, evalTransform, space, playhead, playing, locked } = p;
  const [ratio, setRatio] = useState(false);
  const [tab, setTab] = useState<'object' | 'render'>('object');
  const [polyRatio, setPolyRatio] = useState(0.5);
  const [smoothNormals, setSmoothNormals] = useState(true);
  const [busyTool, setBusyTool] = useState<string | null>(null);
  const [diag, setDiag] = useState<{ nodeId: string; data: ModelDiagnostics } | null>(null);

  const rs: RenderSettings = doc.render ?? DEFAULT_RENDER_SETTINGS;

  const runTool = async (name: string, fn: () => Promise<void>) => {
    setBusyTool(name);
    try { await fn(); } finally { setBusyTool(null); }
  };

  const renderEnvPanel = (
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
      <Section title="Fondo y cámara de render" icon={<Sun size={13} />}>
        <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
          <span className="text-[11px] text-slate-300">Color de fondo sólido</span>
          <Toggle checked={rs.useCustomBg} onChange={(useCustomBg) => p.onUpdateRender?.({ useCustomBg })} ariaLabel="Usar color de fondo sólido" />
        </div>
        <FieldRow label="Color fondo">
          <ColorField value={rs.background} onChange={(background) => p.onUpdateRender?.({ background, useCustomBg: true })} ariaLabel="Color de fondo" />
        </FieldRow>
        <FieldRow label="Tone mapping">
          <Select value={rs.toneMapping} ariaLabel="Tone mapping"
            onChange={(v) => p.onUpdateRender?.({ toneMapping: v as ToneMappingMode })}
            options={[
              { value: 'ACESFilmic', label: 'ACES Filmic' },
              { value: 'Reinhard', label: 'Reinhard' },
              { value: 'Linear', label: 'Lineal' },
              { value: 'None', label: 'Sin tone map' },
            ]} />
        </FieldRow>
        <Slider label="Exposición" value={rs.exposure} min={0.1} max={3.0} step={0.05}
          onChange={(exposure) => p.onUpdateRender?.({ exposure })} format={(n) => n.toFixed(2)} />
      </Section>

      <Section title="Iluminación global y sombras" icon={<Lightbulb size={13} />}>
        <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
          <span className="text-[11px] text-slate-300">Sombras (modo Renderizado)</span>
          <Toggle checked={rs.shadows} onChange={(shadows) => p.onUpdateRender?.({ shadows })} ariaLabel="Activar sombras" />
        </div>
        <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
          <span className="text-[11px] text-slate-300">Entorno IBL (reflejos PBR)</span>
          <Toggle checked={rs.iblEnabled} onChange={(iblEnabled) => p.onUpdateRender?.({ iblEnabled })} ariaLabel="Activar entorno IBL" />
        </div>
        <Slider label="Luz amb." value={rs.hemiIntensity} min={0} max={3.0} step={0.05}
          onChange={(hemiIntensity) => p.onUpdateRender?.({ hemiIntensity })} format={(n) => n.toFixed(2)} />
        <FieldRow label="Color cielo">
          <ColorField value={rs.hemiSkyColor} onChange={(hemiSkyColor) => p.onUpdateRender?.({ hemiSkyColor })} ariaLabel="Color cielo" />
        </FieldRow>
        <FieldRow label="Color suelo">
          <ColorField value={rs.hemiGroundColor} onChange={(hemiGroundColor) => p.onUpdateRender?.({ hemiGroundColor })} ariaLabel="Color suelo" />
        </FieldRow>
      </Section>

      <Section title="Niebla atmosférica" icon={<Layers size={13} />} defaultOpen={rs.fogEnabled}>
        <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
          <span className="text-[11px] text-slate-300">Activar niebla</span>
          <Toggle checked={rs.fogEnabled} onChange={(fogEnabled) => p.onUpdateRender?.({ fogEnabled })} ariaLabel="Activar niebla" />
        </div>
        <FieldRow label="Color niebla">
          <ColorField value={rs.fogColor} onChange={(fogColor) => p.onUpdateRender?.({ fogColor })} ariaLabel="Color de niebla" />
        </FieldRow>
        <FieldRow label="Inicio">
          <NumberField value={rs.fogNear} min={0.1} step={1} suffix="m" ariaLabel="Inicio niebla"
            onChange={(fogNear) => p.onUpdateRender?.({ fogNear: Math.max(0.1, fogNear) })} />
        </FieldRow>
        <FieldRow label="Fin">
          <NumberField value={rs.fogFar} min={1} step={2} suffix="m" ariaLabel="Fin niebla"
            onChange={(fogFar) => p.onUpdateRender?.({ fogFar: Math.max(rs.fogNear + 1, fogFar) })} />
        </FieldRow>
      </Section>

      <Section title="Rendimiento y GPU" icon={<Cpu size={13} />}>
        <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
          <span className="text-[11px] text-slate-300">FPS sin límite (máx. PC)</span>
          <Toggle checked={rs.fpsUncapped === true} onChange={(fpsUncapped) => p.onUpdateRender?.({ fpsUncapped })} ariaLabel="Desbloquear FPS" />
        </div>
        <Slider label="Escala GPU" value={rs.renderScale ?? 1} min={0.5} max={2.0} step={0.1}
          onChange={(renderScale) => p.onUpdateRender?.({ renderScale })} format={(n) => `${n.toFixed(1)}×`} />
        {p.hardwareInfo && (
          <div className="space-y-1 rounded-md border border-line bg-ink-925 p-2 font-mono text-[9.5px] text-slate-400">
            <div className="truncate text-slate-200" title={p.hardwareInfo.gpu}>{p.hardwareInfo.gpu}</div>
            <div>
              CPU: <span className="text-slate-200">{p.hardwareInfo.cpuCores || '?'}</span> núcleos
              {p.hardwareInfo.memoryGb ? <> · RAM: <span className="text-slate-200">{p.hardwareInfo.memoryGb} GB</span></> : null}
              {' · '}
              <span className={p.hardwareInfo.webgl2 ? 'text-emerald-300' : 'text-amber-300'}>
                {p.hardwareInfo.webgl2 ? 'WebGL2' : 'WebGL1'}
              </span>
            </div>
          </div>
        )}
        <p className="text-[10px] leading-relaxed text-slate-500">
          Al activar «FPS sin límite» se omite el límite de 60 Hz de <span className="font-mono text-slate-400">requestAnimationFrame</span>. Úsalo para medir potencia real o en monitores rápidos (consume más GPU/energía).
        </p>
      </Section>

      {p.onOpenWorld && (
        <Button variant="primary" size="sm" className="w-full" onClick={p.onOpenWorld}>
          <Globe2 size={13} /> Abrir Mundo: cielos, nubes y terrenos
        </Button>
      )}
      {p.onResetRender && (
        <Button variant="subtle" size="sm" className="w-full" onClick={p.onResetRender}>
          Restablecer ajustes de render
        </Button>
      )}
      <p className="px-1 text-[10px] leading-relaxed text-slate-500">
        Sombras e IBL se ven en modo <strong className="text-slate-300">Renderizado</strong> (menú <strong className="text-slate-300">Vista</strong>). Los ajustes se guardan dentro del proyecto <span className="font-mono text-slate-400">.tromar</span>.
      </p>
    </div>
  );

  const tabBar = (
    <div className="flex shrink-0 items-center gap-1 border-b border-line bg-ink-900/60 px-2.5 py-1.5">
      <button type="button" onClick={() => setTab('object')}
        className={`flex-1 rounded-md py-1 text-[10.5px] font-semibold transition-colors ${tab === 'object' ? 'bg-violet-600/20 text-violet-100 ring-1 ring-inset ring-violet-500/40' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'}`}>
        Objeto
      </button>
      <button type="button" onClick={() => setTab('render')}
        className={`flex-1 rounded-md py-1 text-[10.5px] font-semibold transition-colors ${tab === 'render' ? 'bg-violet-600/20 text-violet-100 ring-1 ring-inset ring-violet-500/40' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'}`}>
        Render / Luz
      </button>
    </div>
  );

  if (tab === 'render') {
    return (
      <Panel title="Inspector" icon={<SlidersHorizontal size={14} />} className="flex-1" bodyClassName="flex flex-col"
        actions={p.onClose ? <IconButton title="Cerrar panel" aria-label="Cerrar inspector" onClick={p.onClose}><X size={14} /></IconButton> : undefined}>
        {tabBar}
        {renderEnvPanel}
      </Panel>
    );
  }

  if (!node) {
    return (
      <Panel title="Inspector" icon={<SlidersHorizontal size={14} />} className="flex-1" bodyClassName="flex flex-col"
        actions={p.onClose ? <IconButton title="Cerrar panel" aria-label="Cerrar inspector" onClick={p.onClose}><X size={14} /></IconButton> : undefined}>
        {tabBar}
        <div className="grid flex-1 place-items-center px-5 py-8 text-center">
          <div>
            <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl border border-line bg-ink-800 text-slate-500"><SlidersHorizontal size={18} /></div>
            <p className="mt-3 text-xs font-semibold text-slate-200">Ningún objeto seleccionado</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">Selecciona un objeto en la Jerarquía o en el viewport, o cambia a <strong className="text-slate-300">Render / Luz</strong> arriba.</p>
            {(p.onImport || p.onAddCube) && (
              <div className="mt-4 flex flex-col gap-1.5">
                {p.onImport && (
                  <Button variant="primary" size="sm" className="w-full" onClick={p.onImport}>
                    <Upload size={13} /> Importar modelo 3D (GLB/GLTF/OBJ)
                  </Button>
                )}
                {p.onAddCube && (
                  <Button variant="subtle" size="sm" className="w-full" onClick={p.onAddCube}>
                    <Plus size={13} /> Añadir cubo a la escena
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </Panel>
    );
  }

  const meta = KIND_META[node.kind];
  const KindIcon = meta.icon;
  const isMesh = node.kind === 'mesh';
  const isModel = isMesh && node.primitive === 'model';
  const prim = isMesh && !isModel && node.primitive && node.primitive !== 'model' ? node.primitive : null;
  const parent = node.parentId ? doc.nodes.find((n) => n.id === node.parentId) : null;

  const localTr: TransformState = evalTransform ?? { position: node.position, rotation: node.rotation, scale: node.scale };
  const shownTr: TransformState = space === 'Mundo'
    ? (worldPoseOf(evalNodes, node.id) ?? localTr)
    : localTr;

  const material = isMesh && !isModel
    ? (doc.materials.find((m) => m.id === node.materialId) ?? doc.materials[0] ?? null)
    : null;
  const textures = doc.resources.filter((r) => r.category === 'Texturas');

  const track = trackForNode(doc.keyframes, node.id);
  const nearKey = findKeyframeAt(doc.keyframes, node.id, playhead, 0.05);

  const lightType: LightType = node.lightType ?? 'directional';
  const shapeOptions = COLLISION_SHAPES;
  const currentDiag = diag?.nodeId === node.id ? diag.data : null;

  const setTr = (patch: Partial<TransformState>) => p.onTransform({ ...shownTr, ...patch });

  return (
    <Panel title="Inspector" icon={<SlidersHorizontal size={14} />} className="flex-1" bodyClassName="flex flex-col"
      actions={p.onClose ? <IconButton title="Cerrar panel" aria-label="Cerrar inspector" onClick={p.onClose}><X size={14} /></IconButton> : undefined}>
      {tabBar}
      {/* Cabecera */}
      <div className="shrink-0 border-b border-line bg-ink-850/60 px-2.5 py-2.5">
        <div className="flex items-center gap-2">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-600/35 to-ink-900 text-violet-200 ring-1 ring-inset ring-violet-500/40">
            <KindIcon size={18} />
          </div>
          <input value={node.name} onChange={(e) => p.onPatch({ name: e.target.value })} aria-label="Nombre del objeto"
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-ink-925 px-2.5 text-[13px] font-semibold text-white outline-none transition-colors focus:border-violet-500" />
          {p.onDeleteNode && (
            <IconButton tone="danger" title={`Eliminar «${node.name}»`} aria-label={`Eliminar ${node.name}`} onClick={() => p.onDeleteNode?.(node.id)}>
              <Trash2 size={14} />
            </IconButton>
          )}
        </div>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="min-w-0">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Rol / Etiqueta</span>
            <RoleSelect
              value={node.tag}
              customRoles={doc.customRoles}
              onChange={(tag) => p.onPatch({ tag })}
              onAddCustomRole={(r) => p.onAddCustomRole?.(r)}
              ariaLabel="Rol / Etiqueta"
            />
          </div>
          <label className="min-w-0">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Capa</span>
            <Select value={node.layer} onChange={(layer) => p.onPatch({ layer })} options={LAYERS} ariaLabel="Capa" />
          </label>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {/* Transformación */}
        <Section title="Transformación" icon={<Move size={13} />}
          right={<Segmented value={space} onChange={(v) => { if (v !== space) p.onToggleSpace(); }} options={[{ value: 'Local', label: 'Local' }, { value: 'Mundo', label: 'Mundo' }]} />}>
          {locked && <p className="text-[10px] leading-relaxed text-amber-300/90">{p.lockedNote ?? 'Simulación en curso: detén las físicas para editar la transformación.'}</p>}
          {parent && space === 'Local' && <p className="text-[10px] text-slate-500">Relativo a <span className="text-slate-300">{parent.name}</span></p>}
          <Vec3Row label="Posición" value={shownTr.position} step={0.1} disabled={locked} onChange={(position) => setTr({ position })} />
          <Vec3Row label="Rotación" value={shownTr.rotation} step={1} disabled={locked} onChange={(rotation) => setTr({ rotation })} />
          <Vec3Row label="Escala" value={shownTr.scale} disabled={locked} ratio={ratio} onToggleRatio={() => setRatio(!ratio)} onChange={(scale) => setTr({ scale })} />
          {track.length > 0 && (
            <p className="text-[10px] leading-relaxed text-violet-300/85">
              Objeto animado ({track.length} clave(s)): al editar la transformación se crea o actualiza automáticamente la clave en {playhead.toFixed(2)} s.
            </p>
          )}
        </Section>

        {/* Geometría */}
        {isMesh && (
          <Section title={isModel ? 'Modelo importado' : 'Geometría paramétrica'} icon={<Box size={13} />}>
            {prim && (
              <>
                <p className="text-[10px] leading-relaxed text-slate-500">{PRIMITIVES[prim].desc}</p>
                {PRIMITIVES[prim].params.map((pd) => (
                  <FieldRow key={pd.key} label={pd.label}>
                    <NumberField value={node.params?.[pd.key] ?? pd.def} step={pd.step} min={pd.min} max={pd.max} suffix={pd.integer ? '' : 'm'}
                      ariaLabel={pd.label} onChange={(v) => p.onParams({ [pd.key]: pd.integer ? Math.round(v) : v })} />
                  </FieldRow>
                ))}
              </>
            )}
            {isModel && (
              <FieldRow label="Recurso">
                <span className="truncate rounded-md border border-line bg-ink-925 px-2 py-1.5 font-mono text-[10px] text-slate-200">
                  {doc.resources.find((r) => r.id === node.modelResourceId)?.name ?? 'Recurso no encontrado'}
                </span>
              </FieldRow>
            )}
            <div className="grid grid-cols-3 gap-1.5">
              <Stat label="Vértices" value={(node.vertices ?? 0).toLocaleString('es')} />
              <Stat label="Triángulos" value={(node.polygons ?? 0).toLocaleString('es')} />
              <Stat label="UVs" value={(node.uvs ?? 0).toLocaleString('es')} />
            </div>
            {prim && <p className="text-[10px] text-slate-500">Tipo: <span className="text-slate-300">{PRIMITIVE_LABEL[prim]}</span> · la malla se reconstruye en tiempo real.</p>}
            {isModel && <p className="text-[10px] leading-relaxed text-slate-500">Modelo GLTF/OBJ importado como binario en el proyecto. Conserva sus propios materiales.</p>}
          </Section>
        )}

        {/* Cámara */}
        {node.kind === 'camera' && (
          <Section title="Cámara" icon={<Camera size={13} />}>
            <Slider label="Campo FOV" value={node.fov ?? 45} min={10} max={130} step={1} onChange={(fov) => p.onPatch({ fov })} format={(n) => `${Math.round(n)}°`} />
            <FieldRow label="Plano cercano">
              <NumberField value={node.near ?? 0.1} min={0.001} step={0.05} suffix="m" ariaLabel="Plano cercano" onChange={(near) => p.onPatch({ near })} />
            </FieldRow>
            <FieldRow label="Plano lejano">
              <NumberField value={node.far ?? 500} min={1} step={10} suffix="m" ariaLabel="Plano lejano" onChange={(far) => p.onPatch({ far: Math.max((node.near ?? 0.1) + 1, far) })} />
            </FieldRow>
            <p className="text-[10px] leading-relaxed text-slate-500">El frustum se dibuja en la escena con CameraHelper. El viewport usa su propia cámara orbital.</p>
          </Section>
        )}

        {/* Luz */}
        {node.kind === 'light' && (
          <Section title={`Luz ${LIGHT_LABEL[lightType].toLowerCase()}`} icon={<Lightbulb size={13} />}>
            <FieldRow label="Tipo">
              <Select value={lightType} onChange={(v) => p.onPatch({ lightType: v as LightType })} options={LIGHT_TYPES} ariaLabel="Tipo de luz" />
            </FieldRow>
            <FieldRow label="Color">
              <ColorField value={node.color ?? '#ffffff'} onChange={(color) => p.onPatch({ color })} ariaLabel="Color de luz" />
            </FieldRow>
            <FieldRow label="Intensidad">
              <NumberField value={node.intensity ?? 1.5} min={0} step={0.5} ariaLabel="Intensidad" onChange={(intensity) => p.onPatch({ intensity: Math.max(0, intensity) })} />
            </FieldRow>
            {(lightType === 'point' || lightType === 'spot') && (
              <FieldRow label="Distancia">
                <NumberField value={node.distance ?? 15} min={0} step={1} suffix="m" ariaLabel="Distancia" onChange={(distance) => p.onPatch({ distance: Math.max(0, distance) })} />
              </FieldRow>
            )}
            {lightType === 'spot' && (
              <>
                <Slider label="Ángulo" value={node.angle ?? 0.5} min={0.05} max={1.5} step={0.01} onChange={(angle) => p.onPatch({ angle })} format={(n) => `${Math.round(n * 57.2958)}°`} />
                <Slider label="Penumbra" value={node.penumbra ?? 0.35} min={0} max={1} step={0.01} onChange={(penumbra) => p.onPatch({ penumbra })} />
              </>
            )}
            <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
              <span className="text-[11px] text-slate-300">Proyectar sombras</span>
              <Toggle checked={node.castShadow !== false} onChange={(castShadow) => p.onPatch({ castShadow })} ariaLabel="Proyectar sombras" />
            </div>
            <p className="text-[10px] leading-relaxed text-slate-500">Direccional y foco apuntan hacia el eje local −Z (rota el objeto para orientarla). En modo Renderizado las luces proyectan sombras.</p>
          </Section>
        )}

        {/* Herramientas técnicas 3D (modelos GLB/GLTF/OBJ y mallas) */}
        {isMesh && (p.onAnalyzeNode || p.onCreateBoneRig || p.onRebuildMesh || p.onExportSingle) && (
          <Section title="Herramientas 3D técnicas" icon={<Wrench size={13} />} defaultOpen={isModel || p.detailedMode === true}>
            {p.onAnalyzeNode && (
              <Button variant="subtle" size="sm" className="w-full" disabled={busyTool !== null}
                onClick={() => void runTool('analyze', async () => {
                  const res = await p.onAnalyzeNode!(node.id);
                  if (res) setDiag({ nodeId: node.id, data: res });
                })}>
                {busyTool === 'analyze' ? <Loader2 size={12} className="animate-spin" /> : <Box size={12} />}
                Analizar malla / huesos
              </Button>
            )}
            {currentDiag && (
              <div className="grid grid-cols-2 gap-1.5 rounded-md border border-line bg-ink-925 p-2 font-mono text-[10px]">
                <span className="text-slate-500">Dim. (m)</span>
                <span className="text-right text-slate-200">{currentDiag.size.x}×{currentDiag.size.y}×{currentDiag.size.z}</span>
                <span className="text-slate-500">Submallas</span>
                <span className="text-right text-slate-200">{currentDiag.meshes}</span>
                <span className="text-slate-500">Huesos emb.</span>
                <span className="text-right text-slate-200">{currentDiag.bones}{currentDiag.hasSkeleton ? ' (rig)' : ''}</span>
                <span className="text-slate-500">Bordes ab.</span>
                <span className="text-right text-slate-200">{currentDiag.openEdges}</span>
                <span className="text-slate-500">No-manifold</span>
                <span className="text-right text-slate-200">{currentDiag.nonManifoldEdges}</span>
              </div>
            )}

            {/* Huesos / Rig */}
            {isModel && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
                <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-300">
                  <Bone size={12} className="shrink-0 text-violet-300" /> <span className="truncate">Activar huesos / piel unidas (rig)</span>
                </span>
                <Toggle checked={node.rigEnabled === true} onChange={(rigEnabled) => p.onPatch({ rigEnabled: rigEnabled ? true : undefined })} ariaLabel="Activar huesos y piel" />
              </div>
            )}
            {p.onCreateBoneRig && (
              <Button variant="outline" size="sm" className="w-full" disabled={busyTool !== null}
                onClick={() => void runTool('rig', async () => { await p.onCreateBoneRig!(node.id); })}>
                {busyTool === 'rig' ? <Loader2 size={12} className="animate-spin" /> : <Bone size={12} />}
                Crear rig de huesos (12 nodos)
              </Button>
            )}

            {/* Colisión rápida en 1 clic */}
            <div>
              <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Colisión física rápida</div>
              <div className="grid grid-cols-2 gap-1">
                {(['Caja', 'Esfera', 'Cápsula', 'Malla (trimesh)'] as const).map((shape) => (
                  <Button key={shape} variant="subtle" size="sm" disabled={p.physicsLocked ?? locked}
                    onClick={() => p.onPatch({ physicsEnabled: true, collisionShape: shape })}>
                    <Atom size={11} /> {shape === 'Malla (trimesh)' ? 'Trimesh' : shape}
                  </Button>
                ))}
              </div>
            </div>

            {/* Reconstruir / reducir polígonos */}
            {p.onRebuildMesh && (
              <div className="space-y-1.5 rounded-md border border-line bg-ink-925/60 p-2">
                <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Reconstruir polígonos</div>
                <Slider label="Detalle" value={polyRatio} min={0.15} max={1} step={0.05} onChange={setPolyRatio} format={(n) => `${Math.round(n * 100)}%`} />
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] text-slate-300">Suavizar normales</span>
                  <Toggle checked={smoothNormals} onChange={setSmoothNormals} ariaLabel="Suavizar normales" />
                </div>
                <Button variant="primary" size="sm" className="w-full" disabled={busyTool !== null || (p.physicsLocked ?? false)}
                  onClick={() => void runTool('rebuild', async () => { await p.onRebuildMesh!(node.id, polyRatio, smoothNormals); })}>
                  {busyTool === 'rebuild' ? <Loader2 size={12} className="animate-spin" /> : <Wrench size={12} />}
                  Reconstruir como GLB
                </Button>
              </div>
            )}

            {/* Descargar este modelo individual */}
            {p.onExportSingle && (
              <div>
                <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Descargar solo este objeto</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <Button variant="outline" size="sm" disabled={busyTool !== null}
                    onClick={() => void runTool('dl-glb', async () => { await p.onExportSingle!(node.id, 'glb'); })}>
                    <Download size={12} /> GLB
                  </Button>
                  <Button variant="outline" size="sm" disabled={busyTool !== null}
                    onClick={() => void runTool('dl-obj', async () => { await p.onExportSingle!(node.id, 'obj'); })}>
                    <Download size={12} /> OBJ
                  </Button>
                </div>
              </div>
            )}
          </Section>
        )}

        {/* Material */}
        {isMesh && !isModel && (
          <Section title="Material PBR" icon={<Palette size={13} />}>
            <div className="flex items-center gap-2">
              <span className="h-7 w-7 shrink-0 rounded-md border border-white/15" style={{ background: material?.color ?? '#a7b0c0' }} />
              <Select value={material?.id ?? ''} onChange={(id) => p.onSelectMaterial(id)} className="flex-1" ariaLabel="Material asignado"
                options={doc.materials.map((m) => ({ value: m.id, label: m.name }))} />
              <IconButton title="Nuevo material y asignarlo" aria-label="Nuevo material" onClick={p.onCreateMaterial}><Plus size={14} /></IconButton>
            </div>
            {material ? (
              <MaterialFields material={material} textures={textures} compact onChange={(patch) => p.onUpdateMaterial(material.id, patch)} />
            ) : (
              <p className="text-[10px] text-slate-500">Sin materiales en el proyecto. Crea uno con «+».</p>
            )}
            <Button variant="ghost" size="sm" className="w-full" onClick={p.onOpenMaterials}><Palette size={13} /> Abrir workspace Materiales</Button>
          </Section>
        )}

        {/* Físicas */}
        {isMesh && (
          <Section title="Físicas" icon={<Atom size={13} />} defaultOpen={p.detailedMode === true}>
            <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
              <span className="text-[11px] text-slate-300">Físicas activas</span>
              <Toggle checked={node.physicsEnabled} disabled={p.physicsLocked ?? locked} onChange={(physicsEnabled) => p.onPatch({ physicsEnabled })} ariaLabel="Físicas activas" />
            </div>
            <FieldRow label="Tipo de cuerpo">
              <Select value={node.physicsType} disabled={(p.physicsLocked ?? locked) || !node.physicsEnabled} ariaLabel="Tipo de cuerpo"
                onChange={(v) => p.onPatch({ physicsType: v as PhysicsType })} options={PHYSICS_TYPES} />
            </FieldRow>
            <FieldRow label="Colisionador">
              <Select value={shapeOptions.includes(node.collisionShape) ? node.collisionShape : 'Caja'} disabled={(p.physicsLocked ?? locked) || !node.physicsEnabled} ariaLabel="Forma de colisión"
                onChange={(collisionShape) => p.onPatch({ collisionShape })} options={shapeOptions} />
            </FieldRow>
            <Slider label="Masa" value={node.mass} min={0.1} max={50} step={0.1} disabled={(p.physicsLocked ?? locked) || !node.physicsEnabled || node.physicsType !== 'Dinámica'}
              onChange={(mass) => p.onPatch({ mass })} format={(n) => `${n.toFixed(1)} kg`} />
            <Slider label="Fricción" value={node.friction} min={0} max={1} step={0.05} disabled={(p.physicsLocked ?? locked) || !node.physicsEnabled} onChange={(friction) => p.onPatch({ friction })} />
            <Slider label="Restitución" value={node.restitution} min={0} max={1} step={0.05} disabled={(p.physicsLocked ?? locked) || !node.physicsEnabled} onChange={(restitution) => p.onPatch({ restitution })} />
            {(node.paintedZones?.length ?? 0) > 0 && (
              <div className="rounded-md border border-violet-500/30 bg-violet-600/10 px-2.5 py-1.5 text-[10px] leading-relaxed text-slate-300">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <span className="font-semibold text-white">{node.paintedZones!.length}</span> zona(s) pintada(s) en 3D ·{' '}
                    <span className="text-cyan-300">{node.paintedZones!.filter((z) => (z.layer ?? 'both') === 'physics').length} física</span> ·{' '}
                    <span className="text-orange-300">{node.paintedZones!.filter((z) => (z.layer ?? 'both') === 'collision').length} colisión</span> ·{' '}
                    <span className="text-violet-300">{node.paintedZones!.filter((z) => (z.layer ?? 'both') === 'both').length} ambas</span>
                  </span>
                  {p.onClearPaintedZones && !(p.physicsLocked ?? locked) && (
                    <button type="button" onClick={p.onClearPaintedZones} className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold text-red-300 hover:bg-red-500/15">
                      Borrar
                    </button>
                  )}
                </div>
              </div>
            )}
            <Button variant="ghost" size="sm" className="w-full" onClick={p.onGoPhysics}><Atom size={13} /> Abrir workspace Físicas</Button>
            {p.onOpenDetail && (
              <Button variant="ghost" size="sm" className="w-full" onClick={p.onOpenDetail}><Wrench size={12} /> Editor detallado por piezas…</Button>
            )}
          </Section>
        )}

        {/* Animación */}
        <Section title="Animación" icon={<Spline size={13} />} defaultOpen={p.detailedMode === true}>
          <div className="grid grid-cols-2 gap-1.5">
            <Button variant="primary" size="sm" onClick={p.onAddKeyframe} title="Insertar o actualizar un keyframe del objeto en el tiempo actual">
              <Plus size={12} /> Clave en {playhead.toFixed(2)}s
            </Button>
            <Button variant="subtle" size="sm" disabled={!nearKey} onClick={() => nearKey && p.onRemoveKeyframeAt(nearKey.time)} title="Eliminar la clave más cercana al cabezal (tolerancia 0,05 s)">
              <Trash2 size={12} /> Eliminar cercana
            </Button>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="subtle" size="sm" className="flex-1" disabled={!doc.keyframes.length} onClick={p.onTogglePlay}>
              {playing ? <Pause size={12} /> : <Play size={12} />} {playing ? 'Pausar' : 'Reproducir'}
            </Button>
            <Button variant="ghost" size="sm" className="flex-1" onClick={p.onOpenAnimation}><Spline size={12} /> Ver timeline</Button>
          </div>
          {track.length ? (
            <div className="space-y-1">
              <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Keyframes ({track.length})</div>
              <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                {track.map((k) => (
                  <span key={k.id} className="inline-flex items-center gap-0.5 rounded-md border border-amber-400/30 bg-amber-400/10 pl-1.5 text-[10px] font-mono text-amber-200">
                    <button type="button" onClick={() => p.onSeek(Math.min(TIMELINE_DURATION, Math.max(0, k.time)))} className="py-0.5 hover:text-white" title="Ir a este tiempo">{k.time.toFixed(2)}s</button>
                    <button type="button" onClick={() => p.onRemoveKeyframeAt(k.time)} className="grid h-4 w-4 place-items-center rounded hover:bg-amber-400/20 hover:text-white" title="Eliminar keyframe" aria-label={`Eliminar keyframe en ${k.time.toFixed(2)}s`}><X size={10} /></button>
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[10px] leading-relaxed text-slate-500">Sin keyframes. Añade una clave para animar posición, rotación y escala con interpolación lineal.</p>
          )}
        </Section>

        {/* Script (Play Mode) */}
        <Section title="Script (Play Mode)" icon={<Code2 size={13} />} defaultOpen={node.scriptEnabled === true || p.detailedMode === true}>
          <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
            <span className="text-[11px] text-slate-300">Script activo</span>
            <Toggle checked={node.scriptEnabled === true} onChange={(scriptEnabled) => p.onPatch({ scriptEnabled })} ariaLabel="Activar script" />
          </div>
          <FieldRow label="Plantilla">
            <Select
              value=""
              ariaLabel="Insertar plantilla de script"
              onChange={(tplId) => {
                const tpl = SCRIPT_TEMPLATES.find((t) => t.id === tplId);
                if (tpl) p.onPatch({ scriptEnabled: true, scriptCode: tpl.code });
              }}
              options={[
                { value: '', label: 'Elegir plantilla…' },
                ...SCRIPT_TEMPLATES.map((t) => ({ value: t.id, label: t.label })),
              ]}
            />
          </FieldRow>
          <textarea
            value={node.scriptCode ?? ''}
            onChange={(e) => p.onPatch({ scriptCode: e.target.value })}
            spellCheck={false}
            rows={7}
            placeholder={'// Variables: node, dt, time, input, scene, log\nnode.rotation.y += 90 * dt;'}
            aria-label="Código JavaScript del script"
            className="w-full resize-y rounded-md border border-line bg-ink-925 p-2 font-mono text-[10.5px] leading-relaxed text-emerald-200 outline-none placeholder:text-slate-600 focus:border-violet-500"
          />
          <p className="text-[9.5px] leading-relaxed text-slate-500">
            API disponible: <span className="font-mono text-slate-400">node</span>, <span className="font-mono text-slate-400">dt</span>, <span className="font-mono text-slate-400">time</span>, <span className="font-mono text-slate-400">input.isKey('KeyW')</span>, <span className="font-mono text-slate-400">input.axis('horizontal'|'vertical')</span>, <span className="font-mono text-slate-400">scene.find('Nombre')</span>, <span className="font-mono text-slate-400">log(msg)</span>.
          </p>
          {p.onStartPlayMode && (
            <Button variant="primary" size="sm" className="w-full" onClick={p.onStartPlayMode}>
              <Play size={12} /> Probar en Play Mode (Jugar)
            </Button>
          )}
        </Section>

        {/* Juego: VFX, Audio 3D, Combate y Animator */}
        <NodeGameSection
          node={node}
          audioResources={doc.resources.filter((r) => r.category === 'Audio')}
          onPatch={p.onPatch}
          defaultOpen={p.detailedMode === true}
        />

        {node.kind === 'group' && (
          <p className="flex items-start gap-1.5 px-1 py-1 text-[10px] leading-relaxed text-slate-500">
            <Layers size={12} className="mt-0.5 shrink-0" /> Grupo vacío o contenedor: arrastra objetos sobre él en la Jerarquía para anidarlos; sus hijos heredan su transformación.
          </p>
        )}
      </div>
    </Panel>
  );
}
