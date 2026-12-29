import { deflateSync } from 'fflate';

/* Web Worker ligero para comprimir borradores/recursos fuera del hilo de render */
self.onmessage = (ev: MessageEvent<{ id: number; data: Uint8Array; level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 }>) => {
  const { id, data, level = 5 } = ev.data;
  try {
    const out = deflateSync(data, { level });
    (self as unknown as Worker).postMessage({ id, ok: true, data: out }, [out.buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: String(err) });
  }
};
