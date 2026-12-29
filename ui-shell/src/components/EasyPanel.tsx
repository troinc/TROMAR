import {
  Atom, Bone, Brush, CloudSun, Code2, Cuboid, Eraser, FolderOpen, Globe2, Move, Palette, Play, Plus, Scissors, Sparkles, Spline, Trash2, Undo2, Upload, Users, Wand2, X,
} from 'lucide-react';
import type {
  EditSubMode, PaintLayer, ProjectDoc, RenderSettings, SceneNode, SculptBrush, SkyPresetId, Workspace, WorldSettings,
} from '../types';
import { ANIM_PRESETS, type AnimPresetId, type TestSceneId } from '../engine/presets';
import { SKY_PRESETS } from '../engine/world';
import { DEFAULT_RENDER_SETTINGS } from '../engine/project';
import { SCRIPT_TEMPLATES } from '../engine/scripting';
import type { MeshOpId } from './ModelingPanel';
import RoleSelect from './RoleSelect';
import NodeGameSection from './NodeGameSection';
import { Button, cx, IconButton, Panel, Section, Select, Slider, Toggle, Vec3Row } from './ui';

interface Props {
  doc: ProjectDoc;
  selectedNode: SceneNode | null;
  paintPhysicsMode: boolean;
  onTogglePaintPhysics: (v: boolean) => void;
  paintLayer: PaintLayer;
  onPaintLayer: (layer: PaintLayer) => void;
  paintBounce: number;
  onPaintBounce: (v: number) => void;
  paintFriction: number;
  onPaintFriction: (v: number) => void;
  paintRadius?: number;
  onPaintRadius?: (v: number) => void;
  paintErase?: boolean;
  onPaintErase?: (v: boolean) => void;
  onUndoPaintStroke?: () => void;
  editSubMode?: EditSubMode;
  onEditSubMode?: (mode: EditSubMode) => void;
  sculptBrush?: SculptBrush;
  onSculptBrush?: (b: SculptBrush) => void;
  sculptRadius?: number;
  onSculptRadius?: (v: number) => void;
  sculptStrength?: number;
  onSculptStrength?: (v: number) => void;
  onRunMeshOp?: (op: MeshOpId, param?: number) => Promise<void>;
  onToggleAutoRig?: (id: string, enabled: boolean) => void;
  onAddCustomRole?: (role: string) => void;
  onUpdateWorld?: (patch: Partial<WorldSettings>) => void;
  onApplySky?: (id: SkyPresetId) => void;
  onUpdateRender?: (patch: Partial<RenderSettings>) => void;
  onOpenDetail: (id: string) => void;
  onOpenWorld: () => void;
  onOpenWorkspace?: (w: Workspace) => void;
  onOpenFolders?: () => void;
  onClearPaintedZones: (id: string) => void;
  onSelectNode: (id: string) => void;
  onPatchNode: (id: string, patch: Partial<SceneNode>) => void;
  onApplyPreset: (nodeId: string, preset: AnimPresetId, intensity: number, cycles: number) => void;
  onImport: () => void;
  onAddCube: () => void;
  onDeleteNode: (id: string) => void;
  onStartPlayMode: () => void;
  onStartPhysicsSim: () => void;
  simRunning: boolean;
  onStopPhysicsSim: () => void;
  onLoadTestScene: (id: TestSceneId) => void;
  onSwitchToAdvanced: () => void;
  onClose?: () => void;
}

/**
 * Modo Fácil completo: adapta TODAS las opciones de Modo Medio / Detallado en
 * tarjetas grandes y desplegables — sin quitar funcionalidades importantes.
 */
