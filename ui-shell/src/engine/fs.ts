/**
 * Acceso real al sistema de archivos del navegador (File System Access API)
 * con detección de soporte para degradar a descarga/subida cuando no exista.
 */
export interface SavePickerType {
  description?: string;
  accept: Record<string, string[]>;
}

export interface SavePickerOptions {
  suggestedName?: string;
  types?: SavePickerType[];
}

interface PickerWindow extends Window {
  showSaveFilePicker?: (options?: SavePickerOptions) => Promise<FileSystemFileHandle>;
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

export function supportsSavePicker(): boolean {
  return typeof (window as PickerWindow).showSaveFilePicker === 'function';
}

export function supportsDirectoryPicker(): boolean {
  return typeof (window as PickerWindow).showDirectoryPicker === 'function';
}

export async function pickSaveFile(options: SavePickerOptions): Promise<FileSystemFileHandle | null> {
  const fn = (window as PickerWindow).showSaveFilePicker;
  if (!fn) return null;
  try {
    return await fn.call(window, options);
  } catch (err) {
    if (isAbortError(err)) return null;
    throw err;
  }
}

export async function pickDirectory(): Promise<FileSystemDirectoryHandle | null> {
  const fn = (window as PickerWindow).showDirectoryPicker;
  if (!fn) return null;
  try {
    return await fn.call(window, { mode: 'readwrite' });
  } catch (err) {
    if (isAbortError(err)) return null;
    throw err;
  }
}

export function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError';
}

export async function writeFileHandle(handle: FileSystemFileHandle, data: BlobPart): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
}

export function errorMessage(err: unknown, fallback = 'Error desconocido'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}
