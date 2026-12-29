import { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import {
  checkForUpdate,
  dismissUpdate,
  isAndroidRuntime,
  isUpdateDismissed,
  triggerUpdateDownload,
  type RemoteVersionInfo,
} from '../engine/updater';
import { APP_VERSION } from '../engine/project';

/**
 * Aviso flotante no intrusivo: solo aparece cuando existe una nueva versión
 * en `version.json`, permitiendo actualizar el APK en el celular con 1 toque.
 */
export default function UpdateBanner() {
  const [info, setInfo] = useState<RemoteVersionInfo | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      const res = await checkForUpdate();
      if (!alive || !res.hasUpdate || !res.remote) return;
      if (!res.remote.mandatory && isUpdateDismissed(res.remote.versionCode)) return;
      setInfo(res.remote);
    };
    const t = window.setTimeout(() => void run(), 2200);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, []);

  if (!info || hidden) return null;

  const isAndroid = isAndroidRuntime();

  return (
    <div
      role="status"
      aria-live="polite"
      style={{ bottom: 'calc(3rem + env(safe-area-inset-bottom))' }}
      className="fixed left-1/2 z-[140] flex w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 items-start gap-2.5 rounded-xl border border-emerald-400/40 bg-ink-875/95 p-3 shadow-panel backdrop-blur"
    >
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-500/20 text-emerald-300 ring-1 ring-inset ring-emerald-400/35">
        {isAndroid ? <Download size={15} /> : <RefreshCw size={15} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-bold text-white">
          Nueva versión disponible: v{info.version}
        </div>
        <p className="mt-0.5 text-[10.5px] leading-snug text-slate-300">
          Tienes v{APP_VERSION}. {info.notes || 'Incluye mejoras de rendimiento y correcciones.'}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => triggerUpdateDownload(info)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            <Download size={13} />
            Actualizar a nueva versión
          </button>
          {!info.mandatory && (
            <button
              type="button"
              onClick={() => { dismissUpdate(info.versionCode); setHidden(true); }}
              className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-400 hover:bg-white/[0.06] hover:text-white"
            >
              Más tarde
            </button>
          )}
        </div>
      </div>
      {!info.mandatory && (
        <button
          type="button"
          onClick={() => { dismissUpdate(info.versionCode); setHidden(true); }}
          aria-label="Ocultar aviso de actualización"
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-white/[0.08] hover:text-white"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}
