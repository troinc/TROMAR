import { useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Lock, Unlock } from 'lucide-react';
import type { Vec3 } from '../types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* ---------------- Panel ---------------- */
export function Panel({ title, icon, actions, children, className, bodyClassName }: {
  title: string; icon?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string;
}) {
  return (
    <section className={cx('flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-ink-875', className)}>
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-line bg-ink-850 px-2.5">
        {icon && <span className="shrink-0 text-violet-400">{icon}</span>}
        <h2 className="truncate text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-200">{title}</h2>
        {actions && <div className="ml-auto flex shrink-0 items-center gap-0.5">{actions}</div>}
      </header>
      <div className={cx('min-h-0 flex-1', bodyClassName)}>{children}</div>
    </section>
  );
}

/* ---------------- Buttons ---------------- */
interface IconBtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean; tone?: 'default' | 'danger' | 'accent'; size?: 'xs' | 'sm';
}
export function IconButton({ active, tone = 'default', size = 'sm', className, children, ...rest }: IconBtnProps) {
  return (
    <button type="button" {...rest}
      className={cx(
        'grid shrink-0 place-items-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-35',
        size === 'sm' ? 'h-7 w-7' : 'h-6 w-6',
        active
          ? 'bg-violet-600 text-white shadow-glow'
          : tone === 'danger'
            ? 'text-slate-400 hover:bg-red-500/15 hover:text-red-300'
            : tone === 'accent'
              ? 'text-violet-300 hover:bg-violet-600/20 hover:text-violet-200'
              : 'text-slate-400 hover:bg-white/[0.07] hover:text-slate-100',
        className,
      )}>
      {children}
    </button>
  );
}

export function Button({ variant = 'subtle', size = 'md', className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'subtle' | 'ghost' | 'outline' | 'danger'; size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <button type="button" {...rest}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' ? 'h-7 px-2.5 text-[11px]' : size === 'lg' ? 'h-10 px-4 text-[13px]' : 'h-8 px-3 text-xs',
        variant === 'primary' && 'bg-violet-600 text-white shadow-glow hover:bg-violet-500',
        variant === 'subtle' && 'bg-ink-700 text-slate-200 hover:bg-ink-650 hover:text-white',
        variant === 'ghost' && 'text-slate-300 hover:bg-white/[0.06] hover:text-white',
        variant === 'outline' && 'border border-line-strong bg-transparent text-slate-200 hover:border-violet-500/60 hover:bg-violet-600/10 hover:text-white',
        variant === 'danger' && 'bg-red-500/15 text-red-300 hover:bg-red-500/25',
        className,
      )}>
      {children}
    </button>
  );
}

/* ---------------- Badge ---------------- */
export function Badge({ children, tone = 'slate', className }: { children: ReactNode; tone?: 'violet' | 'green' | 'amber' | 'red' | 'slate' | 'sky'; className?: string }) {
  const tones: Record<string, string> = {
    violet: 'bg-violet-600/15 text-violet-300 ring-violet-500/30',
    green: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/25',
    amber: 'bg-amber-500/10 text-amber-300 ring-amber-500/25',
    red: 'bg-red-500/10 text-red-300 ring-red-500/25',
    sky: 'bg-sky-500/10 text-sky-300 ring-sky-500/25',
    slate: 'bg-white/[0.04] text-slate-400 ring-white/[0.07]',
  };
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-medium ring-1 ring-inset', tones[tone], className)}>{children}</span>;
}

/* ---------------- Collapsible section ---------------- */
export function Section({ title, icon, right, defaultOpen = true, children }: {
  title: string; icon?: ReactNode; right?: ReactNode; defaultOpen?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-ink-850/70">
      <div className="flex items-center">
        <button type="button" onClick={() => setOpen(!open)} className="flex h-8 min-w-0 flex-1 items-center gap-1.5 px-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-300 hover:text-white">
          <ChevronRight size={13} className={cx('shrink-0 text-slate-500 transition-transform', open && 'rotate-90')} />
          {icon && <span className="shrink-0 text-violet-400">{icon}</span>}
          <span className="truncate">{title}</span>
        </button>
        {right && <div className="pr-2">{right}</div>}
      </div>
      {open && <div className="space-y-2 border-t border-line/70 px-2.5 pb-2.5 pt-2">{children}</div>}
    </div>
  );
}

