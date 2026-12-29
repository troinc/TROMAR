import { useEffect, useLayoutEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, Keyboard, Sparkles, X } from 'lucide-react';
import { Button, cx } from './ui';

export interface TourStep {
  id: string;
  title: string;
  description: string;
  tip?: string;
  target?: string;
  actionLabel?: string;
  onAction?: () => void;
  prepare?: () => void;
}

interface Props {
  open: boolean;
  steps: TourStep[];
  index: number;
  onChangeIndex: (i: number) => void;
  onClose: (markDone: boolean) => void;
}

interface Rect { top: number; left: number; width: number; height: number }

const PAD = 6;
const CARD_W = 340;
const CARD_MARGIN = 14;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/** Guía interactiva paso a paso con foco visual sobre los controles reales del editor. */
export default function TourGuide({ open, steps, index, onChangeIndex, onClose }: Props) {
  const step = steps[index];
  const [rect, setRect] = useState<Rect | null>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });

  /* Prepara la UI (abre paneles o cambia workspace) antes de medir el objetivo. */
  useEffect(() => {
    if (!open || !step) return;
    step.prepare?.();
    let raf1 = 0;
    let raf2 = 0;
    const measure = () => {
      setVp({ w: window.innerWidth, h: window.innerHeight });
      if (!step.target) { setRect(null); return; }
      const el = document.querySelector(step.target) as HTMLElement | null;
      if (!el) { setRect(null); return; }
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) { setRect(null); return; }
      setRect({
        top: Math.max(0, r.top - PAD),
        left: Math.max(0, r.left - PAD),
        width: Math.min(window.innerWidth, r.width + PAD * 2),
        height: Math.min(window.innerHeight, r.height + PAD * 2),
      });
    };
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(measure);
    });
    const timer = window.setTimeout(measure, 140);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, index, step]);

  /* Atajos de teclado dentro del tour: ←, →, Esc */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(true); return; }
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' && e.key === 'Enter') return;
        e.preventDefault();
        if (index < steps.length - 1) onChangeIndex(index + 1);
        else onClose(true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (index > 0) onChangeIndex(index - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, index, steps.length, onChangeIndex, onClose]);

  const [cardPos, setCardPos] = useState<{ top: number; left: number }>({ top: 120, left: 120 });

  useLayoutEffect(() => {
    if (!open) return;
    const estH = 260;
    const w = Math.min(CARD_W, vp.w - CARD_MARGIN * 2);
    if (!rect || rect.width > vp.w * 0.82 && rect.height > vp.h * 0.72) {
      setCardPos({
        top: clamp((vp.h - estH) / 2, CARD_MARGIN, vp.h - estH - CARD_MARGIN),
        left: clamp((vp.w - w) / 2, CARD_MARGIN, vp.w - w - CARD_MARGIN),
      });
      return;
    }
    const spaceBelow = vp.h - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const spaceRight = vp.w - (rect.left + rect.width);
    const spaceLeft = rect.left;

    let top = CARD_MARGIN;
    let left = CARD_MARGIN;

    if (spaceBelow >= estH + CARD_MARGIN) {
      top = rect.top + rect.height + 12;
      left = clamp(rect.left, CARD_MARGIN, vp.w - w - CARD_MARGIN);
    } else if (spaceAbove >= estH + CARD_MARGIN) {
      top = rect.top - estH - 12;
      left = clamp(rect.left, CARD_MARGIN, vp.w - w - CARD_MARGIN);
    } else if (spaceRight >= w + CARD_MARGIN) {
      left = rect.left + rect.width + 12;
      top = clamp(rect.top, CARD_MARGIN, vp.h - estH - CARD_MARGIN);
    } else if (spaceLeft >= w + CARD_MARGIN) {
      left = rect.left - w - 12;
      top = clamp(rect.top, CARD_MARGIN, vp.h - estH - CARD_MARGIN);
    } else {
      top = clamp((vp.h - estH) / 2, CARD_MARGIN, vp.h - estH - CARD_MARGIN);
      left = clamp((vp.w - w) / 2, CARD_MARGIN, vp.w - w - CARD_MARGIN);
    }
    setCardPos({ top, left });
  }, [open, rect, vp.w, vp.h]);

  if (!open || !step) return null;

  const isFirst = index === 0;
  const isLast = index === steps.length - 1;
  const pct = ((index + 1) / steps.length) * 100;

  return (
    <div className="fixed inset-0 z-[140] pointer-events-none" role="dialog" aria-modal="true" aria-label={`Guía interactiva: ${step.title}`}>
      {/* Fondo atenuado o recorte spotlight sobre el elemento real */}
      {rect ? (
        <>
          <div
            className="pointer-events-auto fixed rounded-xl transition-all duration-200"
            style={{
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
              boxShadow: '0 0 0 9999px rgba(5, 7, 13, 0.68), 0 0 0 2px rgba(167, 139, 250, 0.95), 0 0 24px rgba(124, 58, 237, 0.45)',
              pointerEvents: 'none',
            }}
          />
          <div className="pointer-events-auto fixed inset-0 bg-transparent" onClick={() => onClose(true)} aria-hidden="true" />
        </>
      ) : (
        <div className="pointer-events-auto fixed inset-0 bg-[#05070D]/70 backdrop-blur-[1px]" onClick={() => onClose(true)} aria-hidden="true" />
      )}

      {/* Tarjeta de paso */}
      <div
        className="pointer-events-auto fade-up fixed w-[min(340px,calc(100vw-28px))] overflow-hidden rounded-2xl border border-violet-500/45 bg-ink-875/98 shadow-panel backdrop-blur"
        style={{ top: cardPos.top, left: cardPos.left }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barra de progreso */}
        <div className="h-1 w-full bg-ink-750">
          <div className="h-full bg-gradient-to-r from-violet-600 to-indigo-400 transition-all duration-200" style={{ width: `${pct}%` }} />
        </div>

        {/* Cabecera */}
        <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-violet-600/20 text-violet-300 ring-1 ring-inset ring-violet-500/35">
            {index === 0 ? <Sparkles size={13} /> : <Compass size={13} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-violet-300">
              Guía de TROMAR · Paso {index + 1} de {steps.length}
            </div>
            <h3 className="truncate text-[13px] font-bold text-white">{step.title}</h3>
          </div>
          <button
            type="button"
            onClick={() => onClose(true)}
            title="Cerrar guía (Esc)"
            aria-label="Cerrar guía"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-white/[0.08] hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        {/* Contenido */}
        <div className="space-y-2.5 px-3.5 py-3">
          <p className="text-[11.5px] leading-relaxed text-slate-200">{step.description}</p>
          {step.tip && (
            <p className="rounded-lg border border-violet-500/25 bg-violet-600/10 px-2.5 py-2 text-[10.5px] leading-relaxed text-violet-100">
              <strong className="font-semibold text-violet-200">Consejo:</strong> {step.tip}
            </p>
          )}
          {step.actionLabel && step.onAction && (
            <Button variant="outline" size="sm" className="w-full" onClick={step.onAction}>
              {step.actionLabel}
            </Button>
          )}
          <div className="flex items-center justify-center gap-1 pt-0.5">
            {steps.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Ir al paso ${i + 1}: ${s.title}`}
                onClick={() => onChangeIndex(i)}
                className={cx(
                  'h-1.5 rounded-full transition-all',
                  i === index ? 'w-5 bg-violet-400' : i < index ? 'w-1.5 bg-violet-500/50 hover:bg-violet-400/70' : 'w-1.5 bg-ink-600 hover:bg-ink-500',
                )}
              />
            ))}
          </div>
        </div>

        {/* Pie con Anterior / Saltar / Siguiente */}
        <div className="flex items-center justify-between gap-2 border-t border-line bg-ink-900/70 px-3 py-2.5">
          <button
            type="button"
            onClick={() => onClose(true)}
            className="text-[11px] font-medium text-slate-400 transition-colors hover:text-slate-200"
          >
            Saltar guía
          </button>
          <div className="flex items-center gap-1.5">
            <Button variant="subtle" size="sm" disabled={isFirst} onClick={() => onChangeIndex(index - 1)}>
              <ChevronLeft size={13} /> Anterior
            </Button>
            <Button variant="primary" size="sm" onClick={() => (isLast ? onClose(true) : onChangeIndex(index + 1))}>
              {isLast ? 'Finalizar' : 'Siguiente'} {!isLast && <ChevronRight size={13} />}
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5 border-t border-line/60 bg-ink-950/60 px-3 py-1 text-[9.5px] text-slate-500">
          <Keyboard size={10} /> Usa ← / → para navegar · Esc para cerrar
        </div>
      </div>
    </div>
  );
}
