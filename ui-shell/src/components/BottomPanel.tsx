import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight, CircleX, Diamond, DiamondMinus, DiamondPlus, FileText, Film, Folder, FolderOpen, FolderTree,
  Info, Pause, Play, Repeat, Search, SkipBack, Spline, Terminal, Trash2, TriangleAlert, X, ZoomIn, ZoomOut, Box,
} from 'lucide-react';
import type { BottomTab, ConsoleEntry, ConsoleLevel, Keyframe, ProjectDoc, SceneNode } from '../types';
import {
  CHANNEL_DEFS, TIMELINE_DURATION, channelValue, findKeyframeAt, keyframeNodeIds, trackForNode, type ChannelKey,
} from '../engine/animation';
import { formatBytes, sanitizeFileName } from '../engine/assets';
import { PRIMITIVE_LABEL } from '../engine/geometry';
import { serializeProject } from '../engine/project';
import { KIND_META } from './Outliner';
import { cx, EmptyHint, IconButton, Select } from './ui';

const DURATION = TIMELINE_DURATION;
const LEVEL_META: Record<ConsoleLevel, { label: string; icon: typeof Info; tone: string }> = {
  info: { label: 'Info', icon: Info, tone: 'text-sky-300' },
  warn: { label: 'Advertencia', icon: TriangleAlert, tone: 'text-amber-300' },
  error: { label: 'Error', icon: CircleX, tone: 'text-red-300' },
};
const fmtTime = (s: number) => `00:${s.toFixed(1).padStart(4, '0')}`;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const q2 = (n: number) => Math.round(n * 100) / 100;
const q3 = (n: number) => Math.round(n * 1000) / 1000;

function nodeIcon(node: SceneNode | undefined) {
  if (!node) return { icon: Box, tone: 'text-slate-400' };
  if (node.kind === 'mesh') return { icon: Box, tone: 'text-violet-300' };
  return KIND_META[node.kind];
}

interface Props {
  tab: BottomTab; onTab: (t: BottomTab) => void;
  doc: ProjectDoc;
  selectedId: string; onSelect: (id: string) => void;
  playhead: number; onPlayhead: (t: number) => void;
  playing: boolean; onPlaying: (p: boolean) => void;
  loop: boolean; onLoop: (l: boolean) => void;
  logs: ConsoleEntry[]; onClearLogs: () => void;
  onAddKeyframe: (nodeId: string, time?: number) => void;
  onRemoveKeyframe: (nodeId: string, time: number) => void;
  onRemoveTrack: (nodeId: string) => void;
  onUpdateKeyframe: (kfId: string, patch: { time?: number; channel?: ChannelKey; value?: number }, record?: boolean) => void;
  onBeginEdit: () => void;
  onClose?: () => void;
}

