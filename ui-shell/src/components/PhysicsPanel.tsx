import { Atom, Brush, CircleAlert, Eraser, Loader2, Play, RotateCcw, Square, Undo2, X } from 'lucide-react';
import type { PaintLayer, PhysicsType, ProjectDoc, SceneNode } from '../types';
import { COLLISION_SHAPES, PHYSICS_TYPES } from '../data/options';
import { Button, cx, IconButton, NumberField, Panel, Section, Select, Slider, Toggle } from './ui';

interface Props {
  doc: ProjectDoc;
  selectedNode: SceneNode | null;
  simRunning: boolean;
  simStarting: boolean;
  simBodies: number;
  simTime: number;
  simError: string | null;
  gravity: number;
  onGravity: (v: number) => void;
  ground: boolean;
  onGround: (v: boolean) => void;
  canRestore: boolean;
  onStart: () => void;
  onStop: () => void;
  onRestore: () => void;
  onSelectNode: (id: string) => void;
  onUpdateNode: (id: string, patch: Partial<SceneNode>) => void;
  /** Pincel 3D de físicas / colisión. */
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
  onClearPaintedZones: (id: string) => void;
  onClose?: () => void;
}

export default function PhysicsPanel(p: Props) {
  const bodyNodes = p.doc.nodes.filter((n) => n.kind === 'mesh' && n.physicsEnabled);
  const locked = p.simRunning || p.simStarting;
  const node = p.selectedNode;
  const isMesh = node?.kind === 'mesh';
  const isModel = node?.primitive === 'model';
  const shapeOptions = COLLISION_SHAPES;
  const zones = node?.paintedZones ?? [];

  return (
    <Panel title="Físicas · Rapier" icon={<Atom size={14} />} className="flex-1" bodyClassName="flex flex-col"
      actions={p.onClose ? <IconButton title="Cerrar panel" aria-label="Cerrar panel de físicas" onClick={p.onClose}><X size={14} /></IconButton> : undefined}>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {/* Simulación */}
        <div className="rounded-lg border border-line bg-ink-850/70 p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-300">Simulación</span>
            <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset',
              p.simRunning ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/25' : 'bg-white/[0.04] text-slate-400 ring-white/[0.07]')}>
              <span className={cx('h-1.5 w-1.5 rounded-full', p.simRunning ? 'bg-emerald-400 pulse-dot' : 'bg-slate-500')} />
              {p.simRunning ? 'En ejecución' : p.simStarting ? 'Iniciando…' : 'Detenida'}
            </span>
          </div>

          <div className="flex gap-1.5">
            {!p.simRunning ? (
              <Button variant="primary" className="flex-1" onClick={p.onStart} disabled={p.simStarting || bodyNodes.length === 0}
                title={bodyNodes.length === 0 ? 'Activa las físicas en al menos un objeto' : 'Iniciar la simulación de cuerpos rígidos'}>
                {p.simStarting ? <Loader2 size={14} className="animate-spin" /> : <Play size={13} />} Iniciar
              </Button>
            ) : (
              <Button variant="subtle" className="flex-1" onClick={p.onStop}><Square size={12} /> Detener</Button>
            )}
            <Button variant="subtle" onClick={p.onRestore} disabled={!p.canRestore || p.simStarting} title="Detener y restaurar las poses previas a la simulación">
              <RotateCcw size={13} /> Restaurar
            </Button>
          </div>

          {p.simRunning && (
            <div className="mt-2 flex items-center justify-between rounded-md border border-line bg-ink-925 px-2 py-1.5 font-mono text-[10px] text-slate-400">
              <span><span className="text-slate-100">{p.simBodies}</span> cuerpo(s) en Rapier</span>
              <span>t = <span className="text-slate-100">{p.simTime.toFixed(2)}</span> s</span>
            </div>
          )}

          {p.simError && (
            <p className="mt-2 flex items-start gap-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-[10px] leading-relaxed text-red-200">
              <CircleAlert size={12} className="mt-0.5 shrink-0" /> {p.simError}
            </p>
          )}
          {bodyNodes.length === 0 && !p.simRunning && (
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
              Ningún objeto participa todavía. Selecciona una malla y activa «Físicas activas» abajo.
            </p>
          )}

          <div className="mt-2.5 grid grid-cols-[96px_1fr] items-center gap-2">
            <span className="text-[11px] text-slate-400">Gravedad Y</span>
            <NumberField value={p.gravity} onChange={p.onGravity} step={0.1} suffix="m/s²" disabled={locked} ariaLabel="Gravedad" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-line bg-ink-925 px-2 py-1.5">
            <span className="text-[11px] text-slate-300">Suelo de simulación (y = 0)</span>
            <Toggle checked={p.ground} onChange={p.onGround} disabled={locked} ariaLabel="Suelo de simulación" />
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">El suelo es un colisionador fijo de Rapier; no forma parte de la escena exportada.</p>
        </div>

        {/* Propiedades del objeto seleccionado */}
        {isMesh && node ? (
          <Section title={`Físicas de «${node.name}»`} icon={<Atom size={13} />}>
            <div className="flex items-center justify-between rounded-md border border-line bg-ink-925 px-2.5 py-1.5">
              <span className="text-[11px] text-slate-300">Físicas activas</span>
              <Toggle checked={node.physicsEnabled} disabled={locked} onChange={(physicsEnabled) => p.onUpdateNode(node.id, { physicsEnabled })} ariaLabel="Físicas activas" />
            </div>
            <div className="grid grid-cols-[74px_1fr] items-center gap-2">
              <span className="truncate text-[11px] text-slate-400">Tipo de cuerpo</span>
              <Select value={node.physicsType} disabled={locked || !node.physicsEnabled} ariaLabel="Tipo de cuerpo"
                onChange={(v) => p.onUpdateNode(node.id, { physicsType: v as PhysicsType })} options={PHYSICS_TYPES} />
            </div>
            <div className="grid grid-cols-[74px_1fr] items-center gap-2">
              <span className="truncate text-[11px] text-slate-400">Colisionador</span>
              <Select value={shapeOptions.includes(node.collisionShape) ? node.collisionShape : 'Caja'} disabled={locked || !node.physicsEnabled} ariaLabel="Forma de colisión"
                onChange={(collisionShape) => p.onUpdateNode(node.id, { collisionShape })} options={shapeOptions} />
            </div>
            <Slider label="Masa" value={node.mass} min={0.1} max={50} step={0.1} disabled={locked || !node.physicsEnabled || node.physicsType !== 'Dinámica'}
              onChange={(mass) => p.onUpdateNode(node.id, { mass })} format={(n) => `${n.toFixed(1)} kg`} />
            <Slider label="Fricción" value={node.friction} min={0} max={1} step={0.05} disabled={locked || !node.physicsEnabled}
              onChange={(friction) => p.onUpdateNode(node.id, { friction })} />
            <Slider label="Restitución" value={node.restitution} min={0} max={1} step={0.05} disabled={locked || !node.physicsEnabled}
              onChange={(restitution) => p.onUpdateNode(node.id, { restitution })} />
            <p className="text-[10px] leading-relaxed text-slate-500">
              {node.physicsType === 'Dinámica' && 'Cae por la gravedad y responde a colisiones e impulsos.'}
              {node.physicsType === 'Estática' && 'Cuerpo fijo: colisiona pero no se mueve.'}
              {node.physicsType === 'Cinemática' && 'Cuerpo no afectado por la gravedad; colisiona con velocidad propia nula.'}
              {isModel && ' Los modelos importados admiten Caja, Esfera, Cápsula y Malla (trimesh real).'}
            </p>

            {/* Pincel 3D: física, colisión o ambas con su rebote y fricción */}
            <div className="space-y-2 rounded-lg border border-violet-500/35 bg-violet-600/[0.07] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-100"><Brush size={12} className="text-violet-300" /> Pintar en el modelo (3D)</span>
                <span className="font-mono text-[10px] text-violet-300">{zones.length} zona(s)</span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {([
                  ['physics', 'Física', 'bg-cyan-400'],
                  ['collision', 'Colisión', 'bg-orange-400'],
                  ['both', 'Ambas', 'bg-violet-400'],
                  ['none', 'Sin física', 'bg-rose-500'],
                ] as const).map(([id, label, dot]) => (
                  <button key={id} type="button" onClick={() => p.onPaintLayer(id)} disabled={locked}
                    className={cx('inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border text-[10.5px] font-semibold transition-colors disabled:opacity-40',
                      p.paintLayer === id ? 'border-violet-400 bg-violet-600 text-white shadow-glow' : 'border-line bg-ink-925 text-slate-300 hover:border-line-strong')}>
                    <span className={cx('h-2 w-2 rounded-full', dot)} /> {label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] leading-relaxed text-slate-500">
                {p.paintLayer === 'physics' && 'Cian: zona con cuerpo físico propio (rebote y fricción pintados).'}
                {p.paintLayer === 'collision' && 'Naranja: colisionador sólido. La malla colisiona aunque no tenga físicas activas.'}
                {p.paintLayer === 'both' && 'Violeta: cuerpo físico + colisionador con el rebote y la fricción pintados.'}
                {p.paintLayer === 'none' && 'Rojo: excluye esta parte del cuerpo para que NO tenga físicas (igual que en el HTML).'}
              </p>
              {p.paintLayer !== 'collision' && p.paintLayer !== 'none' && (
                <div className="grid grid-cols-2 gap-2">
                  <Slider label="Rebote pintado" value={p.paintBounce} min={0} max={1} step={0.05} disabled={locked} onChange={p.onPaintBounce} format={(n) => n.toFixed(2)} />
                  <Slider label="Fricción pintada" value={p.paintFriction} min={0} max={1} step={0.05} disabled={locked} onChange={p.onPaintFriction} format={(n) => n.toFixed(2)} />
                </div>
              )}
              {p.onPaintRadius && (
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <Slider label="Tamaño pincel" value={p.paintRadius ?? 0.28} min={0.08} max={2.0} step={0.04} disabled={locked} onChange={p.onPaintRadius} format={(n) => `${n.toFixed(2)} m`} />
                  </div>
                  {p.onPaintErase && (
                    <button type="button" onClick={() => p.onPaintErase!(!p.paintErase)}
                      className={cx('h-7 rounded-md border px-2 text-[10px] font-semibold transition-colors',
                        p.paintErase ? 'border-red-400 bg-red-600/25 text-red-200' : 'border-line bg-ink-925 text-slate-300')}>
                      Borrador
                    </button>
                  )}
                </div>
              )}
              <div className="flex gap-1.5">
                <Button variant={p.paintPhysicsMode ? 'primary' : 'outline'} size="sm" className="flex-1" disabled={locked}
                  onClick={() => {
                    if (!p.paintPhysicsMode && p.paintLayer !== 'collision' && !node.physicsEnabled) {
                      p.onUpdateNode(node.id, { physicsEnabled: true, collisionShape: isModel ? 'Malla (trimesh)' : node.collisionShape });
                    }
                    p.onTogglePaintPhysics(!p.paintPhysicsMode);
                  }}>
                  <Brush size={12} /> {p.paintPhysicsMode ? 'Pintando… (clic en el 3D)' : 'Pintar zonas en el 3D'}
                </Button>
                {p.onUndoPaintStroke && (
                  <IconButton title="Deshacer último trazo de pintura" aria-label="Deshacer trazo" disabled={locked} onClick={p.onUndoPaintStroke}>
                    <Undo2 size={13} />
                  </IconButton>
                )}
                {zones.length > 0 && (
                  <IconButton title="Borrar pintura del modelo" aria-label="Borrar pintura" disabled={locked} onClick={() => p.onClearPaintedZones(node.id)}>
                    <Eraser size={13} />
                  </IconButton>
                )}
              </div>
              {zones.length > 0 && (
                <div className="flex flex-wrap gap-x-2 font-mono text-[9.5px] text-slate-400">
                  <span className="text-cyan-300">Física {zones.filter((z) => (z.layer ?? 'both') === 'physics').length}</span>
                  <span className="text-orange-300">Colisión {zones.filter((z) => (z.layer ?? 'both') === 'collision').length}</span>
                  <span className="text-violet-300">Ambas {zones.filter((z) => (z.layer ?? 'both') === 'both').length}</span>
                  <span className="text-rose-300">Sin física {zones.filter((z) => z.layer === 'none').length}</span>
                </div>
              )}
            </div>
          </Section>
        ) : (
          <p className="px-1 text-[10px] leading-relaxed text-slate-500">
            {node ? `«${node.name}» es ${node.kind === 'group' ? 'un grupo' : node.kind === 'camera' ? 'una cámara' : 'una luz'}; las físicas solo se aplican a mallas.` : 'Selecciona una malla en la escena para configurar su cuerpo rígido.'}
          </p>
        )}

        {/* Cuerpos participantes */}
        <Section title="Cuerpos en la simulación" icon={<Atom size={13} />}>
          {bodyNodes.length ? bodyNodes.map((n) => (
            <button key={n.id} type="button" onClick={() => p.onSelectNode(n.id)}
              className={cx('flex w-full min-w-0 items-center gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors',
                p.selectedNode?.id === n.id ? 'border-violet-500/70 bg-violet-600/10 text-white' : 'border-line bg-ink-925 text-slate-300 hover:border-line-strong')}>
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
              <span className="min-w-0 flex-1 truncate">{n.name}</span>
              <span className="shrink-0 font-mono text-[9px] text-slate-500">{n.physicsType} · {n.collisionShape}</span>
            </button>
          )) : <p className="text-[10px] leading-relaxed text-slate-500">Ningún objeto tiene físicas activas.</p>}
        </Section>

        <p className="px-1 text-[10px] leading-relaxed text-slate-500">
          Motor: <span className="font-mono text-slate-400">Rapier 3D</span> · paso fijo 1/60 s. Las poses se escriben en la escena al detener; «Restaurar» recupera las poses anteriores.
        </p>
      </div>
    </Panel>
  );
}
