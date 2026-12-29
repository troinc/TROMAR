import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Archive, Box, Check, CheckCircle2, CircleAlert, Download, FileArchive, FileCode2, Folder, FolderOpen,
  FolderTree, HardDrive, Loader2, Package, RefreshCw, ShieldCheck, TriangleAlert, X, CircleX,
} from 'lucide-react';
import { Badge, Button, cx } from './ui';
import { downloadBytes, formatBytes, sanitizeFileName } from '../engine/assets';
import { buildStandaloneGameHtml } from '../engine/standaloneExporter';
import { errorMessage, pickDirectory, supportsDirectoryPicker } from '../engine/fs';
import {
  EXPORT_STRUCTURES, FORMAT_INFO, generateExportFiles, planExport, resolveLayout, zipExportFiles,
  writeFilesToDirectory, type ExportFile, type ExportFormatId, type ExportStructure,
} from '../engine/exporters';
import type { ConsoleLevel, ProjectDoc, Toast } from '../types';

const FORMAT_IDS: ExportFormatId[] = ['project', 'glb', 'obj'];
const FORMAT_ICON: Record<ExportFormatId, typeof Box> = { project: FolderTree, glb: Box, obj: FileCode2 };

type Status = 'idle' | 'running' | 'done' | 'error';
interface ResultInfo {
  files: { path: string; bytes: number }[];
  dest: string;
  label: string;
}

interface Props {
  variant: 'modal' | 'workspace';
  doc: ProjectDoc;
  onClose?: () => void;
  onLog: (level: ConsoleLevel, text: string) => void;
  onToast: (text: string, tone?: Toast['tone']) => void;
}