export default function BottomPanel(p: Props) {
  const [levelFilter, setLevelFilter] = useState<ConsoleLevel | 'all'>('all');
  const [logQuery, setLogQuery] = useState('');
  const [timelineZoom, setTimelineZoom] = useState(1);
  const logBoxRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => ({
    all: p.logs.length,
    info: p.logs.filter((l) => l.level === 'info').length,
    warn: p.logs.filter((l) => l.level === 'warn').length,
    error: p.logs.filter((l) => l.level === 'error').length,
  }), [p.logs]);

  const filteredLogs = useMemo(() => p.logs.filter((l) =>
    (levelFilter === 'all' || l.level === levelFilter) && l.text.toLowerCase().includes(logQuery.trim().toLowerCase())), [p.logs, levelFilter, logQuery]);

  useEffect(() => {
    if (p.tab === 'console' && logBoxRef.current) logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
  }, [filteredLogs.length, p.tab]);

  const trackCount = keyframeNodeIds(p.doc.keyframes).length;
  const nearSelected = p.selectedId ? findKeyframeAt(p.doc.keyframes, p.selectedId, p.playhead, 0.05) : null;

  const tabs: { id: BottomTab; label: string; icon: typeof Film }[] = [
    { id: 'timeline', label: 'Línea de Tiempo', icon: Film },
    { id: 'console', label: 'Consola', icon: Terminal },
    { id: 'curves', label: 'Editor de Curvas', icon: Spline },
    { id: 'files', label: 'Navegador de Archivos', icon: FolderTree },
  ];

  return (
    <section data-tour="bottom-panel" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-ink-875">
      {/* Cabecera */}
      <header className="flex h-10 shrink-0 items-center gap-1 border-b border-line bg-ink-850 px-2">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => p.onTab(id)}
              className={cx('inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold transition-colors',
                p.tab === id ? 'bg-violet-600/15 text-violet-200 ring-1 ring-inset ring-violet-500/40' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100')}>
              <Icon size={13} className={p.tab === id ? 'text-violet-300' : 'text-slate-500'} /> {label}
              {id === 'console' && counts.error > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-red-500/20 px-1 font-mono text-[9px] text-red-300">{counts.error}</span>}
            </button>
          ))}
        </div>

        {p.tab === 'timeline' && (
          <div className="flex shrink-0 items-center gap-1 pl-2">
            <IconButton title="Ir al inicio" aria-label="Ir al inicio" onClick={() => { p.onPlaying(false); p.onPlayhead(0); }}><SkipBack size={14} /></IconButton>
            <button type="button" onClick={() => p.onPlaying(!p.playing)} disabled={!p.doc.keyframes.length}
              title={!p.doc.keyframes.length ? 'Crea al menos un keyframe para reproducir' : p.playing ? 'Pausar' : 'Reproducir'}
              aria-label={p.playing ? 'Pausar' : 'Reproducir'}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-violet-600 text-white shadow-glow transition-colors hover:bg-violet-500 disabled:cursor-default disabled:opacity-35">
              {p.playing ? <Pause size={13} /> : <Play size={13} className="translate-x-[1px]" />}
            </button>
            <IconButton title={p.loop ? 'Bucle activado' : 'Bucle desactivado'} aria-label="Bucle" active={p.loop} onClick={() => p.onLoop(!p.loop)}><Repeat size={13} /></IconButton>
            <span className="mx-1 hidden font-mono text-[10px] text-slate-400 sm:inline">{fmtTime(p.playhead)} <span className="text-slate-600">/</span> {fmtTime(DURATION)}</span>
            <span className="mx-1 hidden h-4 w-px bg-line sm:block" />
            <IconButton title="Insertar keyframe del objeto seleccionado en el cabezal" aria-label="Insertar keyframe en el cabezal"
              disabled={!p.selectedId} onClick={() => p.onAddKeyframe(p.selectedId, p.playhead)}><DiamondPlus size={14} /></IconButton>
            <IconButton title="Eliminar el keyframe del objeto seleccionado más cercano al cabezal" aria-label="Eliminar keyframe cercano"
              disabled={!nearSelected} onClick={() => nearSelected && p.onRemoveKeyframe(p.selectedId, nearSelected.time)}><DiamondMinus size={14} /></IconButton>
            <span className="mx-1 hidden h-4 w-px bg-line sm:block" />
            <IconButton title="Alejar línea de tiempo" aria-label="Alejar línea de tiempo"
              disabled={timelineZoom <= 1} onClick={() => setTimelineZoom((z) => Math.max(1, Math.round((z - 0.5) * 10) / 10))}><ZoomOut size={13} /></IconButton>
            <button type="button" onClick={() => setTimelineZoom(1)} title="Restablecer zoom (1×)"
              className="hidden h-6 min-w-[34px] rounded px-1 font-mono text-[10px] text-slate-400 hover:bg-white/[0.06] hover:text-slate-100 sm:inline-block">{timelineZoom.toFixed(1)}×</button>
            <IconButton title="Acercar línea de tiempo" aria-label="Acercar línea de tiempo"
              disabled={timelineZoom >= 4} onClick={() => setTimelineZoom((z) => Math.min(4, Math.round((z + 0.5) * 10) / 10))}><ZoomIn size={13} /></IconButton>
          </div>
        )}

        {p.tab === 'console' && (
          <div className="flex shrink-0 items-center gap-1 pl-2">
            <div className="hidden items-center gap-0.5 rounded-md border border-line bg-ink-925 p-0.5 lg:flex">
              {(['all', 'info', 'warn', 'error'] as const).map((f) => (
                <button key={f} type="button" onClick={() => setLevelFilter(f)}
                  className={cx('h-6 rounded px-1.5 text-[10px] font-semibold transition-colors',
                    levelFilter === f ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white')}>
                  {f === 'all' ? 'Todo' : LEVEL_META[f].label}<span className="ml-1 font-mono opacity-70">{counts[f]}</span>
                </button>
              ))}
            </div>
            <label className="hidden h-7 w-36 items-center gap-1.5 rounded-md border border-line bg-ink-925 px-2 focus-within:border-violet-500/70 md:flex">
              <Search size={12} className="shrink-0 text-slate-500" />
              <input value={logQuery} onChange={(e) => setLogQuery(e.target.value)} placeholder="Filtrar consola…" aria-label="Filtrar consola" className="w-full bg-transparent text-[11px] text-slate-100 outline-none placeholder:text-slate-500" />
              {logQuery && <button type="button" onClick={() => setLogQuery('')} aria-label="Limpiar filtro" className="text-slate-500 hover:text-white"><X size={11} /></button>}
            </label>
            <IconButton title="Limpiar consola" aria-label="Limpiar consola" onClick={p.onClearLogs}><Trash2 size={14} /></IconButton>
          </div>
        )}

        {p.tab === 'curves' && <span className="hidden shrink-0 rounded-md border border-line bg-ink-925 px-2 py-1 font-mono text-[10px] text-slate-400 sm:block">{p.doc.keyframes.length} claves · {trackCount} pistas</span>}
        {p.tab === 'files' && <span className="hidden shrink-0 rounded-md border border-line bg-ink-925 px-2 py-1 font-mono text-[10px] text-slate-400 sm:block">{sanitizeFileName(p.doc.projectName)}.tromar</span>}
        {p.onClose && (
          <IconButton title="Cerrar panel inferior" aria-label="Cerrar panel inferior" className="ml-1" onClick={p.onClose}><X size={14} /></IconButton>
        )}
      </header>

      {p.tab === 'timeline' && <TimelineTab {...p} zoom={timelineZoom} />}
      {p.tab === 'console' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex gap-1 border-b border-line/60 px-2.5 py-1.5 lg:hidden">
            {(['all', 'info', 'warn', 'error'] as const).map((f) => (
              <button key={f} type="button" onClick={() => setLevelFilter(f)}
                className={cx('rounded-full px-2 py-0.5 text-[10px] font-semibold', levelFilter === f ? 'bg-violet-600 text-white' : 'bg-white/[0.05] text-slate-400')}>
                {f === 'all' ? 'Todo' : LEVEL_META[f].label} {counts[f]}
              </button>
            ))}
          </div>
          <div ref={logBoxRef} className="min-h-0 flex-1 space-y-px overflow-y-auto px-2 py-1.5 font-mono text-[11px] leading-relaxed">
            {filteredLogs.map((l) => {
              const m = LEVEL_META[l.level];
              const Icon = m.icon;
              return (
                <div key={l.id} className="flex items-start gap-2 rounded px-1.5 py-0.5 hover:bg-white/[0.03]">
                  <span className="w-[54px] shrink-0 pt-px text-[10px] text-slate-600">{l.time}</span>
                  <Icon size={13} className={cx('mt-[3px] shrink-0', m.tone)} />
                  <span className={cx('min-w-0 flex-1 break-words', l.level === 'error' ? 'text-red-200/90' : l.level === 'warn' ? 'text-amber-100/80' : 'text-slate-300')}>{l.text}</span>
                </div>
              );
            })}
            {!filteredLogs.length && (
              <EmptyHint>{p.logs.length ? 'Sin registros para este filtro.' : 'Sin registros todavía. La consola mostrará aquí la actividad del editor.'}</EmptyHint>
            )}
          </div>
        </div>
      )}
      {p.tab === 'curves' && <CurvesTab {...p} />}
      {p.tab === 'files' && <FilesTab doc={p.doc} selectedId={p.selectedId} onSelect={p.onSelect} />}
    </section>
  );
}

