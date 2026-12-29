import { useEffect, useState } from 'react';
import {
  Atom, Box, Check, ChevronDown, Circle, Compass, Cuboid, Download, Film, FlaskConical, FolderArchive, FolderOpen, FolderTree, Gamepad2, Globe2, LayoutGrid, Layers, Package, Palette,
  PanelBottom, Play, Settings, SlidersHorizontal, Spline, Square, Terminal, Upload, Camera, Maximize, HelpCircle, FileText, BookOpen, Sun, Wrench,
} from 'lucide-react';
import type { BottomTab, InfoModal, PanelKey, RenderStats, Workspace } from '../types';
import type { TestSceneId } from '../engine/presets';
import { useRenderStats } from '../engine/statsStore';
import { cx } from './ui';

function TopBarFpsPill() {
  const stats = useRenderStats();
  return (
    <span title="FPS y milisegundos por fotograma medidos por el render loop WebGL" className="hidden h-8 items-center gap-1 rounded-lg border border-line bg-ink-925 px-1.5 font-mono text-[10px] text-slate-400 2xl:flex">
      <span className={cx('h-1.5 w-1.5 rounded-full', stats ? 'bg-emerald-400' : 'bg-slate-600')} />
      <span>{stats ? stats.fps : '—'} FPS</span>
      <span className="text-slate-600">|</span>
      <span>{stats ? stats.ms.toFixed(1) : '—'} ms</span>
    </span>
  );
}

export const WORKSPACES: { name: Workspace; label?: string; icon: typeof Box; hint: string }[] = [
  { name: 'Escena', icon: Box, hint: 'Organiza, selecciona y transforma los objetos.' },
  { name: 'Modelado 3D', icon: Cuboid, hint: 'Edita los parámetros de la geometría procedural.' },
  { name: 'Materiales', icon: Palette, hint: 'Materiales PBR, mapas de textura y asignación.' },
  { name: 'Animación', icon: Spline, hint: 'Keyframes de transformación, línea de tiempo y curvas.' },
  { name: 'Físicas', icon: Atom, hint: 'Cuerpos rígidos Rapier, colisionadores y simulación.' },
  { name: 'Toolbox', label: 'Modelos de comunidad', icon: Wrench, hint: 'Sube e importa modelos, herramientas, atmósfera, escenarios, bloques y materiales.' },
  { name: 'Mundo', label: 'Atmósfera y Mundo', icon: Globe2, hint: 'Edita cielo, nubes, sol, atmósfera, niebla y terrenos opcionales.' },
  { name: 'Juego', label: 'Juego / HUD', icon: Gamepad2, hint: 'HUD, menús, eventos sin código, multi-escena, audio 3D, prefabs y profiler.' },
  { name: 'Exportar', icon: Package, hint: 'Valida y genera .tromar, GLB, OBJ o un ZIP.' },
];

interface MenuItem {
  label?: string; shortcut?: string; onClick?: () => void; checked?: boolean; disabled?: boolean; divider?: boolean; icon?: typeof Box;
}

interface Props {
  workspace: Workspace; onWorkspace: (w: Workspace) => void;
  projectName: string; dirty: boolean; stats: RenderStats | null;
  nodeCount: number; resourceCount: number;
  canUndo: boolean; canRedo: boolean; canPaste: boolean; hasSelection: boolean;
  panels: Record<PanelKey, boolean>; onTogglePanel: (k: PanelKey) => void;
  bottomTab: BottomTab; onOpenBottomTab: (t: BottomTab) => void;
  gridOn: boolean; onToggleGrid: () => void; showStats: boolean; onToggleShowStats: () => void;
  onResetLayout: () => void; onSave: () => void; onSaveAs: () => void; onNewProject: () => void; onOpenProject: () => void;
  onOpenExport: () => void; onOpenConsole: () => void;
  onUndo: () => void; onRedo: () => void; onCut: () => void; onCopy: () => void; onPaste: () => void;
  onDuplicate: () => void; onDelete: () => void; onRename: () => void;
  onImport: () => void; onCapture: () => void; onFullscreen: () => void;
  onShowInfo: (m: InfoModal) => void;
  onOpenTour: () => void;
  onLoadTestScene: (id: TestSceneId) => void;
  playMode?: boolean;
  onTogglePlayMode?: () => void;
  recording?: boolean;
  recSeconds?: number;
  recSupported?: boolean;
  onToggleRecord?: () => void;
  onOpenDrafts?: () => void;
  onOpenSettings?: () => void;
}