function Card({ title, icon, hint, children }: { title: string; icon: ReactNode; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-ink-850/80 p-3.5">
      <div className="mb-2.5 flex items-center gap-2">
        <span className="shrink-0 text-violet-400">{icon}</span>
        <h3 className="truncate text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-200">{title}</h3>
        {hint && <span className="ml-auto shrink-0 text-[10px] text-slate-500">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

export default function ExportPanel({ variant, doc, onClose, onLog, onToast }: Props) {
  const [formats, setFormats] = useState<ExportFormatId[]>(['project', 'glb']);
  const [structure, setStructure] = useState<ExportStructure>(EXPORT_STRUCTURES[0]);
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultInfo | null>(null);
  const runningRef = useRef(false);

  const dirSupported = useMemo(() => supportsDirectoryPicker(), []);
  const plan = useMemo(() => planExport(doc, formats, structure), [doc, formats, structure]);
  const layout = useMemo(() => resolveLayout(doc, structure), [doc, structure]);
  const blockers = formats.length === 0 ? ['Selecciona al menos un formato de salida'] : plan.blockers;
  const canRun = blockers.length === 0 && status !== 'running';

  const editSelection = (fn: () => void) => {
    if (runningRef.current) return;
    fn();
    if (status !== 'running') {
      setStatus('idle');
      setProgress(0);
      setStage('');
      setError(null);
      setResult(null);
    }
  };

  const toggleFormat = (id: ExportFormatId) => {
    if (runningRef.current) return;
    editSelection(() => setFormats((s) => (s.includes(id) ? s.filter((x) => x !== id) : FORMAT_IDS.filter((f) => f === id || s.includes(f)))));
  };

  const chooseStructure = (s: ExportStructure) => {
    if (runningRef.current) return;
    editSelection(() => setStructure(s));
  };

  useEffect(() => () => { runningRef.current = false; }, []);

  useEffect(() => {
    if (variant !== 'modal' || !onClose) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !runningRef.current) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [variant, onClose]);

  /** Genera los archivos reales (proyecto/GLB/OBJ) y los entrega al destino elegido. */
  const runExport = async (mode: 'zip' | 'folder') => {
    if (runningRef.current || blockers.length > 0) return;
    const snapshot = doc;
    const opts = { formats: [...formats], structure };

    let dir: FileSystemDirectoryHandle | null = null;
    if (mode === 'folder') {
      if (!dirSupported) {
        onToast('Este navegador no permite escribir carpetas; usa el ZIP', 'warn');
        return;
      }
      try {
        dir = await pickDirectory();
      } catch (err) {
        const msg = errorMessage(err, 'No se pudo abrir el selector de carpeta.');
        setError(msg);
        onLog('error', `[Exportar] ${msg}`);
        onToast(`Exportar: ${msg}`, 'error');
        return;
      }
      if (!dir) return;
    }

    runningRef.current = true;
    setStatus('running');
    setProgress(0);
    setStage('Preparando exportación…');
    setError(null);
    setResult(null);
    try {
      const files: ExportFile[] = await generateExportFiles(snapshot, opts, (ratio, label) => {
        setProgress(ratio);
        setStage(label);
      });
      if (!files.length) throw new Error('No se generó ningún archivo.');

      if (mode === 'folder' && dir) {
        await writeFilesToDirectory(dir, files, (ratio, label) => {
          setProgress(0.96 + ratio * 0.04);
          setStage(label);
        });
        const info: ResultInfo = {
          files: files.map((f) => ({ path: f.path, bytes: f.data.byteLength })),
          dest: dir.name,
          label: 'carpeta',
        };
        runningRef.current = false;
        setProgress(1);
        setStage('Exportación completada');
        setResult(info);
        setStatus('done');
        onLog('info', `[Exportar] ${files.length} archivo(s) escritos en la carpeta «${dir.name}»: ${describeFiles(info.files)}.`);
        onToast(`${files.length} archivo(s) exportados a «${dir.name}»`, 'success');
      } else {
        setStage('Empaquetando ZIP…');
        setProgress(0.97);
        const zip = zipExportFiles(files);
        const zipName = `${sanitizeFileName(snapshot.projectName, 'Escena_Principal')}_export.zip`;
        downloadBytes(zipName, zip, 'application/zip');
        const info: ResultInfo = {
          files: files.map((f) => ({ path: f.path, bytes: f.data.byteLength })),
          dest: zipName,
          label: 'zip',
        };
        runningRef.current = false;
        setProgress(1);
        setStage('Exportación completada');
        setResult(info);
        setStatus('done');
        onLog('info', `[Exportar] Descargado «${zipName}» (${formatBytes(zip.byteLength)}) con ${describeFiles(info.files)}.`);
        onToast(`${zipName} descargado (${formatBytes(zip.byteLength)})`, 'success');
      }
    } catch (err) {
      const msg = errorMessage(err, 'La exportación falló.');
      runningRef.current = false;
      setStatus('error');
      setError(msg);
      setStage('');
      onLog('error', `[Exportar] ${msg}`);
      onToast(`Exportar: ${msg}`, 'error');
    }
  };

  const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  const fileCount = formats.length ? plan.totalFiles : 0;
  const sizesKnown = !plan.hasUnknownSizes;
  const activeFormats = FORMAT_IDS.filter((f) => formats.includes(f));

  const body = (
    <>
      <div className="flex flex-wrap items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-600/40 to-ink-900 text-violet-200 ring-1 ring-inset ring-violet-500/40">
          <Package size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-bold text-white">Exportar el proyecto</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
            Genera archivos reales: proyecto <span className="font-mono text-slate-300">.tromar</span>, GLB (glTF 2.0) y OBJ + MTL con texturas, listos para descargar en ZIP o escribir en una carpeta.
          </p>
        </div>
        <Badge tone={status === 'running' ? 'amber' : status === 'done' ? 'green' : status === 'error' ? 'red' : 'violet'}>
          {status === 'running' ? 'Exportando…' : status === 'done' ? 'Completado' : status === 'error' ? 'Error' : 'Listo'}
        </Badge>
      </div>

      <div className="@container">
        <div className="mt-4 grid gap-3.5 @[700px]:grid-cols-2">
          <div className="min-w-0 space-y-3.5">
            <Card title="Formatos de salida" icon={<Box size={14} />} hint={`${formats.length}/${FORMAT_IDS.length} seleccionados`}>
              <div className="grid grid-cols-1 gap-1.5">
                {FORMAT_IDS.map((id) => {
                  const info = FORMAT_INFO[id];
                  const checked = formats.includes(id);
                  const Icon = FORMAT_ICON[id];
                  return (
                    <button key={id} type="button" onClick={() => toggleFormat(id)} disabled={status === 'running'} aria-pressed={checked}
                      className={cx('flex min-w-0 items-start gap-2 rounded-lg border p-2 text-left transition-colors disabled:opacity-60',
                        checked ? 'border-violet-500/70 bg-violet-600/10' : 'border-line bg-ink-925 hover:border-line-strong')}>
                      <span className={cx('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border', checked ? 'border-violet-400 bg-violet-600 text-white' : 'border-line-strong text-transparent')}><Check size={11} /></span>
                      <Icon size={14} className="mt-0.5 shrink-0 text-violet-300" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-1.5">
                          <span className="truncate text-[11.5px] font-semibold text-slate-100">{info.name}</span>
                          <span className="shrink-0 font-mono text-[9px] text-slate-500">{info.ext}</span>
                        </span>
                        <span className="mt-0.5 block text-[10px] leading-snug text-slate-400">{info.desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>

            <Card title="Estructura de salida" icon={<FolderTree size={14} />}>
              <div className="space-y-1">
                {EXPORT_STRUCTURES.map((s) => (
                  <button key={s} type="button" disabled={status === 'running'} onClick={() => chooseStructure(s)}
                    className={cx('flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors disabled:opacity-60',
                      structure === s ? 'border-violet-500/70 bg-violet-600/10 text-white' : 'border-line bg-ink-925 text-slate-300 hover:border-line-strong')}>
                    <span className={cx('grid h-4 w-4 shrink-0 place-items-center rounded-full border', structure === s ? 'border-violet-400' : 'border-line-strong')}>
                      {structure === s && <span className="h-2 w-2 rounded-full bg-violet-400" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{s}</span>
                    <span className="shrink-0 font-mono text-[9px] text-slate-500">
                      {s === 'Conservar jerarquía' ? 'Modelos/ · texturas/' : s === 'Plano (sin subcarpetas)' ? 'raíz' : 'Proyecto/ · GLB/ · OBJ/'}
                    </span>
                  </button>
                ))}
              </div>
            </Card>

            <Card title="Vista previa de la salida" icon={<FolderOpen size={14} />}
              hint={formats.length ? `${fileCount} archivo(s)${sizesKnown ? ` · ${formatBytes(plan.knownBytes)}` : ''}` : 'sin formatos'}>
              {formats.length === 0 ? (
                <p className="px-1 py-3 text-[11px] text-slate-500">Selecciona al menos un formato para ver qué archivos se generarán.</p>
              ) : (
                <div className="max-h-44 overflow-y-auto rounded-lg border border-line bg-ink-925 p-2.5 font-mono text-[11px] leading-relaxed">
                  {plan.entries.map((e) => {
                    const depth = e.path.split('/').length - 1;
                    return (
                      <div key={e.path} className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: depth * 14 }}
                        title={`${e.path}${e.note ? ` · ${e.note}` : ''}`}>
                        {e.isFolder
                          ? <Folder size={11} className="shrink-0 text-violet-300" />
                          : <span className="w-[11px] shrink-0 text-slate-600">·</span>}
                        <span className={cx('truncate', e.isFolder ? 'font-semibold text-violet-200' : 'text-slate-300')}>
                          {e.path.split('/').pop()}{e.isFolder ? '/' : ''}
                        </span>
                        {!e.isFolder && (
                          <span className="ml-auto shrink-0 pl-2 text-[10px] text-slate-500">
                            {e.bytes !== undefined ? formatBytes(e.bytes) : 'se calcula al exportar'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                  <div className="mt-1.5 border-t border-line/70 pt-1.5 text-[10px] text-slate-500">
                    {result?.label === 'carpeta' ? `Carpeta: ${layout.base}` : `ZIP: ${layout.base}_export.zip`}
                  </div>
                </div>
              )}
            </Card>
          </div>

          <div className="@container min-w-0 space-y-3.5">
            <Card title="Validación del proyecto" icon={<ShieldCheck size={14} />}
              hint={`${plan.checks.filter((c) => c.status === 'ok').length} ok · ${plan.checks.filter((c) => c.status === 'warn').length} aviso(s) · ${plan.checks.filter((c) => c.status === 'error').length} error(es)`}>
              <ul className="space-y-2">
                {plan.checks.map((c) => (
                  <li key={c.id} className="flex items-start gap-2">
                    {c.status === 'ok'
                      ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-300" />
                      : c.status === 'warn'
                        ? <CircleAlert size={14} className="mt-0.5 shrink-0 text-amber-300" />
                        : <CircleX size={14} className="mt-0.5 shrink-0 text-red-300" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={cx('truncate text-[11.5px] font-medium', c.status === 'error' ? 'text-red-200' : 'text-slate-200')}>{c.label}</span>
                        <span className={cx('ml-auto shrink-0 font-mono text-[9px] uppercase tracking-wide',
                          c.status === 'ok' ? 'text-emerald-300/80' : c.status === 'warn' ? 'text-amber-300/90' : 'text-red-300')}>
                          {c.status === 'ok' ? 'correcto' : c.status === 'warn' ? 'aviso' : 'error'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{c.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {formats.length === 0 && (
                <p className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-[10px] text-red-200">
                  <TriangleAlert size={12} className="shrink-0" /> Selecciona al menos un formato para exportar.
                </p>
              )}
              {plan.blockers.length > 0 && (
                <p className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-[10px] text-red-200">
                  <TriangleAlert size={12} className="shrink-0" /> Corrige los errores antes de exportar: {plan.blockers.join(', ')}.
                </p>
              )}
            </Card>

            <Card title="Resultado de la exportación" icon={<Download size={14} />}
              hint={status === 'idle' ? 'en espera' : status === 'running' ? 'en curso' : status === 'done' ? 'completado' : 'con error'}>
              <div className="h-1.5 overflow-hidden rounded-full bg-ink-700">
                <div className={cx('h-full rounded-full transition-[width] duration-150', status === 'error' ? 'bg-red-400' : status === 'done' ? 'bg-emerald-400' : 'bg-gradient-to-r from-violet-600 to-indigo-400')}
                  style={{ width: `${status === 'idle' ? 0 : pct}%` }} />
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px]">
                <span className={cx('min-w-0 truncate', status === 'done' ? 'text-emerald-300' : status === 'error' ? 'text-red-300' : 'text-slate-400')}>
                  {status === 'idle' && (formats.length ? 'Listo para exportar' : 'Sin formatos seleccionados')}
                  {status === 'running' && (stage || 'Exportando…')}
                  {status === 'done' && (result ? `${result.files.length} archivo(s) · ${result.label === 'carpeta' ? `carpeta «${result.dest}»` : result.dest}` : 'Exportación completada')}
                  {status === 'error' && (error ?? 'Error desconocido')}
                </span>
                <span className="shrink-0 text-slate-400">{status === 'idle' ? '0%' : `${pct}%`}</span>
              </div>

              {status === 'done' && result && (
                <div className="mt-2.5 max-h-36 overflow-y-auto rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] p-2 font-mono text-[10px] leading-relaxed">
                  {result.files.map((f) => (
                    <div key={f.path} className="flex items-center gap-2">
                      <FileArchive size={10} className="shrink-0 text-emerald-300" />
                      <span className="min-w-0 flex-1 truncate text-slate-300" title={f.path}>{f.path}</span>
                      <span className="shrink-0 text-slate-500">{formatBytes(f.bytes)}</span>
                    </div>
                  ))}
                </div>
              )}

              {status === 'error' && error && (
                <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-[10px] leading-snug text-red-200">
                  <CircleX size={12} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 break-words">{error}</span>
                </div>
              )}

              <p className="mt-2.5 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
                <HardDrive size={12} className="mt-0.5 shrink-0" />
                {dirSupported
                  ? 'Puedes descargar todo como ZIP o escribir los archivos directamente en una carpeta local.'
                  : 'Este navegador no permite elegir carpetas: la exportación se descarga como archivo ZIP.'}
              </p>
            </Card>
          </div>
        </div>
      </div>
    </>
  );

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-ink-900/60 px-4 py-3">
      <p className="min-w-0 max-w-md flex-1 text-[10px] leading-relaxed text-slate-500">
        {formats.length === 0
          ? 'Marca al menos un formato para habilitar la exportación.'
          : blockers.length > 0
            ? `Exportación bloqueada: ${blockers.join(', ')}.`
            : `Se generarán ${fileCount} archivo(s) reales (${activeFormats.map((f) => FORMAT_INFO[f].short).join(' + ')}) en estructura «${structure.toLowerCase()}».`}
      </p>
      <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
        {onClose && (
          <Button variant="subtle" onClick={onClose} disabled={status === 'running'}>
            {variant === 'modal' ? 'Cerrar' : 'Volver a Escena'}
          </Button>
        )}
        <Button variant="outline" onClick={() => {
          const out = buildStandaloneGameHtml(doc);
          downloadBytes(out.filename, out.bytes, out.mime);
          onLog('info', `[Exportar] Juego standalone (${out.filename}) compilado sin interfaz del editor.`);
          onToast('Juego jugable HTML compilado y descargado', 'success');
        }} title="Compila un archivo HTML independiente jugable sin la interfaz del editor">
          <Package size={14} /> Compilar Juego (.html)
        </Button>
        <Button variant="outline" onClick={() => void runExport('folder')} disabled={!canRun || !dirSupported}
          title={dirSupported ? 'Elegir una carpeta y escribir los archivos generados' : 'La API para escribir carpetas no está disponible en este navegador'}>
          {status === 'running' ? <Loader2 size={14} className="animate-spin" /> : <FolderOpen size={14} />}
          Guardar en carpeta…
        </Button>
        <Button variant="primary" size="lg" onClick={() => void runExport('zip')} disabled={!canRun}>
          {status === 'running' ? <Loader2 size={15} className="animate-spin" /> : status === 'done' ? <RefreshCw size={15} /> : <Download size={15} />}
          {status === 'running' ? 'Exportando…' : status === 'done' ? 'Descargar ZIP de nuevo' : 'Descargar ZIP'}
        </Button>
      </div>
    </div>
  );

  if (variant === 'modal') {
    return (
      <div className="fixed inset-0 z-[100] grid place-items-center bg-black/70 p-3 backdrop-blur-sm" onClick={status === 'running' ? undefined : onClose}>
        <div role="dialog" aria-modal="true" aria-label="Exportar proyecto"
          className="fade-up @container flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-ink-875 shadow-panel"
          onClick={(e) => e.stopPropagation()}>
          <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-400">Exportar proyecto</span>
            <button type="button" onClick={onClose} disabled={status === 'running'} aria-label="Cerrar" className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white/[0.07] hover:text-white disabled:opacity-40"><X size={15} /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{body}</div>
          {footer}
        </div>
      </div>
    );
  }

  return (
    <div data-tour="export-workspace" className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-ink-875">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-line bg-ink-850 px-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-300">Sección · Exportar</span>
        {onClose && (
          <button type="button" onClick={onClose} disabled={status === 'running'} title="Cerrar sección y volver a Escena" aria-label="Cerrar sección Exportar"
            className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[10.5px] font-semibold text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-40">
            <X size={13} /> Cerrar
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 lg:p-5">
        <div className="@container mx-auto max-w-5xl">
          {body}
          <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
            <Archive size={12} className="mt-0.5 shrink-0" />
            <span>
              El ZIP contiene exactamente los archivos del árbol superior. Los formatos FBX, MCADDON y el binario nativo no están disponibles todavía; el puente nativo Rust/C++ se conectará en Fase 2.
            </span>
          </p>
        </div>
      </div>
      {footer}
    </div>
  );
}

function describeFiles(files: { path: string; bytes: number }[]): string {
  const byExt = new Map<string, number>();
  for (const f of files) {
    const ext = f.path.includes('.') ? f.path.split('.').pop()!.toLowerCase() : 'sin extensión';
    byExt.set(ext, (byExt.get(ext) ?? 0) + 1);
  }
  return [...byExt.entries()].map(([ext, n]) => `${n} .${ext}`).join(', ');
}
