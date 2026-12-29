import { useEffect, useState } from 'react';
import { Check, Cpu, Download, Eye, Gauge, Layers, RefreshCw, Settings, Sparkles, Wrench, X } from 'lucide-react';
import type { RenderSettings, UiMode } from '../types';
import type { DeviceProfile } from '../engine/device';
import { APP_VERSION } from '../engine/project';
import { APP_VERSION_CODE, checkForUpdate, triggerUpdateDownload, type RemoteVersionInfo } from '../engine/updater';
import { Button, cx, Slider, Toggle } from './ui';

interface Props {
  open: boolean;
  uiMode: UiMode;
  onChangeUiMode: (mode: UiMode) => void;
  renderSettings: RenderSettings;
  onUpdateRender: (patch: Partial<RenderSettings>) => void;
  /** Perfil calculado por el motor (GPU, CPU, RAM, pantalla) para este dispositivo. */
  deviceProfile: DeviceProfile | null;
  onApplyRecommended: () => void;
  showStats: boolean;
  onToggleShowStats: () => void;
  gridOn: boolean;
  onToggleGrid: () => void;
  onOpenDrafts: () => void;
  onOpenTour: () => void;
  onClose: () => void;
}

const MODES: { id: UiMode; title: string; badge: string; desc: string; bullets: string[]; icon: typeof Sparkles }[] = [
  {
    id: 'easy',
    title: 'Modo Fácil',
    badge: 'Móvil / Principiantes',
    desc: 'Interfaz limpia con botones grandes para activar físicas, pintar zonas en el modelo y animar en 1 toque.',
    bullets: [
      'Botón grande «Activar físicas» y colisión',
      'Pintar puntos físicos directo sobre el 3D',
      'Animaciones por defecto en 1 clic',
      'Ideal para celular y pruebas rápidas',
    ],
    icon: Sparkles,
  },
  {
    id: 'medium',
    title: 'Modo Medio',
    badge: 'Actual',
    desc: 'Equilibrio entre comodidad y control: Inspector, Materiales, Animación, Físicas y Exportar.',
    bullets: [
      'Todos los paneles estándar de TROMAR',
      'Editor de keyframes y curvas SVG',
      'Ajustes de luz, sombras y entorno',
      'Recomendado para la mayoría de proyectos',
    ],
    icon: Layers,
  },
  {
    id: 'detailed',
    title: 'Modo Detallado',
    badge: 'Profesional / Técnico',
    desc: 'Expone todas las opciones avanzadas: topología, huesos, reconstrucción GLB, scripting JS, GPU y estadísticas.',
    bullets: [
      'HUD técnico en vivo (FPS, ms, draw calls, triángulos)',
      'Herramientas técnicas 3D y editor de scripts abiertos',
      'Controles de escala GPU y FPS sin límite',
      'Para optimización y escenas complejas',
    ],
    icon: Wrench,
  },
];