/* ---------------- Select ---------------- */
export type SelectOption = string | { value: string; label: string };
export function Select({ value, onChange, options, className, ariaLabel, disabled, title }: {
  value: string; onChange: (v: string) => void; options: SelectOption[]; className?: string; ariaLabel?: string; disabled?: boolean; title?: string;
}) {
  const norm = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  return (
    <div className={cx('relative min-w-0', className)} title={title}>
      <select aria-label={ariaLabel} value={value} disabled={disabled || !norm.length} onChange={(e) => onChange(e.target.value)}
        className="h-7 w-full cursor-pointer appearance-none truncate rounded-md border border-line bg-ink-925 pl-2 pr-6 text-[11px] text-slate-100 outline-none transition-colors hover:border-line-strong focus:border-violet-500 disabled:cursor-default disabled:opacity-40">
        {norm.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={12} className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500" />
    </div>
  );
}

/* ---------------- Number field ---------------- */
const fmtNum = (n: number) => (Number.isFinite(n) ? String(Number(n.toFixed(3))) : '');

/** Campo numérico que permite escribir valores intermedios («-», «0.») y confirma al cambiar. */
export function NumberField({ value, onChange, step = 1, suffix, className, ariaLabel, disabled, min, max }: {
  value: number; onChange: (n: number) => void; step?: number; suffix?: string; className?: string; ariaLabel?: string; disabled?: boolean; min?: number; max?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className={cx('flex h-7 min-w-0 items-center rounded-md border border-line bg-ink-925 px-1.5 transition-colors focus-within:border-violet-500', disabled && 'opacity-40', className)}>
      <input aria-label={ariaLabel} type="number" step={step} disabled={disabled} value={draft ?? fmtNum(value)}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const n = parseFloat(raw);
          if (Number.isFinite(n)) {
            let v = n;
            if (min !== undefined) v = Math.max(min, v);
            if (max !== undefined) v = Math.min(max, v);
            onChange(v);
          }
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); } }}
        className="w-full min-w-0 bg-transparent text-[11px] text-slate-100 outline-none disabled:cursor-default" />
      {suffix && <span className="shrink-0 pl-1 text-[10px] text-slate-500">{suffix}</span>}
    </div>
  );
}

const AXES: { k: keyof Vec3; label: string; color: string }[] = [
  { k: 'x', label: 'X', color: 'text-red-400' },
  { k: 'y', label: 'Y', color: 'text-emerald-400' },
  { k: 'z', label: 'Z', color: 'text-sky-400' },
];

function AxisInput({ axis, label, step, value, onCommit }: {
  axis: string; label: string; step: number; value: number; onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const meta = AXES.find((a) => a.label === axis)!;
  return (
    <div className="flex h-7 min-w-0 items-center gap-1 rounded-md border border-line bg-ink-925 px-1.5 focus-within:border-violet-500">
      <span className={cx('text-[10px] font-bold', meta.color)}>{axis}</span>
      <input aria-label={`${label} ${axis}`} type="number" step={step} value={draft ?? fmtNum(value)}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const n = parseFloat(raw);
          if (Number.isFinite(n)) onCommit(n);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); } }}
        className="w-full min-w-0 bg-transparent text-[11px] text-slate-100 outline-none" />
    </div>
  );
}