/* ================= Línea de tiempo real ================= */
function TimelineTab(p: Props & { zoom: number }) {
  const { zoom } = p;
  const laneRef = useRef<HTMLDivElement>(null);

  const trackIds = useMemo(() => {
    const ids = keyframeNodeIds(p.doc.keyframes);
    if (p.selectedId && p.doc.nodes.some((n) => n.id === p.selectedId) && !ids.includes(p.selectedId)) ids.push(p.selectedId);
    return ids;
  }, [p.doc.keyframes, p.doc.nodes, p.selectedId]);

  const startScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    p.onPlaying(false);
    const rect = e.currentTarget.getBoundingClientRect();
    const apply = (clientX: number) => {
      const t = clamp(((clientX - rect.left) / rect.width) * DURATION, 0, DURATION);
      p.onPlayhead(q2(t));
    };
    apply(e.clientX);
    const move = (ev: PointerEvent) => apply(ev.clientX);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="flex min-h-0 flex-1">
      {/* Columna de pistas */}
      <div className="flex w-[164px] shrink-0 flex-col border-r border-line bg-ink-875">
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-line bg-ink-900/60 px-3">
          <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Pistas</span>
          <span className="font-mono text-[9px] text-slate-500">{p.doc.keyframes.length} claves</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {trackIds.map((id) => {
            const node = p.doc.nodes.find((n) => n.id === id);
            const keys = trackForNode(p.doc.keyframes, id);
            const { icon: Icon, tone } = nodeIcon(node);
            const selected = p.selectedId === id;
            return (
              <div key={id} className={cx('group flex h-8 items-center gap-1 border-b border-line/60 pl-2 pr-1 text-[11px] transition-colors',
                selected ? 'bg-violet-600/12' : 'hover:bg-white/[0.03]')}>
              <button type="button" title="Insertar keyframe en el cabezal" aria-label={`Insertar keyframe de ${node?.name ?? 'objeto'} en el cabezal`}
                onClick={() => p.onAddKeyframe(id, p.playhead)}
                className="grid h-5 w-5 shrink-0 place-items-center rounded text-amber-300/80 hover:bg-amber-400/15 hover:text-amber-200">
                <DiamondPlus size={12} />
              </button>
              <button type="button" onClick={() => p.onSelect(id)} title={node?.name ?? id}
                className={cx('flex min-w-0 flex-1 items-center gap-1.5 text-left', selected ? 'text-violet-100' : 'text-slate-300 hover:text-white')}>
                <Icon size={12} className={cx('shrink-0', tone)} />
                <span className="truncate">{node?.name ?? 'Objeto'}</span>
              </button>
              {keys.length > 0 ? (
                <button type="button" title={`Eliminar pista de ${node?.name ?? 'objeto'} (${keys.length} claves)`} aria-label={`Eliminar pista de ${node?.name ?? 'objeto'}`}
                  onClick={() => p.onRemoveTrack(id)}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded text-slate-600 opacity-0 transition-opacity hover:bg-red-500/15 hover:text-red-300 group-hover:opacity-100">
                  <X size={11} />
                </button>
              ) : <span className="w-5 shrink-0" />}
              </div>
            );
          })}
          {!trackIds.length && <p className="px-3 py-3 text-[10px] leading-relaxed text-slate-500">Selecciona un objeto para ver su pista.</p>}
        </div>
      </div>

      {/* Zona de tiempo */}
      <div className="relative min-w-0 flex-1 overflow-auto">
        <div className="flex h-full min-h-full flex-col" style={{ width: `${zoom * 100}%`, minWidth: '100%' }}>
          {/* Regla */}
          <div ref={laneRef} onPointerDown={startScrub} className="relative h-7 shrink-0 cursor-ew-resize select-none border-b border-line bg-ink-900/60">
            {Array.from({ length: Math.round(DURATION * 2) + 1 }, (_, i) => i * 0.5).map((s) => {
              const major = Math.abs(s - Math.round(s)) < 1e-6;
              return (
                <div key={s} className="absolute top-0 h-full" style={{ left: `${(s / DURATION) * 100}%` }}>
                  <span className={cx('block w-px bg-line-strong', major ? 'h-2' : 'h-1')} />
                  {major && <span className={cx('absolute top-1.5 font-mono text-[9px] text-slate-500', s === 0 ? 'left-1' : s === DURATION ? '-translate-x-full pr-1' : 'left-1')}>{s}s</span>}
                </div>
              );
            })}
          </div>

          {/* Pistas */}
          <div className="relative min-h-0 flex-1">
            {trackIds.map((id) => {
              const keys = trackForNode(p.doc.keyframes, id);
              const selected = p.selectedId === id;
              return (
                <div key={id} onPointerDown={startScrub}
                  className={cx('relative h-8 cursor-ew-resize border-b border-line/60', selected && 'bg-violet-500/[0.05]')}>
                  {Array.from({ length: 10 }, (_, i) => (
                    <span key={i} className="pointer-events-none absolute top-0 h-full w-px bg-white/[0.03]" style={{ left: `${((i + 1) / 10) * 100}%` }} />
                  ))}
                  {!keys.length && (
                    <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-[10px] italic text-slate-600">Sin keyframes · pulsa ◆ para crear el primero en {p.playhead.toFixed(2)} s</span>
                  )}
                  {keys.map((k) => (
                    <button key={k.id} type="button" title={`Keyframe ${k.time.toFixed(2)} s · clic para ir · doble clic para eliminar`}
                      aria-label={`Keyframe de ${p.doc.nodes.find((n) => n.id === id)?.name ?? 'objeto'} en ${k.time.toFixed(2)} s`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); p.onSelect(id); p.onPlaying(false); p.onPlayhead(k.time); }}
                      onDoubleClick={(e) => { e.stopPropagation(); p.onRemoveKeyframe(id, k.time); }}
                      className={cx('absolute top-1/2 z-10 grid h-4 w-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[3px] transition-transform hover:scale-125',
                        Math.abs(k.time - p.playhead) < 0.03 ? 'bg-amber-200 shadow-[0_0_0_2px_rgba(251,191,36,0.35)]' : 'bg-amber-400 hover:bg-amber-300')}
                      style={{ left: `${(k.time / DURATION) * 100}%` }}>
                      <Diamond size={7} className="text-amber-950" fill="currentColor" />
                    </button>
                  ))}
                </div>
              );
            })}
            {!trackIds.length && (
              <div className="grid h-20 place-items-center px-4">
                <EmptyHint>Sin pistas todavía. Añade un keyframe desde el Inspector, la barra de Animación o la pestaña Curvas para animar tu primer objeto.</EmptyHint>
              </div>
            )}
            {/* Cabezal */}
            <div className="pointer-events-none absolute -top-7 bottom-0 z-20 w-px bg-violet-300" style={{ left: `${(p.playhead / DURATION) * 100}%` }}>
              <span className="absolute -left-[5px] top-0 h-2.5 w-2.5 rounded-[2px] bg-violet-300 shadow-glow" />
              <span className="absolute left-1.5 top-0.5 rounded bg-violet-600 px-1 font-mono text-[9px] leading-4 text-white shadow">{p.playhead.toFixed(2)}s</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================= Editor de curvas real ================= */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)));
    ro.observe(el);
    setWidth(Math.floor(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const CH_PAD_L = 40, CH_PAD_R = 14, CH_PAD_T = 12, CH_PAD_B = 22, CH_H = 168;
const CH_PLOT_H = CH_H - CH_PAD_T - CH_PAD_B;

function CurvesTab(p: Props) {
  const trackNodes = useMemo(() => keyframeNodeIds(p.doc.keyframes)
    .map((id) => p.doc.nodes.find((n) => n.id === id))
    .filter((n): n is SceneNode => !!n), [p.doc.keyframes, p.doc.nodes]);

  const [curveNodeId, setCurveNodeId] = useState<string>('');
  const [visible, setVisible] = useState<Set<ChannelKey>>(new Set(['px', 'py', 'pz']));
  const [activeCh, setActiveCh] = useState<ChannelKey>('px');
  const [dragRange, setDragRange] = useState<[number, number] | null>(null);
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (p.selectedId && trackNodes.some((n) => n.id === p.selectedId)) setCurveNodeId(p.selectedId);
    else if (!trackNodes.some((n) => n.id === curveNodeId)) setCurveNodeId(trackNodes[0]?.id ?? '');
  }, [p.selectedId, trackNodes, curveNodeId]);

  const node = trackNodes.find((n) => n.id === curveNodeId) ?? null;
  const keys = useMemo(() => (node ? trackForNode(p.doc.keyframes, node.id) : []), [p.doc.keyframes, node]);

  const range = useMemo<[number, number]>(() => {
    if (dragRange) return dragRange;
    const vals: number[] = [];
    for (const k of keys) for (const ch of visible) vals.push(channelValue(k.transform, ch));
    if (!vals.length) return [0, 1];
    let min = Math.min(...vals), max = Math.max(...vals);
    if (max - min < 1e-6) { min -= 1; max += 1; }
    const pad = (max - min) * 0.12;
    return [min - pad, max + pad];
  }, [keys, visible, dragRange]);

  if (!trackNodes.length) {
    return (
      <div className="grid min-h-0 flex-1 place-items-center p-4">
        <EmptyHint>Sin curvas todavía. Crea keyframes en la línea de tiempo para editar aquí la interpolación de posición, rotación y escala.</EmptyHint>
      </div>
    );
  }

  const w = Math.max(320, width || 640);
  const plotW = Math.max(10, w - CH_PAD_L - CH_PAD_R);
  const [minV, maxV] = range;
  const xOf = (t: number) => CH_PAD_L + (t / DURATION) * plotW;
  const yOf = (v: number) => CH_PAD_T + (1 - (v - minV) / (maxV - minV || 1)) * CH_PLOT_H;
  const valueOfY = (y: number) => minV + (1 - (y - CH_PAD_T) / CH_PLOT_H) * (maxV - minV);
  const timeOfX = (x: number) => ((x - CH_PAD_L) / plotW) * DURATION;

  const toggleChannel = (ch: ChannelKey) => {
    setVisible((s) => {
      const n = new Set(s);
      if (n.has(ch)) { if (n.size > 1) n.delete(ch); } else n.add(ch);
      return n;
    });
    setActiveCh(ch);
  };

  const startDrag = (e: React.PointerEvent, kf: Keyframe, ch: ChannelKey) => {
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    p.onBeginEdit();
    setActiveCh(ch);
    setDragRange(range);
    const rect = svg.getBoundingClientRect();
    const scaleX = w / rect.width, scaleY = CH_H / rect.height;
    const move = (ev: PointerEvent) => {
      const px = (ev.clientX - rect.left) * scaleX;
      const py = (ev.clientY - rect.top) * scaleY;
      const t = clamp(q2(timeOfX(px)), 0, DURATION);
      const v = q3(clamp(valueOfY(py), minV, maxV));
      p.onUpdateKeyframe(kf.id, { time: t, channel: ch, value: v }, false);
    };
    const up = () => {
      setDragRange(null);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const visDefs = CHANNEL_DEFS.filter((c) => visible.has(c.key));
  const activeDef = CHANNEL_DEFS.find((c) => c.key === activeCh) ?? CHANNEL_DEFS[0];
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2.5">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Select value={curveNodeId} onChange={setCurveNodeId} ariaLabel="Objeto de las curvas" className="w-44"
          options={trackNodes.map((n) => ({ value: n.id, label: n.name }))} />
        <div className="flex flex-wrap items-center gap-1">
          {CHANNEL_DEFS.map((c) => {
            const on = visible.has(c.key);
            return (
              <button key={c.key} type="button" onClick={() => toggleChannel(c.key)} aria-pressed={on} title={`${c.label} · clic para mostrar/ocultar`}
                className={cx('inline-flex h-5 items-center gap-1 rounded px-1.5 text-[9.5px] font-semibold transition-colors',
                  on ? 'bg-white/[0.08] text-slate-100' : 'bg-white/[0.02] text-slate-600 hover:text-slate-400')}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? c.color : '#475569' }} /> {c.label}
              </button>
            );
          })}
        </div>
        <label className="ml-auto flex shrink-0 items-center gap-1.5 text-[10px] text-slate-500">
          Editar
          <Select value={activeCh} onChange={(v) => { setActiveCh(v as ChannelKey); setVisible((s) => new Set(s).add(v as ChannelKey)); }}
            ariaLabel="Canal de edición" className="w-32" options={CHANNEL_DEFS.map((c) => ({ value: c.key, label: c.label }))} />
        </label>
      </div>

      {/* Gráfica */}
      <div ref={wrapRef} className="relative mt-2 shrink-0 overflow-hidden rounded-lg border border-line bg-ink-925">
        {node && (
          <svg ref={svgRef} width={w} height={CH_H} role="img" aria-label="Curvas de animación" className="block select-none"
            onPointerDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const t = clamp(q2(timeOfX((e.clientX - rect.left) * (w / rect.width))), 0, DURATION);
              p.onPlaying(false); p.onPlayhead(t);
            }}>
            {/* Rejilla vertical (tiempo) */}
            {ticks.map((f) => (
              <g key={f}>
                <line x1={xOf(f * DURATION)} y1={CH_PAD_T} x2={xOf(f * DURATION)} y2={CH_H - CH_PAD_B} stroke="#1E2638" strokeWidth="1" />
                <text x={xOf(f * DURATION)} y={CH_H - 7} fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace"
                  textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}>{(f * DURATION).toFixed(0)}s</text>
              </g>
            ))}
            {/* Rejilla horizontal (valor) */}
            {[0, 0.5, 1].map((f) => {
              const v = minV + (maxV - minV) * (1 - f);
              return (
                <g key={f}>
                  <line x1={CH_PAD_L} y1={yOf(v)} x2={w - CH_PAD_R} y2={yOf(v)} stroke="#1E2638" strokeWidth="1" strokeDasharray={f === 0.5 ? '3 3' : undefined} />
                  <text x={CH_PAD_L - 5} y={yOf(v) + 3} fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace" textAnchor="end">{q2(v)}</text>
                </g>
              );
            })}
            <line x1={CH_PAD_L} y1={CH_PAD_T} x2={CH_PAD_L} y2={CH_H - CH_PAD_B} stroke="#2A3246" strokeWidth="1" />
            {/* Curvas por canal */}
            {visDefs.map((c) => {
              const pts = keys.map((k) => `${xOf(k.time).toFixed(1)},${yOf(channelValue(k.transform, c.key)).toFixed(1)}`).join(' ');
              return (
                <g key={c.key}>
                  {keys.length > 1 && <polyline points={pts} fill="none" stroke={c.color} strokeWidth={c.key === activeCh ? 2 : 1.4} opacity={c.key === activeCh ? 0.95 : 0.65} strokeLinejoin="round" strokeLinecap="round" />}
                  {keys.map((k) => (
                    <circle key={k.id} cx={xOf(k.time)} cy={yOf(channelValue(k.transform, c.key))} r={c.key === activeCh ? 4.5 : 3.2}
                      fill={c.color} stroke="#0B0E15" strokeWidth="1.5"
                      style={{ cursor: 'grab' }} onPointerDown={(e) => startDrag(e, k, c.key)}>
                      <title>{`${c.label} · ${k.time.toFixed(2)} s → ${channelValue(k.transform, c.key)}`}</title>
                    </circle>
                  ))}
                </g>
              );
            })}
            {/* Cabezal */}
            <line x1={xOf(p.playhead)} y1={CH_PAD_T} x2={xOf(p.playhead)} y2={CH_H - CH_PAD_B} stroke="#A78BFA" strokeWidth="1" strokeDasharray="2 2" pointerEvents="none" />
            <rect x={xOf(p.playhead) - 3} y={2} width="6" height="6" rx="1" fill="#A78BFA" pointerEvents="none" />
            {!keys.length && <text x={w / 2} y={CH_H / 2} fill="#64748B" fontSize="11" textAnchor="middle">Sin claves para este objeto</text>}
          </svg>
        )}
      </div>

      {/* Tabla de claves del objeto */}
      {node && keys.length > 0 && (
        <div className="mt-2 shrink-0 rounded-lg border border-line bg-ink-925/60">
          <div className="grid grid-cols-[64px_1fr_1fr_28px] items-center gap-1.5 border-b border-line px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-500">
            <span>Clave</span><span>Tiempo (s)</span><span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: activeDef.color }} /> {activeDef.label}</span><span />
          </div>
          <div className="max-h-28 overflow-y-auto">
            {keys.map((k, i) => (
              <div key={k.id} className="grid grid-cols-[64px_1fr_1fr_28px] items-center gap-1.5 border-b border-line/50 px-2 py-1 last:border-b-0">
                <span className="font-mono text-[10px] text-slate-500">#{i + 1}</span>
                <KeyNumberField value={k.time} ariaLabel={`Tiempo de la clave ${i + 1}`} step={0.01}
                  onCommit={(t) => p.onUpdateKeyframe(k.id, { time: clamp(q2(t), 0, DURATION) })} />
                <KeyNumberField value={q3(channelValue(k.transform, activeCh))} ariaLabel={`${activeDef.label} de la clave ${i + 1}`} step={0.1}
                  onCommit={(v) => p.onUpdateKeyframe(k.id, { channel: activeCh, value: v })} />
                <IconButton size="xs" tone="danger" title="Eliminar clave" aria-label={`Eliminar clave ${i + 1}`} onClick={() => p.onRemoveKeyframe(k.nodeId, k.time)}>
                  <Trash2 size={12} />
                </IconButton>
              </div>
            ))}
          </div>
        </div>
      )}
      {node && !keys.length && (
        <p className="mt-2 text-[10px] text-slate-500">«{node.name}» no tiene claves. Añade una desde la línea de tiempo o el Inspector.</p>
      )}
      <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Arrastra los puntos en la gráfica para cambiar tiempo y valor, o edita la tabla. La interpolación aplicada es lineal entre claves consecutivas.</p>
    </div>
  );
}

