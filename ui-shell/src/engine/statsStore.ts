import { useEffect, useState } from 'react';
import type { RenderStats } from '../types';

/* ============================================================================
 * Store aislado para estadísticas de render (FPS / ms / draw calls):
 * Evita que cada actualización del contador de FPS vuelva a renderizar App.tsx.
 * ========================================================================== */

type Listener = (stats: RenderStats | null) => void;

class StatsStore {
  private current: RenderStats | null = null;
  private listeners = new Set<Listener>();

  get(): RenderStats | null {
    return this.current;
  }

  set(next: RenderStats | null) {
    this.current = next;
    for (const l of this.listeners) l(next);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.current);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const statsStore = new StatsStore();

export function useRenderStats(): RenderStats | null {
  const [val, setVal] = useState<RenderStats | null>(() => statsStore.get());
  useEffect(() => statsStore.subscribe(setVal), []);
  return val;
}
