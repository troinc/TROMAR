import { useState } from 'react';
import { Plus } from 'lucide-react';
import { TAGS } from '../data/options';
import { cx, Select } from './ui';

interface Props {
  value: string;
  customRoles?: string[];
  onChange: (role: string) => void;
  onAddCustomRole: (role: string) => void;
  className?: string;
  ariaLabel?: string;
}

const CREATE_SENTINEL = '__create_new_role__';

/**
 * Menú desplegable de roles (Jugador, NPC, Enemigo, Aliado, Jefe, Interactuable,
 * Vehículo, etc.) con opción de crear y guardar nuevos roles personalizados.
 */
export default function RoleSelect({ value, customRoles = [], onChange, onAddCustomRole, className, ariaLabel = 'Rol del objeto' }: Props) {
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');

  const allRoles = Array.from(new Set([...TAGS, ...customRoles, value || 'Sin etiqueta'])).filter(Boolean);

  const commit = () => {
    const clean = draft.trim();
    if (clean) {
      onAddCustomRole(clean);
      onChange(clean);
    }
    setDraft('');
    setCreating(false);
  };

  if (creating) {
    return (
      <div className={cx('flex items-center gap-1', className)}>
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            else if (e.key === 'Escape') { setDraft(''); setCreating(false); }
          }}
          placeholder="Nombre del nuevo rol…"
          aria-label="Nuevo rol"
          className="h-7 min-w-0 flex-1 rounded-md border border-violet-500 bg-ink-925 px-2 text-[11px] text-white outline-none"
        />
        <button type="button" onClick={commit}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-violet-600 px-2 text-[10.5px] font-semibold text-white hover:bg-violet-500">
          <Plus size={11} /> Crear
        </button>
      </div>
    );
  }

  return (
    <div className={cx('flex min-w-0 items-center gap-1', className)}>
      <Select
        className="min-w-0 flex-1"
        ariaLabel={ariaLabel}
        value={value || 'Sin etiqueta'}
        onChange={(v) => {
          if (v === CREATE_SENTINEL) setCreating(true);
          else onChange(v);
        }}
        options={[
          ...allRoles.map((r) => ({ value: r, label: r === 'Player' ? 'Player (Jugador)' : r })),
          { value: CREATE_SENTINEL, label: '+ Crear nuevo rol…' },
        ]}
      />
      <button
        type="button"
        onClick={() => setCreating(true)}
        title="Crear un nuevo rol personalizado"
        aria-label="Crear nuevo rol"
        className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-ink-925 text-violet-300 hover:border-violet-500 hover:bg-violet-600/20 hover:text-white"
      >
        <Plus size={12} />
      </button>
    </div>
  );
}
