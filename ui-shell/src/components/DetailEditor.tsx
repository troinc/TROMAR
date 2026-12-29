import { useEffect, useState } from 'react';
import {
  Atom, Bone, Box, Brush, Cuboid, Eye, EyeOff, FileBox, Layers, Play, Sparkles, Trash2, Wand2, X,
} from 'lucide-react';
import type { AutoRigSpec, MaterialDef, NpcBehavior, PhysicsType, PrimitiveType, ProjectDoc, SceneNode, SubmeshOverride, TransformState } from '../types';
import { PRIMITIVES, PRIMITIVE_LABEL, computeGeometryStats, buildGeometry } from '../engine/geometry';
import { COLLISION_SHAPES, PHYSICS_TYPES } from '../data/options';
import { ANIM_PRESETS, type AnimPresetId } from '../engine/presets';
import { formatBytes } from '../engine/assets';
import type { SubmeshInfo } from '../engine/SceneEngine';
import RoleSelect from './RoleSelect';
import NodeGameSection from './NodeGameSection';
import { ColorField } from './MaterialFields';
import { Button, cx, Section, Select, Slider, Toggle, Vec3Row } from './ui';

export type DetailTarget = { type: 'node'; id: string } | { type: 'resource'; id: string } | null;

interface Props {
  doc: ProjectDoc;
  target: DetailTarget;
  detailed: boolean;
  onClose: () => void;
  onOpenNode: (id: string) => void;
  onOpenResource: (id: string) => void;
  onPatchNode: (id: string, patch: Partial<SceneNode>, opts?: { coalesce?: boolean }) => void;
  onSetParams: (id: string, patch: Record<string, number>) => void;
  onAssignMaterial: (nodeId: string, materialId: string) => void;
  onUpdateMaterial?: (id: string, patch: Partial<MaterialDef>) => void;
  onApplyPreset: (nodeId: string, preset: AnimPresetId, intensity: number, cycles: number) => void;
  onRemoveTrack: (nodeId: string) => void;
  onCreateBoneRig: (id: string) => void;
  onToggleAutoRig?: (id: string, enabled: boolean) => void;
  onGetModelClips?: (id: string) => string[];
  onListSubmeshes?: (id: string) => SubmeshInfo[];
  onOpenPaintMode?: (id: string) => void;
  onOpenSculptMode?: (id: string) => void;
  onInstantiateResource: (resId: string) => void;
  onDeleteNode: (id: string) => void;
  onExportSingle: (id: string, fmt: 'glb' | 'obj') => void;
  onAddCustomRole?: (role: string) => void;
}

/**
 * Editor detallado por piezas: se abre con doble clic en un objeto (Jerarquía o viewport),
 * en un recurso importado o en un escenario. Permite editar todas las propiedades de la
 * pieza en un solo lugar sin cambiar de sección.
 */