export default function TopBar(p: Props) {
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const menus: Record<string, MenuItem[]> = {
    Archivo: [
      { label: 'Nuevo proyecto', shortcut: 'Ctrl+N', icon: FileText, onClick: p.onNewProject },
      { label: 'Abrir proyecto…', shortcut: 'Ctrl+O', icon: FolderOpen, onClick: p.onOpenProject },
      ...(p.onOpenDrafts ? [{ label: 'Borradores guardados…', icon: FolderArchive, onClick: p.onOpenDrafts }] : []),
      { divider: true },
      { label: 'Guardar', shortcut: 'Ctrl+S', icon: Download, onClick: p.onSave },
      { label: 'Guardar como…', shortcut: 'Ctrl+Shift+S', icon: Download, onClick: p.onSaveAs },
      { divider: true },
      { label: 'Importar modelos 3D / texturas…', icon: Upload, onClick: p.onImport },
      { label: 'Exportar proyecto…', shortcut: 'Ctrl+E', icon: Package, onClick: p.onOpenExport },
      { divider: true },
      { label: 'Prueba: Render PBR y sombras', icon: Sun, onClick: () => p.onLoadTestScene('render') },
      { label: 'Prueba: Muñeco animado', icon: FlaskConical, onClick: () => p.onLoadTestScene('animation') },
      { label: 'Prueba: Físicas Rapier', icon: Atom, onClick: () => p.onLoadTestScene('physics') },
    ],
    Editar: [
      { label: 'Deshacer', shortcut: 'Ctrl+Z', disabled: !p.canUndo, onClick: p.onUndo },
      { label: 'Rehacer', shortcut: 'Ctrl+Y', disabled: !p.canRedo, onClick: p.onRedo },
      { divider: true },
      { label: 'Cortar', shortcut: 'Ctrl+X', disabled: !p.hasSelection, onClick: p.onCut },
      { label: 'Copiar', shortcut: 'Ctrl+C', disabled: !p.hasSelection, onClick: p.onCopy },
      { label: 'Pegar', shortcut: 'Ctrl+V', disabled: !p.canPaste, onClick: p.onPaste },
      { label: 'Duplicar', shortcut: 'Ctrl+D', disabled: !p.hasSelection, onClick: p.onDuplicate },
      { divider: true },
      { label: 'Renombrar', shortcut: 'F2', disabled: !p.hasSelection, onClick: p.onRename },
      { label: 'Eliminar', shortcut: 'Supr', disabled: !p.hasSelection, onClick: p.onDelete },
    ],
    Ver: [
      { label: 'Jerarquía y recursos', checked: p.panels.left, onClick: () => p.onTogglePanel('left') },
      { label: 'Inspector / Panel contextual', checked: p.panels.right, onClick: () => p.onTogglePanel('right') },
      { label: 'Panel inferior', checked: p.panels.bottom, onClick: () => p.onTogglePanel('bottom') },
      { divider: true },
      { label: 'Mostrar rejilla y ejes', checked: p.gridOn, onClick: p.onToggleGrid },
      { label: 'Estadísticas de render', checked: p.showStats, onClick: p.onToggleShowStats },
      { divider: true },
      { label: 'Restablecer diseño', onClick: p.onResetLayout },
      { label: 'Pantalla completa', shortcut: 'F11', icon: Maximize, onClick: p.onFullscreen },
    ],
    Herramientas: [
      { label: 'Importar modelos 3D / texturas…', icon: Upload, onClick: p.onImport },
      { label: 'Capturar viewport (PNG)', icon: Camera, onClick: p.onCapture },
      { divider: true },
      { label: 'Abrir consola', icon: Terminal, onClick: p.onOpenConsole },
      { label: 'Ir a Exportar', icon: Package, onClick: () => p.onWorkspace('Exportar') },
    ],
    Ayuda: [
      { label: 'Guía interactiva paso a paso', icon: Compass, onClick: p.onOpenTour },
      { label: 'Atajos de teclado', shortcut: '?', icon: HelpCircle, onClick: () => p.onShowInfo('shortcuts') },
      { divider: true },
      { label: 'Acerca de TROMAR', icon: BookOpen, onClick: () => p.onShowInfo('about') },
    ],
  };

  const active = WORKSPACES.find((w) => w.name === p.workspace) ?? WORKSPACES[0];
  const ActiveIcon = active.icon;

  const renderItem = (item: MenuItem, i: number) => {
    if (item.divider) return <div key={i} className="my-1 h-px bg-line" />;
    const Icon = item.icon;
    return (
      <button key={i} type="button" disabled={item.disabled} onClick={() => { setOpen(null); item.onClick?.(); }}
        className="group flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white disabled:pointer-events-none disabled:opacity-35">
        <span className="grid h-3.5 w-3.5 shrink-0 place-items-center">
          {item.checked ? <Check size={13} /> : Icon ? <Icon size={13} className="text-slate-500 group-hover:text-white" /> : null}
        </span>
        <span className="flex-1 truncate">{item.label}</span>
        {item.shortcut && <span className="font-mono text-[10px] text-slate-500 group-hover:text-violet-100">{item.shortcut}</span>}
      </button>
    );
  };

  const menuPanel = (name: string) => (
    <div className="fade-up absolute left-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-line-strong bg-ink-800 p-1.5 shadow-pop">
      <div className="px-2.5 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">{name}</div>
      {menus[name].map(renderItem)}
    </div>
  );

  return (
    <header
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingLeft: 'max(6px, env(safe-area-inset-left))',
        paddingRight: 'max(6px, env(safe-area-inset-right))',
      }}
      className="relative z-40 flex min-h-[3rem] w-full max-w-full shrink-0 select-none items-center gap-0.5 overflow-x-clip whitespace-nowrap border-b border-line bg-ink-875 sm:gap-1"
    >
      {/* Marca */}
      <div className="flex shrink-0 items-center gap-1.5 pr-0.5 sm:pr-1">
        <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-slate-700 to-slate-800 ring-1 ring-inset ring-white/10">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7L12 2.5Z" stroke="white" strokeWidth="1.6" strokeLinejoin="round" opacity=".55" />
            <path d="M8 8.5h8M12 8.5v7.5" stroke="white" strokeWidth="2.1" strokeLinecap="round" />
          </svg>
        </div>
        <span className="hidden text-[12px] font-extrabold tracking-[0.09em] text-white sm:inline">TROMAR</span>
      </div>

      <span className="mx-0.5 hidden h-5 w-px shrink-0 bg-line sm:block" />

      {/* Proyecto activo (desplegable) */}
      <div className="relative min-w-0 shrink">
        <button type="button" onClick={() => setOpen(open === 'proyecto' ? null : 'proyecto')} aria-expanded={open === 'proyecto'}
          title={p.dirty ? `${p.projectName} · hay cambios sin guardar` : p.projectName}
          className={cx('flex h-8 max-w-[78px] items-center gap-1 rounded-lg px-1.5 text-left transition-colors sm:max-w-[140px]',
            open === 'proyecto' ? 'bg-ink-700 text-white' : 'text-slate-200 hover:bg-white/[0.05]')}>
          <FolderOpen size={13} className="hidden shrink-0 text-slate-400 sm:block" />
          <span className="truncate text-[11px] font-semibold sm:text-[11.5px]">{p.projectName}</span>
          {p.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400 pulse-dot" aria-label="Cambios sin guardar" />}
          <ChevronDown size={11} className="shrink-0 text-slate-500" />
        </button>
        {open === 'proyecto' && (
          <div className="fade-up absolute left-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-line-strong bg-ink-800 p-1.5 shadow-pop">
            <div className="px-2.5 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Proyecto activo</div>
            <div className="mb-1 rounded-lg bg-ink-750/60 px-2.5 py-2">
              <div className="truncate text-xs font-semibold text-white">{p.projectName}</div>
              <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">{p.nodeCount} objetos · {p.resourceCount} recursos</div>
            </div>
            {([
              ['Guardar', p.onSave], ['Guardar como…', p.onSaveAs], ['Abrir otro proyecto…', p.onOpenProject],
              ...(p.onOpenDrafts ? [['Borradores guardados…', p.onOpenDrafts] as const] : []),
              ['Nuevo proyecto', p.onNewProject], ['Exportar proyecto…', p.onOpenExport],
            ] as const).map(([label, fn]) => (
              <button key={label} type="button" onClick={() => { setOpen(null); fn(); }}
                className="block w-full rounded-md px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white">{label}</button>
            ))}
          </div>
        )}
      </div>

      <span className="mx-1 hidden h-5 w-px shrink-0 bg-line lg:block" />

      {/* Menús clásicos (recogidos en desplegables) */}
      <nav className="hidden items-center lg:flex" aria-label="Menú principal">
        {Object.keys(menus).map((name) => (
          <div key={name} className="relative">
            <button type="button" onClick={() => setOpen(open === name ? null : name)} aria-expanded={open === name}
              className={cx('h-8 rounded-md px-1.5 text-[11.5px] font-medium transition-colors',
                open === name ? 'bg-ink-700 text-white' : 'text-slate-300 hover:bg-white/[0.05] hover:text-white')}>
              {name}
            </button>
            {open === name && menuPanel(name)}
          </div>
        ))}
      </nav>

      {/* Botón de menú compacto para pantallas estrechas */}
      <div className="relative lg:hidden">
        <button type="button" onClick={() => setOpen(open === 'movil' ? null : 'movil')} aria-label="Abrir menú" aria-expanded={open === 'movil'}
          className={cx('inline-flex h-8 items-center gap-0.5 rounded-md px-1.5 text-[11px] font-medium transition-colors sm:px-2 sm:text-xs', open === 'movil' ? 'bg-ink-700 text-white' : 'text-slate-300 hover:bg-white/[0.05]')}>
          <span className="hidden sm:inline">Menú</span>
          <span className="sm:hidden">≡</span>
          <ChevronDown size={12} />
        </button>
        {open === 'movil' && (
          <div className="fade-up absolute left-0 top-full z-50 mt-1.5 max-h-[75dvh] w-[min(280px,calc(100vw-16px))] overflow-y-auto rounded-xl border border-line-strong bg-ink-800 p-1.5 shadow-pop">
            <div className="mb-1 flex items-center gap-1.5 border-b border-line pb-1.5 sm:hidden">
              {p.onOpenSettings && (
                <button type="button" onClick={() => { setOpen(null); p.onOpenSettings?.(); }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-ink-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200 ring-1 ring-inset ring-line">
                  <Settings size={13} /> Ajustes
                </button>
              )}
              {p.onToggleRecord && (
                <button type="button" disabled={p.recSupported === false} onClick={() => { setOpen(null); p.onToggleRecord?.(); }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-ink-900 px-2 py-1.5 text-[11px] font-semibold text-red-300 ring-1 ring-inset ring-line disabled:opacity-40">
                  {p.recording ? <Square size={11} fill="currentColor" /> : <Circle size={11} fill="currentColor" />}
                  {p.recording ? 'Parar REC' : 'Grabar'}
                </button>
              )}
            </div>
            {Object.keys(menus).map((name) => (
              <div key={name}>
                <div className="px-2.5 pb-1 pt-2 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">{name}</div>
                {menus[name].map(renderItem)}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        {/* Play Mode jugable */}
        {p.onTogglePlayMode && (
          <button type="button" onClick={p.onTogglePlayMode}
            title={p.playMode ? 'Detener Play Mode (Esc)' : 'Probar en cámara POV jugable con WASD + ratón (F5)'}
            aria-label={p.playMode ? 'Detener Play Mode' : 'Iniciar Play Mode'}
            className={cx('inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11.5px] font-bold ring-1 ring-inset transition-colors',
              p.playMode
                ? 'bg-emerald-600 text-white ring-emerald-400/60 hover:bg-emerald-500'
                : 'bg-emerald-500/15 text-emerald-200 ring-emerald-500/35 hover:bg-emerald-500/25')}>
            {p.playMode ? <Square size={11} fill="currentColor" /> : <Play size={11} fill="currentColor" />}
            <span className="hidden sm:inline">{p.playMode ? 'Detener' : 'Jugar'}</span>
          </button>
        )}

        {/* Grabación de video del viewport (en móvil va dentro del menú ≡ para no cortar Exportar) */}
        {p.onToggleRecord && (
          <button type="button" onClick={p.onToggleRecord} disabled={p.recSupported === false}
            title={p.recSupported === false
              ? 'Este navegador no soporta MediaRecorder / captureStream'
              : p.recording
                ? 'Detener grabación y guardar en Descargas'
                : 'Grabar video del viewport y descargar al detener'}
            aria-label={p.recording ? 'Detener grabación' : 'Grabar viewport'}
            className={cx('hidden h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold ring-1 ring-inset transition-colors disabled:opacity-40 sm:inline-flex',
              p.recording
                ? 'bg-red-600 text-white ring-red-400/60 hover:bg-red-500'
                : 'bg-ink-925 text-red-300 ring-line hover:bg-red-500/15')}>
            {p.recording ? <Square size={10} fill="currentColor" /> : <Circle size={10} fill="currentColor" />}
            <span className="font-mono text-[10px]">
              {p.recording ? `${Math.floor((p.recSeconds ?? 0) / 60)}:${String(Math.floor((p.recSeconds ?? 0) % 60)).padStart(2, '0')}` : 'REC'}
            </span>
          </button>
        )}

        {/* Configuraciones (en móvil va dentro del menú ≡ para dar espacio a Exportar) */}
        {p.onOpenSettings && (
          <button type="button" onClick={p.onOpenSettings} title="Configuraciones (Modo Fácil / Medio / Detallado)" aria-label="Configuraciones"
            className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg bg-ink-925 text-slate-200 ring-1 ring-inset ring-line transition-colors hover:bg-ink-800 hover:text-white sm:grid">
            <Settings size={14} />
          </button>
        )}

        {/* Guía interactiva */}
        <button type="button" onClick={p.onOpenTour} title="Abrir guía interactiva paso a paso" aria-label="Abrir guía interactiva"
          className="hidden h-8 shrink-0 items-center gap-1 rounded-lg bg-ink-925 px-2 text-[11.5px] font-semibold text-violet-200 ring-1 ring-inset ring-violet-500/30 transition-colors hover:bg-violet-600/20 hover:text-white sm:inline-flex">
          <Compass size={13} className="shrink-0 text-violet-300" />
          <span className="hidden xl:inline">Guía</span>
        </button>

        {/* Menú de paneles */}
        <div className="relative" data-tour="topbar-panels">
          <button type="button" onClick={() => setOpen(open === 'paneles' ? null : 'paneles')} aria-expanded={open === 'paneles'} title="Mostrar u ocultar paneles"
            className={cx('inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11.5px] font-semibold ring-1 ring-inset transition-colors',
              open === 'paneles' ? 'bg-ink-700 text-white ring-line-strong' : 'bg-ink-925 text-slate-200 ring-line hover:bg-ink-800')}>
            <LayoutGrid size={13} className={cx('shrink-0', p.panels.left || p.panels.right || p.panels.bottom ? 'text-violet-300' : 'text-slate-500')} />
            <span className="hidden sm:inline">Paneles</span>
            <ChevronDown size={12} className="shrink-0 text-slate-500" />
          </button>
          {open === 'paneles' && (
            <div className="fade-up absolute right-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-line-strong bg-ink-800 p-1.5 shadow-pop">
              <div className="px-2.5 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Paneles visibles</div>
              {([
                ['left', 'Jerarquía y recursos', Layers],
                ['right', 'Inspector / Contexto', SlidersHorizontal],
                ['bottom', 'Panel inferior', PanelBottom],
              ] as const).map(([key, label, Icon]) => (
                <button key={key} type="button" onClick={() => { setOpen(null); p.onTogglePanel(key); }} role="menuitemcheckbox" aria-checked={p.panels[key]}
                  className="group flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white">
                  <span className={cx('grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[4px] border', p.panels[key] ? 'border-violet-300 text-violet-200' : 'border-line-strong text-transparent')}>
                    <Check size={11} />
                  </span>
                  <Icon size={14} className="shrink-0 text-violet-300 group-hover:text-white" />
                  <span className="flex-1 truncate">{label}</span>
                </button>
              ))}
              <div className="my-1 h-px bg-line" />
              <div className="px-2.5 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Abrir panel inferior en…</div>
              {([
                ['timeline', 'Línea de tiempo', Film],
                ['console', 'Consola', Terminal],
                ['curves', 'Editor de curvas', Spline],
                ['files', 'Navegador de archivos', FolderTree],
              ] as const).map(([tab, label, Icon]) => {
                const isActive = p.panels.bottom && p.bottomTab === tab;
                return (
                  <button key={tab} type="button" onClick={() => { setOpen(null); p.onOpenBottomTab(tab); }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white">
                    <Icon size={14} className={cx('shrink-0', isActive ? 'text-violet-300' : 'text-slate-500')} />
                    <span className="flex-1 truncate">{label}</span>
                    {isActive && <Check size={12} className="shrink-0 text-violet-300" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selector de workspace */}
        <div className="relative" data-tour="topbar-workspaces">
          <button type="button" onClick={() => setOpen(open === 'workspace' ? null : 'workspace')} aria-expanded={open === 'workspace'} title="Cambiar de workspace"
            className={cx('inline-flex h-8 items-center gap-1 rounded-lg px-1.5 text-[11.5px] font-semibold ring-1 ring-inset transition-colors sm:px-2',
              open === 'workspace' ? 'bg-slate-700 text-white ring-slate-500' : 'bg-ink-925 text-slate-200 ring-line hover:bg-ink-800')}>
            <ActiveIcon size={13} className="shrink-0" />
            <span className="hidden max-w-[132px] truncate sm:inline">{active.label ?? p.workspace}</span>
            <ChevronDown size={11} className="hidden shrink-0 opacity-70 sm:block" />
          </button>
          {open === 'workspace' && (
            <div className="fade-up absolute right-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-line-strong bg-ink-800 p-1.5 shadow-pop">
              <div className="px-2.5 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Workspace</div>
              {WORKSPACES.map(({ name, label, icon: Icon, hint }) => {
                const isActive = p.workspace === name;
                return (
                  <button key={name} type="button" onClick={() => { p.onWorkspace(name); setOpen(null); }}
                    className={cx('flex w-full items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors',
                      isActive ? 'bg-violet-600/15 text-violet-100' : 'text-slate-200 hover:bg-white/[0.05]')}>
                    <Icon size={15} className={cx('mt-0.5 shrink-0', isActive ? 'text-violet-300' : 'text-slate-500')} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold">{label ?? name}</span>
                      <span className="mt-0.5 block truncate text-[10px] text-slate-500">{hint}</span>
                    </span>
                    {isActive && <Check size={13} className="mt-0.5 shrink-0 text-violet-300" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Rendimiento real medido por el render loop (aislado: no re-renderiza App.tsx) */}
        <TopBarFpsPill />

        {/* Acción principal (siempre visible completa incluso en pantallas de 320 px) */}
        <button type="button" data-tour="topbar-export" onClick={p.onOpenExport} title="Exportar proyecto (Ctrl+E)" aria-label="Exportar proyecto"
          className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg bg-slate-100 px-2.5 text-[11.5px] font-bold text-ink-950 transition-colors hover:bg-white">
          <Download size={13} /> <span className="hidden sm:inline">Exportar</span>
        </button>
      </div>

      {/* Fondo para cerrar desplegables */}
      {open && <div className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(null)} />}
    </header>
  );
}
