import { useState } from 'react';
import {
  Atom, DiamondPlus, FlaskConical, Pause, Play, Repeat, SkipBack, Sparkles, Spline, Sun, Trash2, X,
} from 'lucide-react';
import type { ProjectDoc, SceneNode } from '../types';
import { TIMELINE_DURATION, trackForNode } from '../engine/animation';
import { ANIM_PRESETS, type AnimPresetId, type TestSceneId } from '../engine/presets';
import { Button, cx, IconButton, Panel, Section, Select, Slider } from './ui';

interface Props {
  doc: ProjectDoc;
  selectedNode: SceneNode | null;
  playhead: number;
  playing: boolean;
  loop: boolean;
  onLoop: (v: boolean) => void;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onSelectNode: (id: string) => void;
  onAddKeyframe: (nodeId: string) => void;
  onRemoveKeyframeAt: (nodeId: string, time: number) => void;
  onRemoveTrack: (nodeId: string) => void;
  onApplyPreset: (nodeId: string, preset: AnimPresetId, intensity: number, cycles: number) => void;
  onLoadTestScene: (id: TestSceneId) => void;
  onClose?: () => void;
}

export default function AnimationPanel(p: Props) {
  const [intensity, setIntensity] = useState(1);
  const [cycles, setCycles] = useState(2);

  const node = p.selectedNode;
  const track = node ? trackForNode(p.doc.keyframes, node.id) : [];

  return (
    <Panel
      title="Animación fácil"
      icon={<Spline size={14} />}
      className="flex-1"
      bodyClassName="flex flex-col"
      actions={p.onClose ? <IconButton title="Cerrar panel" aria-label="Cerrar panel de animación" onClick={p.onClose}><X size={14} /></IconButton> : undefined}
    >
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {/* Reproducción */}
        <div className="rounded-lg border border-line bg-ink-850/70 p-2.5">
          <div className="flex items-center gap-1.5">
            <IconButton title="Ir al inicio" aria-label="Ir al inicio" onClick={() => p.onSeek(0)}><SkipBack size={14} /></IconButton>
            <Button variant="primary" className="flex-1" disabled={!p.doc.keyframes.length} onClick={p.onTogglePlay}>
              {p.playing ? <Pause size={13} /> : <Play size={13} />}
              {p.playing ? 'Pausar' : 'Reproducir'}
            </Button>
            <IconButton active={p.loop} title={p.loop ? 'Bucle activado' : 'Bucle desactivado'} aria-label="Alternar bucle" onClick={() => p.onLoop(!p.loop)}>
              <Repeat size={13} />
            </IconButton>
          </div>
          <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
            <span>Tiempo: <span className="text-slate-100">{p.playhead.toFixed(2)} s</span> / {TIMELINE_DURATION} s</span>
            <span>{p.doc.keyframes.length} clave(s)</span>
          </div>
        </div>

        {/* Selector rápido de objeto */}
        <div className="rounded-lg border border-line bg-ink-850/70 p-2.5 space-y-2">
          <span className="block text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Objeto a animar</span>
          {p.doc.nodes.length ? (
            <Select
              value={node?.id ?? ''}
              ariaLabel="Objeto a animar"
              onChange={p.onSelectNode}
              options={[
                ...(node ? [] : [{ value: '', label: '— Selecciona un objeto —' }]),
                ...p.doc.nodes.map((n) => ({ value: n.id, label: n.name })),
              ]}
            />
          ) : (
            <p className="text-[10.5px] leading-relaxed text-slate-400">
              Tu escena está vacía. Carga una escena de prueba abajo para probar animaciones y renderizado al instante.
            </p>
          )}
          {node && (
            <div className="flex gap-1.5">
              <Button variant="subtle" size="sm" className="flex-1" onClick={() => p.onAddKeyframe(node.id)}>
                <DiamondPlus size={12} /> Clave en {p.playhead.toFixed(1)}s
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-red-300 hover:bg-red-500/10 hover:text-red-200"
                disabled={!track.length}
                title="Eliminar todos los keyframes de este objeto"
                onClick={() => p.onRemoveTrack(node.id)}
              >
                <Trash2 size={12} /> Limpiar
              </Button>
            </div>
          )}
        </div>

        {/* Presets de 1 clic */}
        <Section title="Presets en 1 clic" icon={<Sparkles size={13} />}>
          <Slider
            label="Intensidad"
            value={intensity}
            min={0.2}
            max={2.0}
            step={0.1}
            onChange={setIntensity}
            format={(n) => `${Math.round(n * 100)}%`}
          />
          <Slider
            label="Ciclos"
            value={cycles}
            min={1}
            max={6}
            step={1}
            onChange={setCycles}
            format={(n) => `${Math.round(n)}×`}
          />
          <div className="grid grid-cols-1 gap-1.5 pt-0.5">
            {ANIM_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={!node}
                onClick={() => node && p.onApplyPreset(node.id, preset.id, intensity, cycles)}
                className={cx(
                  'flex w-full items-center gap-2 rounded-lg border border-line bg-ink-925 px-2.5 py-2 text-left transition-colors',
                  node ? 'hover:border-violet-500/70 hover:bg-violet-600/12' : 'cursor-default opacity-45',
                )}
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-violet-600/15 text-violet-300">
                  <Play size={11} />
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[11px] font-semibold text-slate-100">{preset.label}</span>
                  <span className="mt-0.5 block truncate text-[9.5px] text-slate-500">{preset.desc}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="text-[10px] leading-relaxed text-slate-500">
            Al pulsar un preset se generan keyframes suaves alrededor de la pose actual y se inicia la reproducción. Puedes deshacer con <span className="font-mono text-slate-400">Ctrl+Z</span>.
          </p>
        </Section>

        {/* Keyframes del objeto */}
        {node && (
          <Section title={`Claves (${track.length})`} icon={<Spline size={13} />} defaultOpen={track.length > 0}>
            {track.length ? (
              <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto">
                {track.map((k) => (
                  <span key={k.id} className="inline-flex items-center gap-0.5 rounded-md border border-amber-400/30 bg-amber-400/10 pl-1.5 font-mono text-[10px] text-amber-200">
                    <button type="button" onClick={() => p.onSeek(Math.min(TIMELINE_DURATION, Math.max(0, k.time)))} className="py-0.5 hover:text-white" title="Ir a este tiempo">
                      {k.time.toFixed(2)}s
                    </button>
                    <button type="button" onClick={() => p.onRemoveKeyframeAt(node.id, k.time)} className="grid h-4 w-4 place-items-center rounded hover:bg-amber-400/20 hover:text-white" aria-label={`Eliminar clave en ${k.time.toFixed(2)}s`}>
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[10px] text-slate-500">Sin keyframes todavía en «{node.name}».</p>
            )}
          </Section>
        )}

        {/* Escenas de prueba */}
        <Section title="Escenas de prueba" icon={<FlaskConical size={13} />}>
          <p className="text-[10px] leading-relaxed text-slate-400">
            Carga objetos listos para comprobar el renderizador PBR, la animación y las físicas Rapier:
          </p>
          <div className="space-y-1.5">
            <Button variant="primary" size="sm" className="w-full justify-start" onClick={() => p.onLoadTestScene('animation')}>
              <Spline size={13} /> Muñeco animado + rebote
            </Button>
            <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => p.onLoadTestScene('render')}>
              <Sun size={13} /> Test de Render PBR (sombras/metales)
            </Button>
            <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => p.onLoadTestScene('physics')}>
              <Atom size={13} /> Test de Físicas Rapier (torre/rebotes)
            </Button>
          </div>
        </Section>
      </div>
    </Panel>
  );
}
