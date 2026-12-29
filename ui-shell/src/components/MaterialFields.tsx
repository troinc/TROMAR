import { useState } from 'react';
import type { MaterialDef, ResourceItem } from '../types';
import { NumberField, Select, Slider, Toggle, cx } from './ui';

/** Color picker nativo + campo hexadecimal editable. */
export function ColorField({ value, onChange, ariaLabel, className }: {
  value: string; onChange: (hex: string) => void; ariaLabel?: string; className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className={cx('flex h-7 min-w-0 items-center gap-1.5 rounded-md border border-line bg-ink-925 px-1.5 transition-colors focus-within:border-violet-500', className)}>
      <input type="color" aria-label={ariaLabel} value={value} onChange={(e) => { setDraft(null); onChange(e.target.value); }}
        className="h-5 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0" />
      <input aria-label={ariaLabel ? `${ariaLabel} (hex)` : undefined} value={draft ?? value} spellCheck={false}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const normalized = raw.startsWith('#') ? raw : `#${raw}`;
          if (/^#[0-9a-fA-F]{6}$/.test(normalized)) onChange(normalized.toLowerCase());
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); } }}
        className="w-full min-w-0 bg-transparent font-mono text-[10.5px] uppercase text-slate-200 outline-none" />
    </div>
  );
}

interface Props {
  material: MaterialDef;
  textures: ResourceItem[];
  onChange: (patch: Partial<MaterialDef>) => void;
  compact?: boolean;
}

