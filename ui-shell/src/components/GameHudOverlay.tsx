import { Pause, Play, RotateCcw, Save, Shield, Trophy } from 'lucide-react';
import type { GameHudConfig } from '../types';
import { Button } from './ui';

export type PlayGameStatus = 'menu' | 'playing' | 'paused' | 'victory' | 'gameover';

interface Props {
  hud: GameHudConfig;
  status: PlayGameStatus;
  hp: number;
  maxHp: number;
  stamina: number;
  score: number;
  inventory: string[];
  dialogue: string | null;
  onStart: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onSaveProgress: () => void;
  onLoadProgress: () => void;
  onExit: () => void;
}

export default function GameHudOverlay(p: Props) {
  if (!p.hud.enabled) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between p-3">
      {/* Barra superior HUD (sin barras de vida ni energía) */}
      {p.status === 'playing' && (
        <div className="flex items-start justify-end gap-2">
          <div className="flex items-center gap-1.5">
            {p.hud.showScore && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-ink-950/75 px-3 py-1.5 font-mono text-xs font-bold text-amber-200 backdrop-blur-sm">
                <Trophy size={13} className="text-amber-300" />
                <span>{p.score}</span>
                {p.hud.victoryScore > 0 && <span className="text-[10px] text-slate-400">/ {p.hud.victoryScore}</span>}
              </div>
            )}
            <button
              type="button"
              onClick={p.onTogglePause}
              title="Pausa"
              className="pointer-events-auto grid h-8 w-8 place-items-center rounded-xl border border-white/15 bg-ink-950/75 text-white backdrop-blur-sm hover:bg-violet-600"
            >
              <Pause size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Inventario / Diálogo */}
      <div className="flex flex-col items-center gap-2 pb-12 sm:pb-2">
        {p.status === 'playing' && p.dialogue && (
          <div className="max-w-md rounded-xl border border-violet-400/40 bg-ink-950/85 px-4 py-2 text-center text-xs font-medium text-violet-100 shadow-pop backdrop-blur">
            {p.dialogue}
          </div>
        )}
        {p.status === 'playing' && p.hud.showInventory && p.inventory.length > 0 && (
          <div className="flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-white/15 bg-ink-950/75 px-2.5 py-1 backdrop-blur-sm">
            <Shield size={11} className="text-sky-300" />
            {p.inventory.slice(-6).map((item, idx) => (
              <span key={`${item}-${idx}`} className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-100">
                {item}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Pantallas modales (Menú de inicio / Pausa / Victoria / Game Over) */}
      {p.status !== 'playing' && (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/55 backdrop-blur-sm">
          <div className="flex w-[min(320px,90%)] flex-col items-center gap-3 rounded-2xl border border-white/20 bg-ink-900/95 p-5 text-center shadow-panel">
            <h2 className="text-lg font-extrabold tracking-tight text-white">
              {p.status === 'menu' ? p.hud.title
                : p.status === 'paused' ? 'Pausa'
                  : p.status === 'victory' ? '¡Victoria!'
                    : 'Game Over'}
            </h2>
            <p className="text-xs text-slate-400">
              {p.status === 'victory'
                ? `Alcanzaste ${p.score} puntos.`
                : p.status === 'gameover'
                  ? `Te quedaste sin vida. Puntuación: ${p.score}.`
                  : 'Usa WASD / joystick para moverte, F para atacar y G para agarrar o tocar.'}
            </p>
            <div className="flex w-full flex-col gap-2">
              {(p.status === 'menu' || p.status === 'paused') && (
                <Button variant="primary" size="lg" className="w-full" onClick={p.status === 'menu' ? p.onStart : p.onTogglePause}>
                  <Play size={14} /> {p.status === 'menu' ? 'Jugar' : 'Continuar'}
                </Button>
              )}
              {(p.status === 'victory' || p.status === 'gameover' || p.status === 'paused') && (
                <Button variant="outline" className="w-full" onClick={p.onRestart}>
                  <RotateCcw size={13} /> Reiniciar nivel
                </Button>
              )}
              <div className="flex gap-2">
                <Button variant="subtle" size="sm" className="flex-1" onClick={p.onSaveProgress}>
                  <Save size={12} /> Guardar
                </Button>
                <Button variant="subtle" size="sm" className="flex-1" onClick={p.onLoadProgress}>
                  Cargar
                </Button>
              </div>
              <Button variant="ghost" size="sm" className="w-full text-slate-400" onClick={p.onExit}>
                Volver al editor
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