function KeyNumberField({ value, onCommit, ariaLabel, step }: { value: number; onCommit: (n: number) => void; ariaLabel: string; step: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input aria-label={ariaLabel} type="number" step={step} value={draft ?? String(Number(value.toFixed(3)))}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const n = parseFloat(raw);
        if (Number.isFinite(n)) onCommit(n);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); } }}
      className="h-6 w-full min-w-0 rounded-md border border-line bg-ink-925 px-1.5 font-mono text-[10.5px] text-slate-100 outline-none focus:border-violet-500" />
  );
}

/* ================= Navegador de archivos real del proyecto ================= */
interface TreeEntry {
  id: string; name: string; kind: 'folder' | 'file';
  meta?: string; details?: [string, string][]; children?: TreeEntry[]; nodeId?: string;
}

function fmtVec(v: { x: number; y: number; z: number }) {
  return `(${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`;
}

function buildProjectTree(doc: ProjectDoc): TreeEntry {
  const rootName = `${sanitizeFileName(doc.projectName)}.tromar`;
  const sceneChildren: TreeEntry[] = doc.nodes.map((n) => {
    const details: [string, string][] = [
      ['Tipo', n.kind === 'mesh' ? `Malla (${n.primitive === 'model' ? 'modelo importado' : PRIMITIVE_LABEL[n.primitive ?? 'box']})` : n.kind === 'group' ? 'Grupo' : n.kind === 'camera' ? 'Cámara' : 'Luz'],
      ['Padre', n.parentId ? (doc.nodes.find((x) => x.id === n.parentId)?.name ?? '—') : 'Escena principal'],
      ['Posición', fmtVec(n.position)], ['Rotación', fmtVec(n.rotation)], ['Escala', fmtVec(n.scale)],
      ['Visible', n.visible ? 'Sí' : 'No'], ['Etiqueta', n.tag], ['Capa', n.layer],
    ];
    if (n.kind === 'mesh') {
      details.push(['Vértices', (n.vertices ?? 0).toLocaleString('es')], ['Triángulos', (n.polygons ?? 0).toLocaleString('es')], ['UVs', (n.uvs ?? 0).toLocaleString('es')]);
      if (n.primitive === 'model') details.push(['Recurso', doc.resources.find((r) => r.id === n.modelResourceId)?.name ?? '—']);
      else details.push(['Material', doc.materials.find((m) => m.id === n.materialId)?.name ?? '—']);
    }
    if (n.kind === 'light') details.push(['Luz', `${n.lightType ?? 'directional'} · intensidad ${n.intensity ?? 0}`]);
    if (n.kind === 'camera') details.push(['FOV', `${n.fov ?? 45}° · near ${n.near ?? 0.1} · far ${n.far ?? 500}`]);
    return { id: `n:${n.id}`, name: n.name, kind: 'file', meta: n.kind, details, nodeId: n.id };
  });

  const matChildren: TreeEntry[] = doc.materials.map((m) => ({
    id: `m:${m.id}`, name: m.name, kind: 'file', meta: 'PBR',
    details: [
      ['Color base', m.color], ['Metálico', m.metalness.toFixed(2)], ['Rugosidad', m.roughness.toFixed(2)],
      ['Opacidad', m.opacity.toFixed(2)], ['Emisivo', `${m.emissive} × ${m.emissiveIntensity}`],
      ['Mapa base', doc.resources.find((r) => r.id === m.mapResourceId)?.name ?? 'Ninguno'],
      ['Mapa normal', doc.resources.find((r) => r.id === m.normalMapResourceId)?.name ?? 'Ninguno'],
      ['Nodos que lo usan', String(doc.nodes.filter((n) => n.materialId === m.id).length)],
    ],
  }));

  const resEntry = (category: 'Modelos' | 'Texturas'): TreeEntry => {
    const items = doc.resources.filter((r) => r.category === category);
    return {
      id: `res:${category}`, name: category, kind: 'folder', meta: String(items.length),
      children: items.map((r) => ({
        id: `r:${r.id}`, name: r.name, kind: 'file', meta: formatBytes(r.bytes),
        details: [
          ['Categoría', r.category], ['Extensión', r.ext], ['Tamaño', formatBytes(r.bytes)], ['MIME', r.mime],
          ...(r.meta ? Object.entries(r.meta).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)] as [string, string]) : []),
        ],
      })),
    };
  };

  const trackIds = keyframeNodeIds(doc.keyframes);
  const animChildren: TreeEntry[] = trackIds.map((id) => {
    const node = doc.nodes.find((n) => n.id === id);
    const ks = trackForNode(doc.keyframes, id);
    return {
      id: `k:${id}`, name: node?.name ?? id, kind: 'file', meta: `${ks.length} claves`, nodeId: id,
      details: [['Pista de', node?.name ?? id], ['Claves', String(ks.length)], ['Tiempos', ks.map((k) => `${k.time.toFixed(2)}s`).join(', ')]],
    };
  });

  return {
    id: 'root', name: rootName, kind: 'folder', meta: 'Proyecto TROMAR v1',
    children: [
      { id: 'f:scene', name: 'Escena', kind: 'folder', meta: String(sceneChildren.length), children: sceneChildren },
      { id: 'f:mats', name: 'Materiales', kind: 'folder', meta: String(matChildren.length), children: matChildren },
      {
        id: 'f:res', name: 'Recursos', kind: 'folder', meta: String(doc.resources.length),
        children: [resEntry('Modelos'), resEntry('Texturas')],
      },
      { id: 'f:anim', name: 'Animación', kind: 'folder', meta: `${trackIds.length} pista(s)`, children: animChildren },
    ],
  };
}