export default function DetailEditor(p: Props) {
  const [presetId, setPresetId] = useState<AnimPresetId>('bounce');
  const [intensity, setIntensity] = useState(1);
  const [cycles, setCycles] = useState(1);
  const [nameDraft, setNameDraft] = useState('');

  const node = p.target?.type === 'node' ? p.doc.nodes.find((n) => n.id === p.target!.id) ?? null : null;
  const res = p.target?.type === 'resource' ? p.doc.resources.find((r) => r.id === p.target!.id) ?? null : null;

  useEffect(() => { setNameDraft(node?.name ?? ''); }, [node?.id, node?.name]);

  useEffect(() => {
    if (!p.target) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p.target, p.onClose]);

  if (!p.target) return null;

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/70 p-2 backdrop-blur-sm sm:p-4" onClick={p.onClose}>
      <div role="dialog" aria-modal="true" aria-label="Editor detallado por piezas"
        className="fade-up flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-ink-875 shadow-panel"
        onClick={(e) => e.stopPropagation()}>
        {/* Cabecera */}
        <div className="flex shrink-0 items-center gap-2.5 border-b border-line px-4 py-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-violet-600/20 text-violet-300 ring-1 ring-inset ring-violet-500/35">
            {res ? <FileBox size={16} /> : <Cuboid size={16} />}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-bold text-white">
              {res ? res.name : node ? node.name : 'Elemento no encontrado'}
            </h3>
            <p className="truncate text-[10.5px] text-slate-400">
              {res
                ? `Recurso importado · ${res.category} · .${res.ext}`
                : node
                  ? `${node.kind === 'mesh' ? (node.primitive === 'model' ? 'Modelo importado' : `Malla · ${PRIMITIVE_LABEL[node.primitive ?? 'box']}`) : node.kind === 'group' ? 'Grupo / escenario' : node.kind === 'camera' ? 'Cámara' : 'Luz'} · editor detallado por piezas`
                  : 'El elemento ya no existe en el proyecto'}
            </p>
          </div>
          <button type="button" onClick={p.onClose} aria-label="Cerrar editor detallado"
            className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white/[0.08] hover:text-white">
            <X size={15} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 sm:p-4">
          {res ? (
            <ResourceDetail doc={p.doc} res={res} onOpenNode={p.onOpenNode} onInstantiate={p.onInstantiateResource} />
          ) : node ? (
            <NodeDetail
              doc={p.doc} node={node} detailed={p.detailed}
              nameDraft={nameDraft} setNameDraft={setNameDraft}
              onPatch={p.onPatchNode} onSetParams={p.onSetParams} onAssignMaterial={p.onAssignMaterial}
              onUpdateMaterial={p.onUpdateMaterial}
              onOpenNode={p.onOpenNode} onOpenResource={p.onOpenResource}
              onRemoveTrack={p.onRemoveTrack} onCreateBoneRig={p.onCreateBoneRig}
              onToggleAutoRig={p.onToggleAutoRig}
              clips={p.onGetModelClips ? p.onGetModelClips(node.id) : []}
              submeshes={p.onListSubmeshes ? p.onListSubmeshes(node.id) : []}
              onOpenPaintMode={p.onOpenPaintMode ? (id) => { p.onOpenPaintMode!(id); p.onClose(); } : undefined}
              onOpenSculptMode={p.onOpenSculptMode ? (id) => { p.onOpenSculptMode!(id); p.onClose(); } : undefined}
              onAddCustomRole={p.onAddCustomRole}
              presetId={presetId} setPresetId={setPresetId}
              intensity={intensity} setIntensity={setIntensity}
              cycles={cycles} setCycles={setCycles}
              onApplyPreset={(id, preset, inten, cyc) => p.onApplyPreset(id, preset, inten, cyc)}
            />
          ) : (
            <p className="px-2 py-8 text-center text-xs text-slate-400">El elemento seleccionado ya no está en el proyecto.</p>
          )}
        </div>

        {/* Pie */}
        {node && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-line bg-ink-900/60 px-3 py-2.5 sm:px-4">
            <Button variant="subtle" size="sm" onClick={() => p.onExportSingle(node.id, 'glb')}>Exportar GLB</Button>
            <Button variant="subtle" size="sm" onClick={() => p.onExportSingle(node.id, 'obj')}>Exportar OBJ</Button>
            <Button variant="danger" size="sm" className="ml-auto" onClick={() => { p.onDeleteNode(node.id); p.onClose(); }}>
              <Trash2 size={12} /> Eliminar pieza
            </Button>
            <Button variant="primary" size="sm" onClick={p.onClose}>Listo</Button>
          </div>
        )}
        {res && (
          <div className="flex shrink-0 items-center justify-end gap-1.5 border-t border-line bg-ink-900/60 px-3 py-2.5 sm:px-4">
            <Button variant="primary" size="sm" onClick={p.onClose}>Cerrar</Button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Detalle de recurso importado ---------------- */
function ResourceDetail({ doc, res, onOpenNode, onInstantiate }: {
  doc: ProjectDoc; res: ProjectDoc['resources'][number]; onOpenNode: (id: string) => void; onInstantiate: (id: string) => void;
}) {
  const users = doc.nodes.filter((n) => n.modelResourceId === res.id);
  const matUsers = doc.materials.filter((m) => m.mapResourceId === res.id || m.normalMapResourceId === res.id);
  return (
    <>
      <Section title="Datos del recurso" icon={<FileBox size={13} />}>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-3">
          <Info label="Categoría" value={res.category} />
          <Info label="Formato" value={`.${res.ext}`} />
          <Info label="Tamaño" value={formatBytes(res.bytes)} />
          {res.meta && res.meta.vertices > 0 && <Info label="Vértices" value={res.meta.vertices.toLocaleString('es')} />}
          {res.meta && res.meta.polygons > 0 && <Info label="Triángulos" value={res.meta.polygons.toLocaleString('es')} />}
          {res.meta?.width ? <Info label="Dimensiones" value={`${res.meta.width}×${res.meta.height} px`} /> : null}
          {res.meta?.meshes !== undefined && <Info label="Mallas" value={String(res.meta.meshes)} />}
        </div>
        {res.category === 'Modelos' && (
          <Button variant="primary" size="sm" className="w-full" onClick={() => onInstantiate(res.id)}>
            <Sparkles size={12} /> Instanciar en la escena
          </Button>
        )}
      </Section>
      <Section title="Usado por" icon={<Cuboid size={13} />}>
        {!users.length && !matUsers.length && <p className="text-[11px] text-slate-500">Aún no se usa en la escena. Instancíalo o aplícalo como textura desde Materiales.</p>}
        <div className="flex flex-wrap gap-1.5">
          {users.map((n) => (
            <button key={n.id} type="button" onClick={() => onOpenNode(n.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-ink-850 px-2 py-1 text-[11px] text-slate-200 hover:border-violet-500/60 hover:bg-violet-600/15">
              <Cuboid size={12} className="text-violet-300" /> {n.name}
            </button>
          ))}
          {matUsers.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-ink-850 px-2 py-1 text-[11px] text-slate-300">
              Material: {m.name}
            </span>
          ))}
        </div>
      </Section>
    </>
  );
}

/* ---------------- Detalle de nodo / pieza ---------------- */
function NodeDetail({
  doc, node, detailed, nameDraft, setNameDraft, onPatch, onSetParams, onAssignMaterial, onUpdateMaterial, onOpenNode, onOpenResource, onRemoveTrack, onCreateBoneRig,
  onToggleAutoRig, clips, submeshes, onOpenPaintMode, onOpenSculptMode, onAddCustomRole,
  presetId, setPresetId, intensity, setIntensity, cycles, setCycles, onApplyPreset,
}: {
  doc: ProjectDoc; node: SceneNode; detailed: boolean; nameDraft: string; setNameDraft: (v: string) => void;
  onPatch: (id: string, patch: Partial<SceneNode>, opts?: { coalesce?: boolean }) => void;
  onSetParams: (id: string, patch: Record<string, number>) => void;
  onAssignMaterial: (nodeId: string, materialId: string) => void;
  onUpdateMaterial?: (id: string, patch: Partial<MaterialDef>) => void;
  onOpenNode: (id: string) => void;
  onOpenResource: (id: string) => void;
  onRemoveTrack: (nodeId: string) => void;
  onCreateBoneRig: (id: string) => void;
  onToggleAutoRig?: (id: string, enabled: boolean) => void;
  clips: string[];
  submeshes: SubmeshInfo[];
  onOpenPaintMode?: (id: string) => void;
  onOpenSculptMode?: (id: string) => void;
  onAddCustomRole?: (role: string) => void;
  presetId: AnimPresetId; setPresetId: (v: AnimPresetId) => void;
  intensity: number; setIntensity: (v: number) => void; cycles: number; setCycles: (v: number) => void;
  onApplyPreset: (nodeId: string, preset: AnimPresetId, intensity: number, cycles: number) => void;
}) {
  const childNodes = doc.nodes.filter((n) => n.parentId === node.id);
  const isMesh = node.kind === 'mesh';
  const isModel = isMesh && node.primitive === 'model';
  const prim = isMesh && !isModel ? (node.primitive ?? 'box') as Exclude<PrimitiveType, 'model'> : null;
  const [stats, setStats] = useState<{ vertices: number; polygons: number; uvs: number } | null>(null);
  useEffect(() => {
    if (!prim) { setStats(null); return; }
    const geo = buildGeometry(node);
    setStats(computeGeometryStats(geo));
    geo?.dispose();
  }, [prim, node.params]);

  const zones = node.paintedZones ?? [];
  const countLayer = (layer: string) => zones.filter((z) => (z.layer ?? 'both') === layer).length;
  const zoneBounce = zones.filter((z) => (z.layer ?? 'both') !== 'collision' && typeof z.bounce === 'number');
  const zoneFriction = zones.filter((z) => (z.layer ?? 'both') !== 'collision' && typeof z.friction === 'number');
  const trackKeys = doc.keyframes.filter((k) => k.nodeId === node.id);
  const mat = doc.materials.find((m) => m.id === node.materialId);
  const tr: TransformState = { position: node.position, rotation: node.rotation, scale: node.scale };

  const commitName = () => {
    const clean = nameDraft.trim();
    if (clean && clean !== node.name) onPatch(node.id, { name: clean });
    else setNameDraft(node.name);
  };

  return (
    <>
      {/* Identidad y transformación */}
      <Section title="Pieza y transformación" icon={<Cuboid size={13} />}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-2">
            <span className="w-[62px] shrink-0 text-[11px] text-slate-400">Nombre</span>
            <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} onBlur={commitName}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              className="h-7 min-w-0 flex-1 rounded-md border border-line bg-ink-925 px-2 text-[11px] text-slate-100 outline-none focus:border-violet-500" />
          </label>
          <div className="flex items-center gap-2">
            <span className="w-[62px] shrink-0 text-[11px] text-slate-400">Rol</span>
            <RoleSelect
              className="flex-1"
              value={node.tag || 'Sin etiqueta'}
              customRoles={doc.customRoles}
              onChange={(tag) => onPatch(node.id, { tag })}
              onAddCustomRole={(r) => onAddCustomRole?.(r)}
              ariaLabel="Rol del objeto"
            />
          </div>
        </div>
        <Vec3Row label="Posición" value={tr.position} step={0.05} onChange={(position) => onPatch(node.id, { position }, { coalesce: true })} />
        <Vec3Row label="Rotación" value={tr.rotation} step={1} onChange={(rotation) => onPatch(node.id, { rotation }, { coalesce: true })} />
        <Vec3Row label="Escala" value={tr.scale} step={0.05} onChange={(scale) => onPatch(node.id, { scale }, { coalesce: true })} />
        <div className="flex flex-wrap items-center gap-3 pt-0.5">
          <label className="flex items-center gap-2 text-[11px] text-slate-300">Visible <Toggle checked={node.visible} onChange={(visible) => onPatch(node.id, { visible })} ariaLabel="Visible" /></label>
          <label className="flex items-center gap-2 text-[11px] text-slate-300">Bloqueado <Toggle checked={node.locked} onChange={(locked) => onPatch(node.id, { locked })} ariaLabel="Bloqueado" /></label>
          {node.tag === 'NPC' && (
            <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
              IA NPC
              <Select
                className="w-28"
                ariaLabel="Comportamiento NPC"
                value={node.npcBehavior ?? 'patrol'}
                onChange={(v) => onPatch(node.id, { npcBehavior: v as NpcBehavior })}
                options={[
                  { value: 'idle', label: 'Quieto' },
                  { value: 'patrol', label: 'Patrulla' },
                  { value: 'wander', label: 'Deambular' },
                  { value: 'follow', label: 'Seguir jugador' },
                ]}
              />
            </label>
          )}
        </div>
        {isMesh && (onOpenPaintMode || onOpenSculptMode) && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {onOpenPaintMode && (
              <Button variant="outline" size="sm" onClick={() => onOpenPaintMode(node.id)}>
                <Brush size={12} /> Pintar física / colisión 3D
              </Button>
            )}
            {onOpenSculptMode && !isModel && (
              <Button variant="outline" size="sm" onClick={() => onOpenSculptMode(node.id)}>
                <Wand2 size={12} /> Moldear / Editar bordes
              </Button>
            )}
          </div>
        )}
      </Section>

      {/* Desglose de piezas hijas (grupos / escenarios) y submallas internas (GLB/OBJ) */}
      {(childNodes.length > 0 || submeshes.length > 0) && (
        <Section title={`Piezas internas (${childNodes.length + submeshes.length})`} icon={<Layers size={13} />}>
          {childNodes.length > 0 && (
            <div className="space-y-1">
              <div className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-slate-500">Hijos en la jerarquía</div>
              {childNodes.map((child) => (
                <div key={child.id} className="flex items-center gap-2 rounded-md border border-line bg-ink-925 px-2 py-1 text-[11px]">
                  <button type="button" onClick={() => onOpenNode(child.id)} className="min-w-0 flex-1 truncate text-left text-slate-200 hover:text-violet-300">
                    {child.name}
                  </button>
                  <button type="button" onClick={() => onPatch(child.id, { visible: !child.visible })} aria-label="Mostrar/ocultar hijo" className="text-slate-400 hover:text-white">
                    {child.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                  </button>
                </div>
              ))}
            </div>
          )}
          {submeshes.length > 0 && (
            <div className="space-y-1">
              <div className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-slate-500">Submallas del modelo importado</div>
              <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                {submeshes.map((sm) => {
                  const ov: SubmeshOverride = node.submeshOverrides?.[sm.key] ?? {};
                  const isHidden = ov.deleted || ov.visible === false;
                  const updateOv = (patch: Partial<SubmeshOverride>) => {
                    onPatch(node.id, {
                      submeshOverrides: { ...(node.submeshOverrides ?? {}), [sm.key]: { ...ov, ...patch } },
                    });
                  };
                  return (
                    <div key={sm.key} className={cx('flex items-center gap-2 rounded-md border border-line bg-ink-925 px-2 py-1 text-[10.5px]', ov.deleted && 'opacity-45 line-through')}>
                      <span className="min-w-0 flex-1 truncate text-slate-200">{sm.name}</span>
                      <span className="shrink-0 font-mono text-[9.5px] text-slate-500">{sm.triangles} tri</span>
                      <input type="color" aria-label={`Color ${sm.name}`} value={ov.color ?? '#a7b0c0'} onChange={(e) => updateOv({ color: e.target.value })}
                        className="h-5 w-6 shrink-0 cursor-pointer rounded border border-line bg-transparent p-0" />
                      <button type="button" title={isHidden ? 'Mostrar pieza' : 'Ocultar pieza'} onClick={() => updateOv({ visible: isHidden, deleted: false })} className="text-slate-400 hover:text-white">
                        {isHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                      </button>
                      <button type="button" title="Eliminar / restaurar pieza" onClick={() => updateOv({ deleted: !ov.deleted })} className="text-slate-400 hover:text-red-300">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Section>
      )}

      {/* Geometría */}
      {prim && (
        <Section title={`Geometría · ${PRIMITIVE_LABEL[prim]}`} icon={<Brush size={13} />}>
          <div className="space-y-1.5">
            {PRIMITIVES[prim].params.map((def) => (
              <Slider
                key={def.key}
                label={def.label}
                value={Number(node.params?.[def.key] ?? (def as unknown as { def: number }).def)}
                min={def.min}
                max={def.max}
                step={def.step}
                onChange={(v) => onSetParams(node.id, { [def.key]: def.integer ? Math.round(v) : v })}
                format={(v) => (def.integer ? String(Math.round(v)) : v.toFixed(2))}
              />
            ))}
          </div>
          {stats && (
            <p className="font-mono text-[10px] text-slate-500">
              {stats.vertices.toLocaleString('es')} vért · {stats.polygons.toLocaleString('es')} tri · {stats.uvs.toLocaleString('es')} UV
            </p>
          )}
          <p className="text-[10px] leading-relaxed text-slate-500">
            Los parámetros reconstruyen la malla en tiempo real (modelado paramétrico tipo Blender). Duplica la pieza (Ctrl+D) para combinar formas.
          </p>
        </Section>
      )}

      {/* Modelo importado + auto-rig real SkinnedMesh + selector de clips GLB */}
      {isModel && (
        <Section title="Modelo importado · huesos, piel y clips" icon={<Bone size={13} />}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <label className="flex items-center gap-2 text-[11px] text-slate-300">
              Clips GLB embebidos
              <Toggle checked={node.rigEnabled === true} onChange={(rigEnabled) => onPatch(node.id, { rigEnabled: rigEnabled ? true : undefined })} ariaLabel="Activar clips GLB" />
            </label>
            {onToggleAutoRig && (
              <label className="flex items-center gap-2 text-[11px] text-violet-200">
                Auto-rig SkinnedMesh real
                <Toggle checked={node.autoRig?.enabled === true} onChange={(en) => onToggleAutoRig(node.id, en)} ariaLabel="Activar auto-rig real" />
              </label>
            )}
            <Button variant="subtle" size="sm" onClick={() => onCreateBoneRig(node.id)}>
              <Bone size={12} /> Crear nodos-hueso
            </Button>
          </div>
          {clips.length > 0 && (
            <div className="grid grid-cols-1 gap-2 rounded-md border border-line bg-ink-925/70 p-2 sm:grid-cols-2">
              <label className="flex items-center gap-2">
                <span className="text-[10.5px] text-slate-400">Clip</span>
                <Select
                  className="flex-1"
                  ariaLabel="Seleccionar clip GLB"
                  value={node.activeClip ?? '*'}
                  onChange={(v) => onPatch(node.id, { activeClip: v, rigEnabled: true })}
                  options={[{ value: '*', label: 'Todos los clips' }, ...clips.map((c) => ({ value: c, label: c }))]}
                />
              </label>
              <Slider label="Velocidad" value={node.clipSpeed ?? 1} min={0.1} max={3} step={0.1}
                onChange={(clipSpeed) => onPatch(node.id, { clipSpeed }, { coalesce: true })} format={(n) => `${n.toFixed(1)}×`} />
            </div>
          )}
          {node.autoRig?.enabled && (
            <div className="space-y-1.5 rounded-md border border-violet-500/35 bg-violet-600/[0.08] p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold text-violet-100">Huesos unidos a la piel (12 huesos)</span>
                <label className="flex items-center gap-1.5 text-[10px] text-slate-300">
                  Ver huesos
                  <Toggle checked={node.autoRig.showHelper !== false} onChange={(showHelper) => onPatch(node.id, { autoRig: { ...node.autoRig!, showHelper } })} ariaLabel="Mostrar huesos" />
                </label>
              </div>
              <div className="flex flex-wrap gap-1">
                {(['idle', 'walk', 'run', 'jump', 'wave', 'none'] as NonNullable<AutoRigSpec['pose']>[]).map((pose) => (
                  <button key={pose} type="button" onClick={() => onPatch(node.id, { autoRig: { ...node.autoRig!, pose } })}
                    className={cx('rounded border px-2 py-0.5 text-[10px] font-medium capitalize',
                      (node.autoRig?.pose ?? 'idle') === pose ? 'border-violet-400 bg-violet-600 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                    {pose === 'none' ? 'Reposo' : pose === 'idle' ? 'Respirar' : pose === 'walk' ? 'Caminar' : pose === 'run' ? 'Correr' : pose === 'jump' ? 'Saltar' : 'Saludar'}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="text-[10px] leading-relaxed text-slate-500">
            «Auto-rig SkinnedMesh real» enlaza los vértices del modelo a 12 huesos con pesos automáticos y muestra el esqueleto. Usa «Rol: Jugador / NPC» arriba para comportamiento en Play Mode.
          </p>
          {node.vertices !== undefined && (
            <p className="font-mono text-[10px] text-slate-500">
              {node.vertices.toLocaleString('es')} vért · {(node.polygons ?? 0).toLocaleString('es')} tri
              {node.modelResourceId ? <> · recurso <button type="button" className="text-violet-300 underline-offset-2 hover:underline" onClick={() => onOpenResource(node.modelResourceId!)}>«{doc.resources.find((r) => r.id === node.modelResourceId)?.name ?? '—'}»</button></> : null}
            </p>
          )}
        </Section>
      )}

      {/* Material y color directo */}
      {isMesh && !isModel && (
        <Section title="Color y material" icon={<Box size={13} />}>
          {mat && onUpdateMaterial && (
            <div className="space-y-1.5 pb-1">
              <div className="grid grid-cols-[64px_1fr] items-center gap-2">
                <span className="text-[11px] text-slate-300">Color</span>
                <ColorField value={mat.color} onChange={(color) => onUpdateMaterial(mat.id, { color })} ariaLabel="Color del objeto" />
              </div>
              <Slider label="Rugosidad" value={mat.roughness} min={0} max={1} step={0.02} onChange={(roughness) => onUpdateMaterial(mat.id, { roughness })} />
              <Slider label="Metálico" value={mat.metalness} min={0} max={1} step={0.02} onChange={(metalness) => onUpdateMaterial(mat.id, { metalness })} />
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="h-6 w-6 shrink-0 rounded-md border border-white/15" style={{ background: mat?.color ?? '#3a4358' }} />
            <Select
              ariaLabel="Material de la pieza"
              className="flex-1"
              value={node.materialId ?? ''}
              options={doc.materials.map((m: MaterialDef) => ({ value: m.id, label: m.name }))}
              onChange={(id) => { if (id) onAssignMaterial(node.id, id); }}
            />
          </div>
          {detailed && mat && (
            <p className="font-mono text-[10px] text-slate-500">
              Metal {mat.metalness.toFixed(2)} · Rugosidad {mat.roughness.toFixed(2)} · Opacidad {mat.opacity.toFixed(2)}
            </p>
          )}
        </Section>
      )}

      {/* Físicas */}
      {isMesh && (
        <Section title="Físicas y colisión" icon={<Atom size={13} />}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-300">Físicas activas (cuerpo rígido Rapier)</span>
            <Toggle checked={node.physicsEnabled} onChange={(physicsEnabled) => onPatch(node.id, { physicsEnabled })} ariaLabel="Físicas activas" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-2">
              <span className="w-[62px] shrink-0 text-[11px] text-slate-400">Tipo</span>
              <Select className="flex-1" value={node.physicsType} options={PHYSICS_TYPES} onChange={(v) => onPatch(node.id, { physicsType: v as PhysicsType })} ariaLabel="Tipo de cuerpo" />
            </label>
            <label className="flex items-center gap-2">
              <span className="w-[62px] shrink-0 text-[11px] text-slate-400">Colisión</span>
              <Select className="flex-1" value={node.collisionShape} options={COLLISION_SHAPES} onChange={(v) => onPatch(node.id, { collisionShape: v })} ariaLabel="Forma de colisión" />
            </label>
          </div>
          <Slider label="Masa" value={node.mass} min={0.1} max={50} step={0.1} onChange={(mass) => onPatch(node.id, { mass }, { coalesce: true })} format={(n) => `${n.toFixed(1)} kg`} />
          <Slider label="Rebote" value={node.restitution} min={0} max={1} step={0.02} onChange={(restitution) => onPatch(node.id, { restitution }, { coalesce: true })} />
          <Slider label="Fricción" value={node.friction} min={0} max={1} step={0.02} onChange={(friction) => onPatch(node.id, { friction }, { coalesce: true })} />
          <div className="rounded-md border border-line bg-ink-925/60 px-2 py-1.5 text-[10px] leading-relaxed text-slate-400">
            <div className="flex items-center justify-between gap-2">
              <span>Zonas pintadas: <span className="font-semibold text-slate-200">{zones.length}</span></span>
              {zones.length > 0 && (
                <button type="button" onClick={() => onPatch(node.id, { paintedZones: [] })}
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-red-300 hover:bg-red-500/15">
                  Borrar pintura
                </button>
              )}
            </div>
            {zones.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[9.5px]">
                <span className="text-cyan-300">Física {countLayer('physics')}</span>
                <span className="text-orange-300">Colisión {countLayer('collision')}</span>
                <span className="text-violet-300">Ambas {countLayer('both')}</span>
                {zoneBounce.length > 0 && <span className="text-slate-300">Rebote pintado ≈ {(zoneBounce.reduce((a, z) => a + (z.bounce ?? 0), 0) / zoneBounce.length).toFixed(2)}</span>}
                {zoneFriction.length > 0 && <span className="text-slate-300">Fricción pintada ≈ {(zoneFriction.reduce((a, z) => a + (z.friction ?? 0), 0) / zoneFriction.length).toFixed(2)}</span>}
              </div>
            )}
          </div>
          <p className="text-[10px] leading-relaxed text-slate-500">Pinta zonas directamente sobre el modelo en las secciones Físicas o Fácil (pincel 3D). Las zonas «Sin física» excluyen esa parte del cuerpo; las de colisión convierten la malla en colisionador.</p>
          {onOpenSculptMode && (
            <Button variant="primary" size="sm" className="w-full" onClick={() => onOpenSculptMode(node.id)}>
              <Wand2 size={12} /> Deformar cuerpo / curvas del modelo
            </Button>
          )}
        </Section>
      )}

      {/* Animación */}
      <Section title="Animación (desplegable en cualquier sección)" icon={<Play size={13} />}>
        <div className="flex flex-wrap gap-1">
          {ANIM_PRESETS.map((a) => (
            <button key={a.id} type="button" onClick={() => setPresetId(a.id)} title={a.desc}
              className={cx('rounded-md border px-2 py-1 text-[10.5px] font-medium transition-colors',
                presetId === a.id ? 'border-violet-400 bg-violet-600/20 text-white' : 'border-line bg-ink-850 text-slate-300 hover:bg-ink-800')}>
              {a.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          <Slider label="Intensidad" value={intensity} min={0.2} max={2.5} step={0.1} onChange={setIntensity} />
          <Slider label="Ciclos" value={cycles} min={1} max={6} step={1} onChange={(v) => setCycles(Math.round(v))} format={(n) => `${Math.round(n)}×`} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="primary" size="sm" onClick={() => onApplyPreset(node.id, presetId, intensity, cycles)}>
            <Sparkles size={12} /> Aplicar preset de animación
          </Button>
          {trackKeys.length > 0 && (
            <Button variant="danger" size="sm" onClick={() => onRemoveTrack(node.id)}>
              <Trash2 size={12} /> Quitar pista ({trackKeys.length} claves)
            </Button>
          )}
        </div>
      </Section>

      {/* Juego: VFX, Audio 3D, Combate y Animator */}
      <NodeGameSection
        node={node}
        audioResources={doc.resources.filter((r) => r.category === 'Audio')}
        onPatch={(patch) => onPatch(node.id, patch)}
        defaultOpen={detailed}
      />

      {/* Script */}
      {(detailed || node.scriptEnabled) && (
        <Section title="Script (Play Mode)" icon={<Play size={13} />} defaultOpen={detailed}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-300">Ejecutar script JavaScript en Play Mode</span>
            <Toggle checked={node.scriptEnabled === true} onChange={(scriptEnabled) => onPatch(node.id, { scriptEnabled })} ariaLabel="Activar script" />
          </div>
          {node.scriptEnabled && (
            <textarea
              aria-label="Código del script"
              value={node.scriptCode ?? ''}
              onChange={(e) => onPatch(node.id, { scriptCode: e.target.value }, { coalesce: true })}
              spellCheck={false}
              placeholder={'// this.node, this.time, this.dt, this.setRotation(x,y,z)…'}
              className="h-28 w-full resize-y rounded-md border border-line bg-ink-925 p-2 font-mono text-[10.5px] text-slate-100 outline-none focus:border-violet-500"
            />
          )}
        </Section>
      )}
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line bg-ink-850 px-2 py-1.5">
      <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-slate-500">{label}</div>
      <div className="truncate text-[11px] text-slate-200">{value}</div>
    </div>
  );
}
