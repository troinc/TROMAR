import { useEffect, useState } from 'react';
import { Check, FolderArchive, FolderOpen, Lock, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { formatDraftDate, type DraftMeta } from '../engine/drafts';
import { formatBytes } from '../engine/assets';
import { Button, cx } from './ui';

interface Props {
  open: boolean;
  drafts: DraftMeta[];
  loading: boolean;
  currentNodeCount: number;
  onClose: () => void;
  onOpenDraft: (id: string, password?: string) => void;
  onSaveSnapshot: (password?: string) => void;
  onDeleteIds: (ids: string[]) => void;
  onClearAll: () => void;
}

/** Gestor de borradores locales (IndexedDB con compresión deflate + cifrado AES-256-GCM opcional). */
export default function DraftsModal({
  open, drafts, loading, currentNodeCount, onClose, onOpenDraft, onSaveSnapshot, onDeleteIds, onClearAll,
}: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [savePassword, setSavePassword] = useState('');
  const [showEncrypt, setShowEncrypt] = useState(false);
  const [promptDraftId, setPromptDraftId] = useState<string | null>(null);
  const [openPassword, setOpenPassword] = useState('');

  useEffect(() => {
    if (!open) {
      setSelected(new Set());
      setPromptDraftId(null);
      setOpenPassword('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const validSelected = [...selected].filter((id) => drafts.some((d) => d.id === id));
  const allSelected = drafts.length > 0 && validSelected.length === drafts.length;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(drafts.map((d) => d.id)));
  };

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/70 p-2 backdrop-blur-sm sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Borradores guardados"
        className="fade-up flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-ink-875 shadow-panel"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="flex shrink-0 items-center gap-2.5 border-b border-line px-4 py-3">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-violet-600/20 text-violet-300 ring-1 ring-inset ring-violet-500/35">
            <FolderArchive size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-white">Borradores locales</h3>
            <p className="text-[10.5px] text-slate-400">
              Tus cambios se guardan automáticamente en este navegador (IndexedDB) y se restauran al recargar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar borradores"
            className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white/[0.08] hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        {/* Barra de acciones masivas */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-ink-900/60 px-4 py-2">
          <Button variant="primary" size="sm" onClick={() => onSaveSnapshot(showEncrypt && savePassword.trim() ? savePassword.trim() : undefined)} disabled={currentNodeCount === 0}>
            <Plus size={13} /> {showEncrypt && savePassword.trim() ? 'Guardar cifrado' : 'Guardar copia actual'}
          </Button>
          <button
            type="button"
            onClick={() => setShowEncrypt((v) => !v)}
            className={cx('inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[10.5px] font-semibold transition-colors',
              showEncrypt ? 'border-emerald-500/60 bg-emerald-600/15 text-emerald-200' : 'border-line bg-ink-925 text-slate-300 hover:border-line-strong')}
          >
            <Lock size={11} /> AES-GCM
          </button>
          {showEncrypt && (
            <input
              type="password"
              value={savePassword}
              onChange={(e) => setSavePassword(e.target.value)}
              placeholder="Contraseña opcional…"
              aria-label="Contraseña de cifrado"
              className="h-7 w-40 rounded-md border border-emerald-500/40 bg-ink-925 px-2 text-[11px] text-white outline-none focus:border-emerald-400"
            />
          )}
          {drafts.length > 0 && (
            <>
              <button
                type="button"
                onClick={toggleAll}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-ink-925 px-2 text-[11px] font-medium text-slate-300 hover:border-line-strong hover:text-white"
              >
                <span className={cx('grid h-3.5 w-3.5 place-items-center rounded-[4px] border', allSelected ? 'border-violet-400 bg-violet-600 text-white' : 'border-line-strong text-transparent')}>
                  <Check size={10} />
                </span>
                {allSelected ? 'Quitar selección' : 'Seleccionar todos'}
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                {validSelected.length > 0 && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => { onDeleteIds(validSelected); setSelected(new Set()); }}
                  >
                    <Trash2 size={12} /> Borrar ({validSelected.length})
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-300 hover:bg-red-500/10 hover:text-red-200"
                  onClick={() => { onClearAll(); setSelected(new Set()); }}
                >
                  <Trash2 size={12} /> Borrar todos
                </Button>
              </div>
            </>
          )}
        </div>

        {/* Lista de borradores */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {loading ? (
            <p className="py-10 text-center text-xs text-slate-400">Cargando borradores…</p>
          ) : drafts.length === 0 ? (
            <div className="grid place-items-center py-12 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-xl border border-line bg-ink-850 text-slate-500">
                <FolderArchive size={20} />
              </div>
              <p className="mt-3 text-xs font-semibold text-slate-200">No hay borradores todavía</p>
              <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-slate-500">
                En cuanto añadas o edites un objeto, se guardará un borrador automático aquí. También puedes guardar copias con «Guardar copia actual».
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {drafts.map((d) => {
                const isSel = selected.has(d.id);
                return (
                  <div
                    key={d.id}
                    className={cx(
                      'flex items-center gap-2.5 rounded-xl border p-2.5 transition-colors',
                      isSel ? 'border-violet-500/70 bg-violet-600/10' : 'border-line bg-ink-850 hover:border-line-strong',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggle(d.id)}
                      aria-label={`Seleccionar ${d.name}`}
                      className={cx('grid h-4 w-4 shrink-0 place-items-center rounded-[4px] border', isSel ? 'border-violet-400 bg-violet-600 text-white' : 'border-line-strong text-transparent hover:border-violet-400')}
                    >
                      <Check size={11} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-semibold text-white">{d.name}</span>
                        {d.isAuto && (
                          <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-300 ring-1 ring-inset ring-emerald-500/25">
                            Auto
                          </span>
                        )}
                        {d.encrypted && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300 ring-1 ring-inset ring-amber-500/30">
                            <Lock size={9} /> AES
                          </span>
                        )}
                        {d.compressed && !d.encrypted && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-sky-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300 ring-1 ring-inset ring-sky-500/25">
                            <ShieldCheck size={9} /> {d.rawBytes && d.rawBytes > d.bytes ? `−${Math.round((1 - d.bytes / d.rawBytes) * 100)}%` : 'Deflate'}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[10px] text-slate-400">
                        <span>{formatDraftDate(d.updatedAt)}</span>
                        <span>·</span>
                        <span>{d.nodeCount} obj</span>
                        <span>·</span>
                        <span>{d.keyframeCount} claves</span>
                        <span>·</span>
                        <span>{d.resourceCount} rec</span>
                        <span>·</span>
                        <span>{formatBytes(d.bytes)}</span>
                      </div>
                      {promptDraftId === d.id && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <input
                            type="password"
                            value={openPassword}
                            onChange={(e) => setOpenPassword(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                onOpenDraft(d.id, openPassword);
                                setPromptDraftId(null);
                                setOpenPassword('');
                              }
                            }}
                            placeholder="Contraseña para descifrar…"
                            className="h-6 flex-1 rounded border border-amber-500/40 bg-ink-925 px-2 text-[10.5px] text-white outline-none"
                          />
                          <Button variant="primary" size="sm" onClick={() => { onOpenDraft(d.id, openPassword); setPromptDraftId(null); setOpenPassword(''); }}>
                            Abrir
                          </Button>
                        </div>
                      )}
                    </div>
                    <Button variant="subtle" size="sm" onClick={() => {
                      if (d.encrypted) { setPromptDraftId(d.id); setOpenPassword(''); }
                      else onOpenDraft(d.id);
                    }}>
                      <FolderOpen size={12} /> Abrir
                    </Button>
                    <button
                      type="button"
                      onClick={() => onDeleteIds([d.id])}
                      title={`Eliminar borrador «${d.name}»`}
                      aria-label={`Eliminar ${d.name}`}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-red-500/15 hover:text-red-300"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pie */}
        <div className="flex shrink-0 items-center justify-between border-t border-line bg-ink-900/60 px-4 py-2.5 text-[10px] text-slate-500">
          <span>{drafts.length} borrador(es) · {formatBytes(drafts.reduce((s, d) => s + d.bytes, 0))} en total</span>
          <Button variant="subtle" size="sm" onClick={onClose}>Cerrar</Button>
        </div>
      </div>
    </div>
  );
}