/** Controles PBR completos (albedo, normal, roughness, metalness, AO, height, tiling, triplanar). */
export default function MaterialFields({ material, textures, onChange, compact }: Props) {
  const [showExtra, setShowExtra] = useState(false);
  const texOptions = [{ value: '', label: textures.length ? 'Sin textura' : 'Sin texturas importadas' }, ...textures.map((t) => ({ value: t.id, label: t.name }))];
  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="grid grid-cols-[74px_1fr] items-center gap-2">
        <span className="truncate text-[11px] text-slate-400">Color base</span>
        <ColorField value={material.color} onChange={(color) => onChange({ color })} ariaLabel="Color base" />
      </div>
      <Slider label="Metálico" value={material.metalness} min={0} max={1} step={0.01} onChange={(metalness) => onChange({ metalness })} />
      <Slider label="Rugosidad" value={material.roughness} min={0} max={1} step={0.01} onChange={(roughness) => onChange({ roughness })} />
      <Slider label="Opacidad" value={material.opacity} min={0.05} max={1} step={0.01} onChange={(opacity) => onChange({ opacity })} />
      <div className="grid grid-cols-[74px_1fr] items-center gap-2">
        <span className="truncate text-[11px] text-slate-400">Emisivo</span>
        <div className="flex min-w-0 gap-1.5">
          <ColorField value={material.emissive} onChange={(emissive) => onChange({ emissive })} ariaLabel="Color emisivo" className="flex-1" />
          <NumberField value={material.emissiveIntensity} onChange={(emissiveIntensity) => onChange({ emissiveIntensity: Math.max(0, emissiveIntensity) })}
            step={0.1} min={0} ariaLabel="Intensidad emisiva" className="w-[68px] shrink-0" />
        </div>
      </div>
      <div className="grid grid-cols-[74px_1fr] items-center gap-2">
        <span className="truncate text-[11px] text-slate-400">Textura PBR</span>
        <Select
          value={material.proceduralTex ?? ''}
          onChange={(v) => onChange({ proceduralTex: (v || undefined) as MaterialDef['proceduralTex'] })}
          ariaLabel="Textura procedural realista"
          options={[
            { value: '', label: 'Automática según nombre' },
            { value: 'none', label: 'Ninguna (color liso)' },
            { value: 'cardboard', label: 'Cartón corrugado (cajas)' },
            { value: 'wood', label: 'Madera (tablones)' },
            { value: 'plaster', label: 'Estudio blanco (plataforma)' },
            { value: 'concrete', label: 'Concreto' },
            { value: 'stone', label: 'Piedra / roca' },
            { value: 'metal', label: 'Metal cepillado' },
            { value: 'rubber', label: 'Goma (pelota / rebote)' },
            { value: 'ceramic', label: 'Cerámica moteada' },
          ]}
        />
      </div>
      <div className="grid grid-cols-[74px_1fr] items-center gap-2">
        <span className="truncate text-[11px] text-slate-400">Superficie</span>
        <Select
          value={material.surfaceType ?? ''}
          onChange={(v) => onChange({ surfaceType: (v || undefined) as MaterialDef['surfaceType'] })}
          ariaLabel="Tipo de superficie física"
          options={[
            { value: '', label: 'Automática según material' },
            { value: 'cardboard', label: 'Cartón (sin chispas, abollable)' },
            { value: 'metal', label: 'Metal (chispas brillantes)' },
            { value: 'wood', label: 'Madera (sin chispas)' },
            { value: 'rubber', label: 'Goma (alto rebote, sin abolladura)' },
            { value: 'stone', label: 'Piedra (rígida, sin chispas)' },
            { value: 'ceramic', label: 'Cerámica (sin chispas)' },
          ]}
        />
      </div>
      <div className="grid grid-cols-[74px_1fr] items-center gap-2">
        <span className="truncate text-[11px] text-slate-400">Albedo</span>
        <Select value={material.mapResourceId ?? ''} onChange={(v) => onChange({ mapResourceId: v || null })} options={texOptions} ariaLabel="Mapa base (albedo)" />
      </div>
      <div className="grid grid-cols-[74px_1fr] items-center gap-2">
        <span className="truncate text-[11px] text-slate-400">Normal</span>
        <Select value={material.normalMapResourceId ?? ''} onChange={(v) => onChange({ normalMapResourceId: v || null })} options={texOptions} ariaLabel="Mapa normal" />
      </div>

      <button type="button" onClick={() => setShowExtra((v) => !v)}
        className="w-full rounded border border-line bg-ink-925/80 py-1 text-[10px] font-semibold text-violet-300 hover:border-violet-500/50">
        {showExtra ? 'Ocultar mapas avanzados (AO/Rough/Height/Tiling)' : '+ Mapas PBR avanzados (Rough/Metal/AO/Height/Tiling)'}
      </button>

      {showExtra && (
        <div className="space-y-1.5 rounded-md border border-line bg-ink-925/50 p-2">
          <div className="grid grid-cols-[74px_1fr] items-center gap-2">
            <span className="truncate text-[10.5px] text-slate-400">Roughness</span>
            <Select value={material.roughnessMapResourceId ?? ''} onChange={(v) => onChange({ roughnessMapResourceId: v || null })} options={texOptions} ariaLabel="Mapa roughness" />
          </div>
          <div className="grid grid-cols-[74px_1fr] items-center gap-2">
            <span className="truncate text-[10.5px] text-slate-400">Metalness</span>
            <Select value={material.metalnessMapResourceId ?? ''} onChange={(v) => onChange({ metalnessMapResourceId: v || null })} options={texOptions} ariaLabel="Mapa metalness" />
          </div>
          <div className="grid grid-cols-[74px_1fr] items-center gap-2">
            <span className="truncate text-[10.5px] text-slate-400">AO</span>
            <Select value={material.aoMapResourceId ?? ''} onChange={(v) => onChange({ aoMapResourceId: v || null })} options={texOptions} ariaLabel="Mapa AO" />
          </div>
          <div className="grid grid-cols-[74px_1fr] items-center gap-2">
            <span className="truncate text-[10.5px] text-slate-400">Height</span>
            <Select value={material.displacementMapResourceId ?? ''} onChange={(v) => onChange({ displacementMapResourceId: v || null })} options={texOptions} ariaLabel="Mapa displacement" />
          </div>
          {material.displacementMapResourceId && (
            <Slider label="Relieve" value={material.displacementScale ?? 0.08} min={0} max={0.6} step={0.01} onChange={(displacementScale) => onChange({ displacementScale })} />
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField value={material.tilingX ?? 1} min={0.1} max={20} step={0.25} suffix="U" ariaLabel="Repetición X" onChange={(tilingX) => onChange({ tilingX })} />
            <NumberField value={material.tilingY ?? 1} min={0.1} max={20} step={0.25} suffix="V" ariaLabel="Repetición Y" onChange={(tilingY) => onChange({ tilingY })} />
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[10.5px] text-slate-300">Proyección Triplanar (montañas)</span>
            <Toggle checked={material.triplanar === true} onChange={(triplanar) => onChange({ triplanar })} ariaLabel="Triplanar" />
          </div>
        </div>
      )}
    </div>
  );
}