export function Vec3Row({ label, value, step = 0.01, onChange, ratio, onToggleRatio, disabled }: {
  label: string; value: Vec3; step?: number; onChange: (v: Vec3) => void; ratio?: boolean; onToggleRatio?: () => void; disabled?: boolean;
}) {
  const set = (k: keyof Vec3, n: number) => {
    if (disabled) return;
    const cur = value[k] || 1;
    if (ratio && label === 'Escala') {
      if (n === 0) return;
      const factor = n / cur;
      onChange({ x: +(value.x * factor).toFixed(3), y: +(value.y * factor).toFixed(3), z: +(value.z * factor).toFixed(3) });
    } else {
      onChange({ ...value, [k]: n });
    }
  };
  return (
    <div className={cx('grid grid-cols-[62px_1fr_1fr_1fr_auto] items-center gap-1.5', disabled && 'opacity-50')}>
      <span className="truncate text-[11px] text-slate-400">{label}</span>
      {AXES.map(({ k, label: ax }) => (
        <AxisInput key={k} axis={ax} label={label} step={step} value={value[k]} onCommit={(n) => set(k, n)} />
      ))}
      {onToggleRatio ? (
        <IconButton size="xs" onClick={onToggleRatio} title={ratio ? 'Desbloquear proporción' : 'Bloquear proporción'} className={ratio ? 'text-violet-300' : ''} disabled={disabled}>
          {ratio ? <Lock size={12} /> : <Unlock size={12} />}
        </IconButton>
      ) : <span className="w-6" />}
    </div>
  );
}

/* ---------------- Toggle ---------------- */
export function Toggle({ checked, onChange, ariaLabel, disabled }: { checked: boolean; onChange: (v: boolean) => void; ariaLabel?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-label={ariaLabel} aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx('relative h-[18px] w-8 shrink-0 rounded-full transition-colors disabled:cursor-default disabled:opacity-40', checked ? 'bg-violet-600' : 'bg-ink-650')}>
      <span className={cx('absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-all', checked ? 'left-[16px]' : 'left-[2px]')} />
    </button>
  );
}

/* ---------------- Slider (siempre permite escribir número personalizado sin límites rígidos) ---------------- */
export function Slider({ label, value, min, max, step = 0.01, onChange, format, disabled }: {
  label?: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; format?: (n: number) => string; disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  const clampedRange = Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
  return (
    <div className={cx('flex min-w-0 items-center gap-1.5', disabled && 'opacity-40')}>
      {label && <span className="w-[68px] shrink-0 truncate text-[11px] text-slate-400">{label}</span>}
      <input type="range" aria-label={label} min={min} max={max} step={step} value={clampedRange} disabled={disabled} onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-4 min-w-0 flex-1 cursor-pointer disabled:cursor-default" style={{ '--fill': `${pct}%` } as CSSProperties} />
      <input
        type="number"
        step={step}
        disabled={disabled}
        aria-label={label ? `${label} valor numérico` : 'Valor numérico'}
        title={format ? `${format(value)} · escribe cualquier número personalizado` : 'Escribe cualquier número personalizado'}
        value={draft ?? fmtNum(value)}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const n = parseFloat(raw);
          if (Number.isFinite(n)) onChange(n);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); } }}
        className="h-5 w-12 shrink-0 rounded border border-line bg-ink-925 px-1 text-right font-mono text-[10px] text-slate-200 outline-none focus:border-violet-500 disabled:cursor-default"
      />
    </div>
  );
}

/* ---------------- Segmented ---------------- */
export function Segmented<T extends string>({ value, options, onChange, className }: {
  value: T; options: { value: T; label: string; icon?: ReactNode; title?: string }[]; onChange: (v: T) => void; className?: string;
}) {
  return (
    <div className={cx('inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-line bg-ink-925 p-0.5', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" title={o.title ?? o.label} onClick={() => onChange(o.value)}
          className={cx('inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors',
            value === o.value ? 'bg-violet-600 text-white shadow-glow' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100')}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Toolbar pieces ---------------- */
export function ToolButton({ active, icon, label, onClick, title }: { active?: boolean; icon: ReactNode; label: string; onClick?: () => void; title?: string }) {
  return (
    <button type="button" title={title ?? label} onClick={onClick}
      className={cx('inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors',
        active ? 'bg-violet-600 text-white shadow-glow' : 'text-slate-300 hover:bg-white/[0.06] hover:text-white')}>
      {icon}<span>{label}</span>
    </button>
  );
}

export function ToolDivider() {
  return <span className="mx-1 h-4 w-px shrink-0 bg-line-strong" />;
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return <p className="px-3 py-6 text-center text-[11px] leading-relaxed text-slate-500">{children}</p>;
}