function FilesTab({ doc, onSelect }: { doc: ProjectDoc; selectedId: string; onSelect: (id: string) => void }) {
  const tree = useMemo(() => buildProjectTree(doc), [doc]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['root', 'f:scene', 'f:mats', 'f:res', 'f:anim']));
  const [selected, setSelected] = useState<TreeEntry | null>(null);
  const projectBytes = useMemo(() => new TextEncoder().encode(serializeProject(doc)).byteLength, [doc]);
  const resourceBytes = doc.resources.reduce((s, r) => s + r.bytes, 0);

  useEffect(() => {
    if (selected && !findEntry(tree, selected.id)) setSelected(null);
  }, [tree, selected]);

  const counts = useMemo(() => {
    let files = 0, folders = 0;
    const walk = (e: TreeEntry) => {
      if (e.kind === 'folder') folders += 1; else files += 1;
      e.children?.forEach(walk);
    };
    walk(tree);
    return { files, folders: folders - 1 };
  }, [tree]);

  const toggle = (id: string) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const renderTree = (entry: TreeEntry, depth: number) => {
    const isFolder = entry.kind === 'folder';
    const open = expanded.has(entry.id);
    const isSel = selected?.id === entry.id;
    return (
      <div key={entry.id}>
        <div onClick={() => { setSelected(entry); if (isFolder) toggle(entry.id); }}
          className={cx('flex h-6 cursor-pointer items-center gap-1.5 rounded-md pr-2 text-[11px]', isSel ? 'bg-violet-600/20 text-white ring-1 ring-inset ring-violet-500/40' : 'text-slate-300 hover:bg-white/[0.04]')}
          style={{ paddingLeft: 6 + depth * 14 }}>
          {isFolder ? (
            <>
              <ChevronRight size={11} className={cx('shrink-0 text-slate-500 transition-transform', open && 'rotate-90')} />
              {open ? <FolderOpen size={13} className="shrink-0 text-violet-300" /> : <Folder size={13} className="shrink-0 text-violet-300/80" />}
            </>
          ) : (
            <><span className="w-[11px] shrink-0" /><FileText size={12} className="shrink-0 text-slate-500" /></>
          )}
          <span className="truncate">{entry.name}</span>
          {entry.meta && <span className="ml-auto shrink-0 font-mono text-[9px] text-slate-600">{entry.meta}</span>}
        </div>
        {isFolder && open && entry.children?.map((c) => renderTree(c, depth + 1))}
        {isFolder && open && !entry.children?.length && <div className="py-1 pl-9 text-[10px] italic text-slate-600">Carpeta vacía</div>}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1">
      <div className="w-64 shrink-0 overflow-y-auto border-r border-line p-1.5">{renderTree(tree, 0)}</div>
      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            ['Objetos', String(doc.nodes.length)], ['Materiales', String(doc.materials.length)],
            ['Recursos', `${doc.resources.length} · ${formatBytes(resourceBytes)}`], ['Claves', String(doc.keyframes.length)],
            ['Tamaño .tromar', formatBytes(projectBytes)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-line bg-ink-925 px-3 py-2">
              <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">{label}</div>
              <div className="mt-0.5 font-mono text-xs text-slate-100">{value}</div>
            </div>
          ))}
        </div>

        {selected ? (
          <div className="mt-3 rounded-lg border border-line bg-ink-925/70 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              {selected.kind === 'folder' ? <Folder size={14} className="text-violet-300" /> : <FileText size={14} className="text-violet-300" />} {selected.name}
            </div>
            {selected.details?.length ? (
              <div className="mt-2 grid grid-cols-[130px_1fr] gap-x-3 gap-y-1 text-[11px]">
                {selected.details.map(([k, v]) => (
                  <div key={k} className="contents">
                    <span className="truncate text-slate-500">{k}</span><span className="break-words font-mono text-[10.5px] text-slate-200">{v}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                {selected.children?.length ? `Carpeta con ${selected.children.length} elemento(s).` : 'Carpeta vacía.'}
              </p>
            )}
            {selected.nodeId && (
              <button type="button" onClick={() => onSelect(selected.nodeId!)}
                className="mt-2.5 inline-flex h-7 items-center gap-1.5 rounded-md bg-violet-600 px-2.5 text-[11px] font-semibold text-white hover:bg-violet-500">
                Seleccionar en la escena
              </button>
            )}
          </div>
        ) : (
          <p className="mt-3 rounded-lg border border-line bg-ink-925/70 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
            Contenido real del documento abierto: {counts.folders} carpeta(s) y {counts.files} archivo(s) lógicos. Selecciona un elemento del árbol para ver sus detalles.
          </p>
        )}
        <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
          El tamaño «.tromar» es la serialización real del proyecto (incluye recursos binarios en base64). Los archivos exportados a disco se generan desde el workspace Exportar.
        </p>
      </div>
    </div>
  );
}

function findEntry(root: TreeEntry, id: string): TreeEntry | null {
  if (root.id === id) return root;
  for (const c of root.children ?? []) {
    const f = findEntry(c, id);
    if (f) return f;
  }
  return null;
}