export default function SettingsModal(p: Props) {
  const [updStatus, setUpdStatus] = useState<'idle' | 'checking' | 'latest' | 'available' | 'error'>('idle');
  const [updRemote, setUpdRemote] = useState<RemoteVersionInfo | null>(null);
  const [updErr, setUpdErr] = useState('');

  const handleCheckUpdate = async () => {
    setUpdStatus('checking');
    setUpdErr('');
    const res = await checkForUpdate();
    if (res.hasUpdate && res.remote) {
      setUpdRemote(res.remote);
      setUpdStatus('available');
    } else if (res.error) {
      setUpdErr(res.error);
      setUpdStatus('error');
    } else {
      setUpdRemote(res.remote);
      setUpdStatus('latest');
    }
  };

  useEffect(() => {
    if (!p.open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p.open, p.onClose]);

  if (!p.open) return null;

  return (
    <div className="fixed inset-0 z-[125] grid place-items-center bg-black/70 p-2 backdrop-blur-sm sm:p-4" onClick={p.onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Configuraciones de TROMAR"
        className="fade-up flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-ink-875 shadow-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center gap-2.5 border-b border-line px-4 py-3">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-violet-600/20 text-violet-300 ring-1 ring-inset ring-violet-500/35">
            <Settings size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-white">Configuraciones</h3>
            <p className="text-[10.5px] text-slate-400">Elige qué nivel de interfaz y potencia quieres ver en móvil o PC.</p>
          </div>
          <button
            type="button"
            onClick={p.onClose}
            aria-label="Cerrar configuraciones"
            className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white/[0.08] hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5 sm:p-4">
          {/* Selector de modo de interfaz */}
          <div>
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Modo de interfaz</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {MODES.map((m) => {
                const Icon = m.icon;
                const active = p.uiMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => p.onChangeUiMode(m.id)}
                    className={cx(
                      'flex flex-col items-start rounded-xl border p-3 text-left transition-all',
                      active
                        ? 'border-violet-400 bg-violet-600/15 shadow-glow'
                        : 'border-line bg-ink-850 hover:border-line-strong hover:bg-ink-800',
                    )}
                  >
                    <div className="flex w-full items-center gap-2">
                      <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-lg', active ? 'bg-violet-600 text-white' : 'bg-ink-750 text-violet-300')}>
                        <Icon size={14} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-bold text-white">{m.title}</span>
                      {active && <Check size={14} className="shrink-0 text-violet-300" />}
                    </div>
                    <span className="mt-1.5 rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                      {m.badge}
                    </span>
                    <p className="mt-2 text-[10.5px] leading-relaxed text-slate-300">{m.desc}</p>
                    <ul className="mt-2 space-y-1">
                      {m.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-1.5 text-[10px] text-slate-400">
                          <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-violet-400" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Calculador de dispositivo: perfil de potencia y ajustes recomendados */}
          <div className="space-y-2 rounded-xl border border-line bg-ink-850/80 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-300">
                <Cpu size={13} className="text-emerald-400" /> Calculador de dispositivo
              </span>
              {p.deviceProfile ? (
                <span className={cx(
                  'rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset',
                  p.deviceProfile.tier === 'high'
                    ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30'
                    : p.deviceProfile.tier === 'medium'
                      ? 'bg-violet-500/10 text-violet-200 ring-violet-500/30'
                      : 'bg-amber-500/10 text-amber-300 ring-amber-500/30',
                )}>
                  {p.deviceProfile.label} · {p.deviceProfile.score}/100
                </span>
              ) : (
                <span className="text-[10px] text-slate-500">Abre una escena con viewport para medir este equipo</span>
              )}
              {p.deviceProfile && (
                <span className="ml-auto font-mono text-[10px] text-slate-400">objetivo {p.deviceProfile.targetFps} FPS</span>
              )}
            </div>
            {p.deviceProfile && (
              <>
                <p className="text-[10.5px] leading-relaxed text-slate-400">
                  {p.deviceProfile.isMobile ? 'Móvil / táctil' : 'Escritorio'} · {p.deviceProfile.cores} núcleo(s) de CPU ·{' '}
                  {p.deviceProfile.memoryGb ? `${p.deviceProfile.memoryGb} GB de RAM` : 'RAM no declarada'} · GPU:{' '}
                  <span className="font-mono text-slate-300">{p.deviceProfile.gpu}</span>
                </p>
                <div className="flex flex-wrap gap-1">
                  {p.deviceProfile.reasons.map((r) => (
                    <span key={r} className="rounded-md border border-line bg-ink-925 px-1.5 py-0.5 text-[9.5px] text-slate-400">{r}</span>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="primary" size="sm" onClick={p.onApplyRecommended}>
                    <Gauge size={12} /> Aplicar ajustes recomendados
                  </Button>
                  <span className="font-mono text-[9.5px] text-slate-500">
                    escala {p.deviceProfile.recommended.renderScale.toFixed(2)}× · sombras {p.deviceProfile.recommended.shadows ? 'sí' : 'no'} · IBL {p.deviceProfile.recommended.iblEnabled ? 'sí' : 'no'} · DPR máx {p.deviceProfile.limits.maxDpr}× · sombra {p.deviceProfile.limits.shadowMapSize}px
                  </span>
                </div>
                <p className="text-[10px] leading-relaxed text-slate-500">
                  El motor elige antialias, tamaño de sombra, DPR y octavas de nubes según este perfil, y la calidad adaptativa ajusta la resolución interna según los FPS reales para mantener 30+ FPS en PC modestos y acercarse a 60 FPS en móviles de gama media. En equipos con poca RAM se limita el coste de sombras y reflejos.
                </p>
              </>
            )}
          </div>

          {/* Ajustes rápidos de rendimiento y vista */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-line bg-ink-850/80 p-3">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-300">
                <Cpu size={13} className="text-violet-400" /> Rendimiento / GPU
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300">FPS sin límite</span>
                <Toggle checked={p.renderSettings.fpsUncapped === true} onChange={(fpsUncapped) => p.onUpdateRender({ fpsUncapped })} ariaLabel="FPS sin límite" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300">Calidad adaptativa automática</span>
                <Toggle checked={p.renderSettings.autoQuality !== false} onChange={(autoQuality) => p.onUpdateRender({ autoQuality })} ariaLabel="Calidad adaptativa automática" />
              </div>
              <Slider
                label="Escala GPU"
                value={p.renderSettings.renderScale ?? 1}
                min={0.5}
                max={2}
                step={0.1}
                onChange={(renderScale) => p.onUpdateRender({ renderScale })}
                format={(n) => `${n.toFixed(1)}×`}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300">Sombras (Renderizado)</span>
                <Toggle checked={p.renderSettings.shadows} onChange={(shadows) => p.onUpdateRender({ shadows })} ariaLabel="Sombras" />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-line bg-ink-850/80 p-3">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-300">
                <Eye size={13} className="text-violet-400" /> Vista y ayuda
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300">Mostrar rejilla y ejes</span>
                <Toggle checked={p.gridOn} onChange={p.onToggleGrid} ariaLabel="Mostrar rejilla" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300">Estadísticas FPS / GPU</span>
                <Toggle checked={p.showStats} onChange={p.onToggleShowStats} ariaLabel="Mostrar estadísticas" />
              </div>
              <div className="flex gap-1.5 pt-1">
                <Button variant="subtle" size="sm" className="flex-1" onClick={() => { p.onClose(); p.onOpenDrafts(); }}>
                  Borradores
                </Button>
                <Button variant="subtle" size="sm" className="flex-1" onClick={() => { p.onClose(); p.onOpenTour(); }}>
                  <Gauge size={12} /> Guía
                </Button>
              </div>
            </div>
          </div>

          {/* Actualizaciones APK / Web */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-ink-850/80 p-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-300">
                <RefreshCw size={13} className="text-emerald-400" /> Actualizaciones · v{APP_VERSION} (build {APP_VERSION_CODE})
              </div>
              <p className="mt-0.5 text-[10px] text-slate-400">
                {updStatus === 'checking' && 'Buscando nueva versión…'}
                {updStatus === 'latest' && 'Ya tienes la última versión instalada.'}
                {updStatus === 'available' && updRemote && `Disponible v${updRemote.version}. ${updRemote.notes || ''}`}
                {updStatus === 'error' && `No se pudo comprobar (${updErr}).`}
                {updStatus === 'idle' && 'Comprueba si hay un APK o versión nueva disponible.'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {updStatus === 'available' && updRemote ? (
                <Button variant="primary" size="sm" onClick={() => triggerUpdateDownload(updRemote)}>
                  <Download size={12} /> Actualizar a nueva versión
                </Button>
              ) : (
                <Button variant="subtle" size="sm" disabled={updStatus === 'checking'} onClick={() => void handleCheckUpdate()}>
                  <RefreshCw size={12} className={updStatus === 'checking' ? 'animate-spin' : ''} /> Buscar
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-line bg-ink-900/60 px-4 py-2.5 text-[10px] text-slate-500">
          <span>El modo elegido se recuerda automáticamente.</span>
          <Button variant="primary" size="sm" onClick={p.onClose}>Listo</Button>
        </div>
      </div>
    </div>
  );
}
