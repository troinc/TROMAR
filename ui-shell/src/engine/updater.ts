import { APP_VERSION } from './project';

/* ============================================================================
 * Comprobador de actualizaciones para APK (Android/Capacitor), PC y Web.
 * Consulta un archivo público `version.json` (por defecto en Vercel).
 * Si hay un `versionCode` mayor (o semver mayor), la UI muestra el botón
 * «Actualizar a nueva versión» para descargar el nuevo APK sin perder datos.
 * ========================================================================== */

export const APP_VERSION_CODE = 2;
export const DEFAULT_UPDATE_URL = 'https://tromar-engine.vercel.app/version.json';
const STORAGE_KEY = 'tromar:update-manifest-url';
const DISMISS_KEY = 'tromar:update-dismissed-code';

export interface RemoteVersionInfo {
  version: string;
  versionCode: number;
  releasedAt?: string;
  notes?: string;
  apkUrl: string;
  mandatory?: boolean;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  currentCode: number;
  remote: RemoteVersionInfo | null;
  error?: string;
}

export function getUpdateManifestUrl(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)?.trim();
    if (saved && /^https?:\/\//i.test(saved)) return saved;
  } catch { /* ignore */ }
  return DEFAULT_UPDATE_URL;
}

export function setUpdateManifestUrl(url: string) {
  try {
    const clean = url.trim();
    if (!clean || clean === DEFAULT_UPDATE_URL) localStorage.removeItem(STORAGE_KEY);
    else if (/^https?:\/\//i.test(clean)) localStorage.setItem(STORAGE_KEY, clean);
  } catch { /* ignore */ }
}

export function isUpdateDismissed(versionCode: number): boolean {
  try {
    return Number(sessionStorage.getItem(DISMISS_KEY) || '0') === versionCode;
  } catch {
    return false;
  }
}

export function dismissUpdate(versionCode: number) {
  try {
    sessionStorage.setItem(DISMISS_KEY, String(versionCode));
  } catch { /* ignore */ }
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function isAndroidRuntime(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export async function checkForUpdate(customUrl?: string): Promise<UpdateCheckResult> {
  const url = (customUrl ?? getUpdateManifestUrl()).trim();
  const base: UpdateCheckResult = {
    hasUpdate: false,
    currentVersion: APP_VERSION,
    currentCode: APP_VERSION_CODE,
    remote: null,
  };
  if (typeof fetch !== 'function' || !/^https?:\/\//i.test(url)) return base;

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? window.setTimeout(() => ctrl.abort(), 6000) : null;
  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${sep}t=${Date.now()}`, {
      cache: 'no-store',
      signal: ctrl?.signal,
    });
    if (!res.ok) return { ...base, error: `HTTP ${res.status}` };
    const data = (await res.json()) as Partial<RemoteVersionInfo>;
    if (!data || typeof data.version !== 'string' || typeof data.apkUrl !== 'string') {
      return { ...base, error: 'Formato version.json inválido' };
    }
    const remote: RemoteVersionInfo = {
      version: data.version.trim(),
      versionCode: typeof data.versionCode === 'number' && Number.isFinite(data.versionCode) ? data.versionCode : 0,
      releasedAt: typeof data.releasedAt === 'string' ? data.releasedAt : undefined,
      notes: typeof data.notes === 'string' ? data.notes : undefined,
      apkUrl: data.apkUrl.trim(),
      mandatory: data.mandatory === true,
    };
    const newerByCode = remote.versionCode > APP_VERSION_CODE;
    const newerBySemver = remote.versionCode === APP_VERSION_CODE && compareSemver(remote.version, APP_VERSION) > 0;
    const hasUpdate = Boolean(remote.apkUrl && (newerByCode || newerBySemver));
    return { ...base, hasUpdate, remote };
  } catch (err) {
    return { ...base, error: err instanceof Error ? err.message : 'Sin conexión' };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export function triggerUpdateDownload(info: RemoteVersionInfo) {
  if (!info.apkUrl) return;
  if (isAndroidRuntime()) {
    // En Android/Capacitor abre el enlace en el navegador/gestor de descargas del sistema sin salir de la app
    const opened = window.open(info.apkUrl, '_system', 'noopener,noreferrer');
    if (!opened) {
      window.location.href = info.apkUrl;
    }
  } else {
    window.open(info.apkUrl, '_blank', 'noopener,noreferrer');
  }
}