export default function EasyPanel(p: Props) {
  const node = p.selectedNode;
  const isMesh = node?.kind === 'mesh';
  const paintedCount = node?.paintedZones?.length ?? 0;
  const world = p.doc.world;
  const render = p.doc.render ?? DEFAULT_RENDER_SETTINGS;
  const countLayer = (layer: PaintLayer) => (node?.paintedZones ?? []).filter((z) => (z.layer ?? 'both') === layer).length;
  const PAINT_LAYERS: { id: PaintLayer; label: string; dot: string; hint: string }[] = [
    { id: 'physics', label: 'Física', dot: 'bg-cyan-400', hint: 'Solo cuerpo físico: rebote y fricción propios.' },
    { id: 'collision', label: 'Colisión', dot: 'bg-orange-400', hint: 'Solo colisionador sólido sobre el polígono.' },
    { id: 'both', label: 'Ambas', dot: 'bg-violet-400', hint: 'Física + colisión pintada sobre el 3D.' },
    { id: 'none', label: 'Sin física', dot: 'bg-rose-500', hint: 'Marca una parte del cuerpo para EXCLUIRLA de físicas.' },
  ];

  return (
    <Panel
      title="Modo Fácil (completo)"
      icon={<Sparkles size={14} />}
      className="flex-1"
      bodyClassName="flex flex-col"
      actions={p.onClose ? <IconButton title="Cerrar panel" aria-label="Cerrar modo fácil" onClick={p.onClose}><X size={14} /></IconButton> : undefined}
    >
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {/* 1. Acciones rápidas */}
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant="primary" size="md" className="w-full" onClick={p.onImport}>
            <Upload size={14} /> Importar 3D
          </Button>
          <Button variant="subtle" size="md" className="w-full" onClick={p.onAddCube}>
            <Plus size={14} /> Añadir cubo
          </Button>
        </div>

        {/* 2. Selector de objeto + Rol desplegable (+ crear rol) */}
        <div className="space-y-2 rounded-xl border border-line bg-ink-850/80 p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-400">Objeto seleccionado</span>
            {node && (
              <button type="button" onClick={() => p.onDeleteNode(node.id)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-red-300 hover:bg-red-500/15">
                <Trash2 size={11} /> Borrar
              </button>
            )}
          </div>
          {p.doc.nodes.length > 0 ? (
            <Select
              value={node?.id ?? ''}
              ariaLabel="Objeto seleccionado"
              onChange={p.onSelectNode}
              options={[
                ...(node ? [] : [{ value: '', label: '— Elige un objeto —' }]),
                ...p.doc.nodes.map((n) => ({ value: n.id, label: n.name })),
              ]}
            />
          ) : (
            <p className="text-[11px] leading-relaxed text-slate-400">
              Aún no hay modelos. Toca <strong className="text-white">Importar 3D</strong> o abre <strong className="text-violet-300">Modelos de comunidad</strong>.
            </p>
          )}
          {node && (
            <div className="space-y-1">
              <span className="block text-[9.5px] font-semibold uppercase tracking-[0.09em] text-slate-500">Rol del objeto (o crear nuevo)</span>
              <RoleSelect
                value={node.tag || 'Sin etiqueta'}
                customRoles={p.doc.customRoles}
                onChange={(tag) => p.onPatchNode(node.id, { tag })}
                onAddCustomRole={(r) => p.onAddCustomRole?.(r)}
                ariaLabel="Rol del objeto"
              />
            </div>
          )}
        </div>

        {/* 3. Transformación rápida */}
        {node && (
          <Section title="Mover, rotar y escala" icon={<Move size={13} />} defaultOpen={false}>
            <Vec3Row label="Posición" value={node.position} step={0.1} onChange={(position) => p.onPatchNode(node.id, { position })} />
            <Vec3Row label="Rotación" value={node.rotation} step={5} onChange={(rotation) => p.onPatchNode(node.id, { rotation })} />
            <Vec3Row label="Escala" value={node.scale} step={0.05} onChange={(scale) => p.onPatchNode(node.id, { scale })} />
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-[11px] text-slate-300">Visible <Toggle checked={node.visible} onChange={(visible) => p.onPatchNode(node.id, { visible })} ariaLabel="Visible" /></label>
              <label className="flex items-center gap-2 text-[11px] text-slate-300">Bloqueado <Toggle checked={node.locked} onChange={(locked) => p.onPatchNode(node.id, { locked })} ariaLabel="Bloqueado" /></label>
            </div>
          </Section>
        )}

        {/* 4. Físicas, Colisiones & Pintura 3D profunda */}
        {isMesh && node && (
          <Section title="Físicas, colisión y pincel 3D" icon={<Atom size={13} />}>
            <button
              type="button"
              onClick={() => {
                const next = !node.physicsEnabled;
                p.onPatchNode(node.id, {
                  physicsEnabled: next,
                  physicsType: next ? (node.physicsType || 'Dinámica') : node.physicsType,
                  collisionShape: node.primitive === 'model' ? 'Malla (trimesh)' : node.collisionShape,
                });
              }}
              className={cx(
                'flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold transition-all active:scale-[0.98]',
                node.physicsEnabled ? 'bg-emerald-600 text-white shadow-glow' : 'bg-violet-600 text-white shadow-glow',
              )}
            >
              <Atom size={15} />
              {node.physicsEnabled ? 'Físicas ACTIVADAS ✓' : 'Activar físicas en este modelo'}
            </button>

            <div className="flex items-center justify-between rounded-lg border border-line bg-ink-925 px-2.5 py-1.5">
              <span className="text-[11px] text-slate-200">¿Cae por gravedad?</span>
              <Toggle
                checked={node.physicsEnabled && node.physicsType === 'Dinámica'}
                onChange={(isDyn) => p.onPatchNode(node.id, { physicsEnabled: true, physicsType: isDyn ? 'Dinámica' : 'Estática' })}
                ariaLabel="Mover por gravedad"
              />
            </div>

            <div className="grid grid-cols-3 gap-1">
              {([['Caja', 'Caja'], ['Esfera', 'Esfera'], ['Malla (trimesh)', 'Exacta']] as const).map(([val, label]) => (
                <button key={val} type="button" onClick={() => p.onPatchNode(node.id, { physicsEnabled: true, collisionShape: val })}
                  className={cx('h-7 rounded-lg border text-[10px] font-semibold',
                    node.collisionShape === val ? 'border-violet-400 bg-violet-600 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-2 rounded-lg border border-line bg-ink-925/80 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold text-slate-200">Pintura 3D profunda</span>
                <span className="font-mono text-[9.5px] text-violet-300">{paintedCount} trazo(s)</span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {PAINT_LAYERS.map((l) => (
                  <button key={l.id} type="button" onClick={() => p.onPaintLayer(l.id)} title={l.hint}
                    className={cx('inline-flex h-7 items-center justify-center gap-1 rounded-md border text-[10px] font-semibold',
                      p.paintLayer === l.id ? 'border-violet-400 bg-violet-600 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                    <span className={cx('h-2 w-2 rounded-full', l.dot)} /> {l.label}
                  </button>
                ))}
              </div>
              {p.paintLayer !== 'collision' && p.paintLayer !== 'none' && (
                <div className="grid grid-cols-2 gap-1.5">
                  <Slider label="Rebote" value={p.paintBounce} min={0} max={1} step={0.05} onChange={p.onPaintBounce} />
                  <Slider label="Fricción" value={p.paintFriction} min={0} max={1} step={0.05} onChange={p.onPaintFriction} />
                </div>
              )}
              {p.onPaintRadius && (
                <div className="flex items-center gap-1.5">
                  <div className="flex-1"><Slider label="Tamaño" value={p.paintRadius ?? 0.28} min={0.08} max={2} step={0.04} onChange={p.onPaintRadius} format={(n) => `${n.toFixed(2)} m`} /></div>
                  {p.onPaintErase && (
                    <button type="button" onClick={() => p.onPaintErase!(!p.paintErase)}
                      className={cx('h-6 rounded border px-1.5 text-[9.5px] font-semibold',
                        p.paintErase ? 'border-red-400 bg-red-600/25 text-red-200' : 'border-line bg-ink-925 text-slate-300')}>
                      Borrador
                    </button>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {p.onSculptBrush && (
                  <Button variant={p.sculptBrush && p.sculptBrush !== 'none' ? 'primary' : 'outline'} size="sm" className="w-full"
                    onClick={() => p.onSculptBrush?.(p.sculptBrush === 'inflate' ? 'none' : 'inflate')}>
                    <Wand2 size={12} /> {p.sculptBrush && p.sculptBrush !== 'none' ? 'Deformando cuerpo (clic/arrastra en 3D)…' : 'Deformar cuerpo / curvas (3D)'}
                  </Button>
                )}
              </div>
              <div className="flex gap-1">
                <Button variant={p.paintPhysicsMode ? 'primary' : 'outline'} size="sm" className="flex-1"
                  onClick={() => {
                    if (!p.paintPhysicsMode && p.paintLayer !== 'collision' && !node.physicsEnabled) {
                      p.onPatchNode(node.id, { physicsEnabled: true, collisionShape: node.primitive === 'model' ? 'Malla (trimesh)' : node.collisionShape });
                    }
                    p.onTogglePaintPhysics(!p.paintPhysicsMode);
                  }}>
                  <Brush size={12} /> {p.paintPhysicsMode ? 'Pintando en 3D…' : 'Pintar polígonos 3D'}
                </Button>
                {p.onUndoPaintStroke && (
                  <IconButton title="Deshacer último trazo" aria-label="Deshacer trazo" onClick={p.onUndoPaintStroke}><Undo2 size={13} /></IconButton>
                )}
                {(paintedCount > 0 || node.vertexPaint) && (
                  <IconButton title="Borrar toda la pintura" aria-label="Borrar pintura" onClick={() => p.onClearPaintedZones(node.id)}><Eraser size={13} /></IconButton>
                )}
              </div>
              {paintedCount > 0 && (
                <div className="flex flex-wrap gap-x-2 font-mono text-[9px] text-slate-400">
                  <span className="text-cyan-300">Física {countLayer('physics')}</span>
                  <span className="text-orange-300">Colisión {countLayer('collision')}</span>
                  <span className="text-violet-300">Ambas {countLayer('both')}</span>
                </div>
              )}
            </div>

            <Slider label="Rebote obj." value={node.restitution} min={0} max={1} step={0.05} onChange={(restitution) => p.onPatchNode(node.id, { physicsEnabled: true, restitution })} />
            <div className="flex gap-1.5">
              {p.simRunning ? (
                <Button variant="danger" size="sm" className="flex-1" onClick={p.onStopPhysicsSim}>Detener</Button>
              ) : (
                <Button variant="subtle" size="sm" className="flex-1" onClick={p.onStartPhysicsSim}><Play size={12} /> Probar caída</Button>
              )}
              <Button variant="primary" size="sm" className="flex-1" onClick={p.onStartPlayMode}><Play size={12} /> Jugar POV</Button>
            </div>
          </Section>
        )}

        {/* 5. Modelado 3D y Escultura (adaptado, no eliminado) */}
        {isMesh && node && (
          <Section title="Moldear y quitar bordes" icon={<Scissors size={13} />} defaultOpen={false}>
            {p.onEditSubMode && (
              <div className="grid grid-cols-4 gap-1">
                {([['none', 'Obj.'], ['vertices', 'Vért.'], ['edges', 'Bordes'], ['faces', 'Caras']] as const).map(([m, lbl]) => (
                  <button key={m} type="button" onClick={() => p.onEditSubMode!(m)}
                    className={cx('h-6 rounded border text-[9.5px] font-semibold',
                      p.editSubMode === m ? 'border-violet-400 bg-violet-600 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                    {lbl}
                  </button>
                ))}
              </div>
            )}
            {p.onSculptBrush && (
              <div className="space-y-1">
                <div className="grid grid-cols-3 gap-1">
                  {([['none', 'Off'], ['raise', 'Elevar'], ['lower', 'Hundir'], ['smooth', 'Suavizar'], ['flatten', 'Aplanar'], ['inflate', 'Inflar']] as const).map(([b, lbl]) => (
                    <button key={b} type="button" onClick={() => p.onSculptBrush!(b)}
                      className={cx('h-6 rounded border text-[9.5px] font-semibold',
                        p.sculptBrush === b ? 'border-emerald-400 bg-emerald-600 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                      {lbl}
                    </button>
                  ))}
                </div>
                {p.sculptBrush && p.sculptBrush !== 'none' && p.onSculptRadius && p.onSculptStrength && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <Slider label="Tam." value={p.sculptRadius ?? 0.65} min={0.1} max={4} step={0.05} onChange={p.onSculptRadius} />
                    <Slider label="Fuerza" value={p.sculptStrength ?? 0.45} min={0.05} max={1} step={0.05} onChange={p.onSculptStrength} />
                  </div>
                )}
              </div>
            )}
            {p.onRunMeshOp && (
              <div className="grid grid-cols-2 gap-1">
                <Button variant="subtle" size="sm" onClick={() => void p.onRunMeshOp!('dissolve', 0.03)}><Scissors size={11} /> Quitar bordes</Button>
                <Button variant="subtle" size="sm" onClick={() => void p.onRunMeshOp!('bevel', 0.08)}>Bisel suave</Button>
                <Button variant="subtle" size="sm" onClick={() => void p.onRunMeshOp!('weld', 0.008)}>Soldar</Button>
                <Button variant="subtle" size="sm" onClick={() => void p.onRunMeshOp!('subdivide', 0.28)}>Subdividir</Button>
                <Button variant="subtle" size="sm" onClick={() => void p.onRunMeshOp!('autosmooth', 42)}>Auto-Smooth</Button>
                <Button variant="subtle" size="sm" onClick={() => void p.onRunMeshOp!('mirrorX')}>Espejo X</Button>
                <Button variant="subtle" size="sm" onClick={() => void p.onRunMeshOp!('pivotGround')}>Al suelo</Button>
                <Button variant="subtle" size="sm" onClick={() => void p.onRunMeshOp!('mergeAll')}>Unir mallas</Button>
              </div>
            )}
            <Button variant="outline" size="sm" className="w-full" onClick={() => p.onOpenWorkspace?.('Modelado 3D')}>
              <Wand2 size={11} /> Abrir panel completo de Modelado
            </Button>
          </Section>
        )}

        {/* 6. Huesos / Auto-Rig SkinnedMesh real */}
        {node && node.kind === 'mesh' && (
          <Section title="Huesos y piel (Rig)" icon={<Bone size={13} />} defaultOpen={false}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Clips GLB embebidos</span>
              <Toggle checked={node.rigEnabled === true} onChange={(rigEnabled) => p.onPatchNode(node.id, { rigEnabled: rigEnabled ? true : undefined })} ariaLabel="Clips GLB" />
            </div>
            {p.onToggleAutoRig && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-violet-200">Auto-rig SkinnedMesh real</span>
                <Toggle checked={node.autoRig?.enabled === true} onChange={(en) => p.onToggleAutoRig!(node.id, en)} ariaLabel="Auto-rig" />
              </div>
            )}
          </Section>
        )}

        {/* 7. Animaciones por defecto */}
        <Section title="Animaciones por defecto" icon={<Spline size={13} />} defaultOpen={false}>
          <div className="grid grid-cols-2 gap-1">
            {ANIM_PRESETS.slice(0, 6).map((preset) => (
              <button key={preset.id} type="button" disabled={!node}
                onClick={() => node && p.onApplyPreset(node.id, preset.id, 1, 2)}
                className={cx('flex h-8 items-center justify-center gap-1 rounded-md border border-line bg-ink-925 text-[10.5px] font-semibold text-slate-200',
                  node ? 'hover:border-violet-500 hover:bg-violet-600/20' : 'opacity-40')}>
                <Play size={10} /> {preset.label}
              </button>
            ))}
          </div>
        </Section>

        {/* 8. Atmósfera, Cielo, Nubes y Render editables aquí mismo */}
        {world && p.onUpdateWorld && p.onUpdateRender && (
          <Section title="Atmósfera, cielo y render" icon={<CloudSun size={13} />} defaultOpen={false}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Domo de cielo</span>
              <Toggle checked={world.skyPreset !== 'studio'} onChange={(on) => p.onApplySky?.(on ? 'clear' : 'studio')} ariaLabel="Cielo" />
            </div>
            {p.onApplySky && (
              <div className="flex flex-wrap gap-1">
                {SKY_PRESETS.filter((s) => s.id !== 'studio').slice(0, 6).map((s) => (
                  <button key={s.id} type="button" onClick={() => p.onApplySky!(s.id)}
                    className={cx('rounded border px-1.5 py-0.5 text-[9.5px]', world.skyPreset === s.id ? 'border-violet-400 bg-violet-600/20 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                    {s.label}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Sol</span>
              <Toggle checked={world.sunEnabled} onChange={(sunEnabled) => p.onUpdateWorld!({ sunEnabled, skyPreset: world.skyPreset === 'studio' ? 'clear' : world.skyPreset })} ariaLabel="Sol" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Nubes</span>
              <Toggle checked={world.cloudsEnabled} onChange={(cloudsEnabled) => p.onUpdateWorld!({ cloudsEnabled, skyPreset: world.skyPreset === 'studio' ? 'clear' : world.skyPreset })} ariaLabel="Nubes" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Niebla</span>
              <Toggle checked={render.fogEnabled} onChange={(fogEnabled) => p.onUpdateRender!({ fogEnabled })} ariaLabel="Niebla" />
            </div>
            <Slider label="Exposición" value={render.exposure} min={0.2} max={2.5} step={0.05} onChange={(exposure) => p.onUpdateRender!({ exposure })} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Sombras</span>
              <Toggle checked={render.shadows} onChange={(shadows) => p.onUpdateRender!({ shadows })} ariaLabel="Sombras" />
            </div>
            <Button variant="subtle" size="sm" className="w-full" onClick={p.onOpenWorld}>
              <Globe2 size={11} /> Ajustes completos de Atmósfera
            </Button>
          </Section>
        )}

        {/* 9. Script JS rápido */}
        {node && (
          <Section title="Script / Lógica (Play Mode)" icon={<Code2 size={13} />} defaultOpen={false}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Script activo</span>
              <Toggle checked={node.scriptEnabled === true} onChange={(scriptEnabled) => p.onPatchNode(node.id, { scriptEnabled })} ariaLabel="Script" />
            </div>
            <Select
              value=""
              ariaLabel="Plantilla de script"
              onChange={(id) => {
                const tpl = SCRIPT_TEMPLATES.find((t) => t.id === id);
                if (tpl) p.onPatchNode(node.id, { scriptEnabled: true, scriptCode: tpl.code });
              }}
              options={[{ value: '', label: 'Elegir plantilla…' }, ...SCRIPT_TEMPLATES.map((t) => ({ value: t.id, label: t.label }))]}
            />
          </Section>
        )}

        {/* 9b. Juego: VFX, Audio 3D, Combate y Animator (paridad total con Inspector) */}
        {node && (
          <NodeGameSection
            node={node}
            audioResources={p.doc.resources.filter((r) => r.category === 'Audio')}
            onPatch={(patch) => p.onPatchNode(node.id, patch)}
            defaultOpen={false}
          />
        )}

        {/* 10. Accesos directos a todas las secciones y carpetas */}
        <div className="space-y-1.5 rounded-xl border border-line bg-ink-850/80 p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-400">Secciones y carpetas</div>
          <div className="grid grid-cols-3 gap-1">
            {p.onOpenWorkspace && (
              <>
                <Button variant="subtle" size="sm" onClick={() => p.onOpenWorkspace!('Toolbox')}><Users size={11} /> Comunidad</Button>
                <Button variant="subtle" size="sm" onClick={() => p.onOpenWorkspace!('Modelado 3D')}><Cuboid size={11} /> Modelar</Button>
                <Button variant="subtle" size="sm" onClick={() => p.onOpenWorkspace!('Materiales')}><Palette size={11} /> Material</Button>
                <Button variant="subtle" size="sm" onClick={() => p.onOpenWorkspace!('Físicas')}><Atom size={11} /> Físicas</Button>
                <Button variant="subtle" size="sm" onClick={() => p.onOpenWorkspace!('Animación')}><Spline size={11} /> Animar</Button>
                <Button variant="subtle" size="sm" onClick={() => p.onOpenWorkspace!('Juego')}><Sparkles size={11} /> Juego</Button>
              </>
            )}
            <Button variant="subtle" size="sm" onClick={p.onOpenWorld}><Globe2 size={11} /> Atmósfera</Button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {p.onOpenFolders && (
              <Button variant="outline" size="sm" onClick={p.onOpenFolders}><FolderOpen size={11} /> Carpetas</Button>
            )}
            <Button variant="outline" size="sm" disabled={!node} onClick={() => { if (node) p.onOpenDetail(node.id); }}>
              Editor piezas
            </Button>
          </div>
        </div>

        {/* Escenas opcionales de prueba */}
        <div className="space-y-1 rounded-xl border border-line bg-ink-850/60 p-2.5">
          <div className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-slate-500">Pruebas rápidas (opcional)</div>
          <div className="grid grid-cols-3 gap-1">
            <Button variant="subtle" size="sm" onClick={() => p.onLoadTestScene('render')}>Render</Button>
            <Button variant="subtle" size="sm" onClick={() => p.onLoadTestScene('animation')}>Animación</Button>
            <Button variant="subtle" size="sm" onClick={() => p.onLoadTestScene('physics')}>Físicas</Button>
          </div>
        </div>

        <button type="button" onClick={p.onSwitchToAdvanced}
          className="w-full rounded-lg border border-line bg-ink-925 py-2 text-[10.5px] font-semibold text-slate-400 transition-colors hover:border-line-strong hover:text-white">
          Cambiar a vista Modo Medio / Detallado
        </button>
      </div>
    </Panel>
  );
}
