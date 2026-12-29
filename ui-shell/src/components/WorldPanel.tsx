import { Cloud, CloudSun, Globe2, Leaf, Mountain, Palette, Sparkles, Sun, X } from 'lucide-react';
import type {
  CloudPresetId, RenderSettings, SkyPresetId, TerrainPresetId, WorldSettings,
} from '../types';
import {
  CLOUD_PRESETS, SKY_PRESETS, TERRAIN_PRESETS, WORLD_PRESETS, type WorldPresetId,
} from '../engine/world';
import { QUALITY_PRESET_SETTINGS } from '../engine/postfx';
import type { QualityPresetId } from '../types';
import { Button, cx, Panel, Section, Slider, Toggle } from './ui';

interface Props {
  world: WorldSettings;
  render: RenderSettings;
  detailed: boolean;
  onApplyPreset: (id: WorldPresetId) => void;
  onApplySky: (id: SkyPresetId) => void;
  onApplyClouds: (id: CloudPresetId) => void;
  onApplyTerrain: (id: TerrainPresetId) => void;
  onUpdateWorld: (patch: Partial<WorldSettings>) => void;
  onUpdateRender: (patch: Partial<RenderSettings>) => void;
  onToggleBiome?: (nodeId: string, enabled: boolean) => void;
  grassPaintMode?: import('../types').GrassPaintMode;
  onGrassPaintMode?: (mode: import('../types').GrassPaintMode) => void;
  onAddGrassNode?: () => void;
  onClose?: () => void;
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="truncate text-[11px] text-slate-400">{label}</span>
      <span className="flex items-center gap-1.5">
        <span className="font-mono text-[10px] text-slate-500">{value.toUpperCase()}</span>
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
          className="h-6 w-8 cursor-pointer rounded border border-line bg-ink-925 p-0.5" />
      </span>
    </label>
  );
}

/**
 * Panel de mundo: presets de escenario completos (pastoral-realista, alpino, isla tropical…),
 * cielos, nubes, atmósfera, niebla y terreno. Todo se guarda en el proyecto (.tromar / borrador).
 */
export default function WorldPanel(p: Props) {
  const w = p.world;
  const r = p.render;
  const activeWorld = WORLD_PRESETS.find((x) => x.id === w.preset);
  return (
    <Panel
      title="Mundo y atmósfera"
      icon={<Globe2 size={14} />}
      className="flex-1"
      actions={p.onClose ? (
        <button type="button" onClick={p.onClose} aria-label="Cerrar panel de mundo" title="Volver al inspector"
          className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white/[0.07] hover:text-white">
          <X size={14} />
        </button>
      ) : undefined}
      bodyClassName="overflow-y-auto p-2.5 space-y-2"
    >
      {/* Presets de mundo completo */}
      <Section title="Escenarios / mundos por defecto" icon={<Sparkles size={13} />}>
        {p.detailed && (
          <p className="text-[10px] leading-relaxed text-slate-500">
            Un clic aplica cielo, sol, nubes, niebla, luz y un terreno con decoración. Reemplaza solo el terreno del mundo anterior; tus objetos, modelos, animaciones y físicas no se borran.
          </p>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          {WORLD_PRESETS.map((preset) => {
            const active = w.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => p.onApplyPreset(preset.id)}
                onDoubleClick={() => p.onApplyPreset(preset.id)}
                title={`${preset.label}: ${preset.desc}`}
                className={cx(
                  'flex flex-col overflow-hidden rounded-lg border text-left transition-all',
                  active ? 'border-violet-400 bg-violet-600/15 shadow-glow' : 'border-line bg-ink-850 hover:border-line-strong hover:bg-ink-800',
                )}
              >
                <span className="flex h-8 w-full" aria-hidden="true">
                  {preset.swatch.map((c, i) => (
                    <span key={i} className="h-full flex-1" style={{ background: c }} />
                  ))}
                </span>
                <span className="px-2 pb-1.5 pt-1">
                  <span className="block truncate text-[11px] font-semibold text-slate-100">{preset.label}</span>
                  {(p.detailed || active) && <span className="mt-0.5 block text-[9.5px] leading-snug text-slate-400">{preset.desc}</span>}
                </span>
              </button>
            );
          })}
        </div>
        {activeWorld && (
          <p className="rounded-md border border-line bg-ink-925/70 px-2 py-1.5 text-[10px] leading-relaxed text-slate-400">
            Activo: <span className="font-semibold text-slate-200">{activeWorld.label}</span> · doble clic en un preset para reaplicarlo.
          </p>
        )}
      </Section>

      {/* Cielo */}
      <Section title="Cielo" icon={<CloudSun size={13} />}>
        <div className="grid grid-cols-2 gap-1.5">
          {SKY_PRESETS.map((s) => {
            const active = w.skyPreset === s.id;
            return (
              <button key={s.id} type="button" onClick={() => p.onApplySky(s.id)} title={`${s.label}: ${s.desc}`}
                className={cx('flex items-center gap-2 rounded-lg border px-1.5 py-1.5 text-left transition-colors',
                  active ? 'border-violet-400 bg-violet-600/15' : 'border-line bg-ink-850 hover:border-line-strong hover:bg-ink-800')}>
                <span className="h-6 w-6 shrink-0 rounded-md border border-white/10"
                  style={{ background: `linear-gradient(to bottom, ${s.swatch[0]}, ${s.swatch[1]} 62%, ${s.swatch[2]})` }} />
                <span className="min-w-0 truncate text-[11px] font-medium text-slate-200">{s.label}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 pb-1">
          <span className="text-[11px] font-medium text-slate-200">Domo de cielo procedural</span>
          <Toggle
            checked={w.skyPreset !== 'studio'}
            onChange={(on) => {
              if (!on) p.onApplySky('studio');
              else if (w.skyPreset === 'studio') p.onApplySky('clear');
            }}
            ariaLabel="Activar domo de cielo"
          />
        </div>
        <ColorField label="Cenit" value={w.skyTop} onChange={(skyTop) => p.onUpdateWorld({ skyTop, skyPreset: w.skyPreset === 'studio' ? 'clear' : w.skyPreset })} />
        <ColorField label="Horizonte" value={w.skyHorizon} onChange={(skyHorizon) => p.onUpdateWorld({ skyHorizon, skyPreset: w.skyPreset === 'studio' ? 'clear' : w.skyPreset })} />
        <ColorField label="Suelo lejano" value={w.skyBottom} onChange={(skyBottom) => p.onUpdateWorld({ skyBottom })} />
        <Slider label="Estrellas" value={w.stars} min={0} max={1} step={0.02} onChange={(stars) => p.onUpdateWorld({ stars, skyPreset: w.skyPreset === 'studio' ? 'night' : w.skyPreset })} format={(n) => `${Math.round(n * 100)}%`} />
        <Slider label="Bruma" value={w.horizonHaze} min={0} max={1} step={0.02} onChange={(horizonHaze) => p.onUpdateWorld({ horizonHaze, skyPreset: w.skyPreset === 'studio' ? 'clear' : w.skyPreset })} format={(n) => `${Math.round(n * 100)}%`} />
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="flex items-center gap-1.5 text-[11px] text-slate-300"><Sun size={12} className="text-amber-300" /> Sol en el cielo</span>
          <Toggle checked={w.sunEnabled} onChange={(sunEnabled) => p.onUpdateWorld({ sunEnabled })} ariaLabel="Sol en el cielo" />
        </div>
        {w.sunEnabled && (
          <>
            <Slider label="Altura sol" value={w.sunElevation} min={-8} max={90} step={1} onChange={(sunElevation) => p.onUpdateWorld({ sunElevation })} format={(n) => `${Math.round(n)}°`} />
            <Slider label="Azimut" value={w.sunAzimuth} min={-180} max={180} step={1} onChange={(sunAzimuth) => p.onUpdateWorld({ sunAzimuth })} format={(n) => `${Math.round(n)}°`} />
            <Slider label="Intensidad" value={w.sunIntensity} min={0} max={6} step={0.05} onChange={(sunIntensity) => p.onUpdateWorld({ sunIntensity })} format={(n) => n.toFixed(2)} />
            <Slider label="Tamaño disco" value={w.sunSize} min={0.008} max={0.12} step={0.002} onChange={(sunSize) => p.onUpdateWorld({ sunSize })} format={(n) => `${(n * 100).toFixed(1)}`} />
            <Slider label="Rayos de sol" value={w.sunShafts ?? 0.6} min={0} max={1} step={0.02} onChange={(sunShafts) => p.onUpdateWorld({ sunShafts })} format={(n) => `${Math.round(n * 100)}%`} />
            <Slider label="Dispersión" value={w.atmosphereScatter ?? 0.65} min={0} max={1} step={0.02} onChange={(atmosphereScatter) => p.onUpdateWorld({ atmosphereScatter })} format={(n) => `${Math.round(n * 100)}%`} />
            <ColorField label="Color del sol" value={w.sunColor} onChange={(sunColor) => p.onUpdateWorld({ sunColor })} />
          </>
        )}
        <Slider label="Reflejos cielo" value={w.reflectionStrength ?? 1.0} min={0} max={2} step={0.05} onChange={(reflectionStrength) => p.onUpdateWorld({ reflectionStrength })} format={(n) => `${n.toFixed(2)}×`} />
        <Slider label="Charcos / agua" value={w.puddleAmount ?? 0.35} min={0} max={1} step={0.02} onChange={(puddleAmount) => p.onUpdateWorld({ puddleAmount })} format={(n) => `${Math.round(n * 100)}%`} />
      </Section>

      {/* Viento físico para pasto y vegetación */}
      <Section title="Viento físico (pasto)" icon={<Leaf size={13} />} defaultOpen={true}>
        <Slider label="Dirección" value={w.windDirection ?? 35} min={0} max={360} step={5} onChange={(windDirection) => p.onUpdateWorld({ windDirection })} format={(n) => `${Math.round(n)}°`} />
        <Slider label="Fuerza" value={w.windStrength ?? 0.8} min={0} max={3} step={0.05} onChange={(windStrength) => p.onUpdateWorld({ windStrength })} format={(n) => n.toFixed(2)} />
        <Slider label="Velocidad" value={w.windSpeed ?? 1.0} min={0} max={3} step={0.05} onChange={(windSpeed) => p.onUpdateWorld({ windSpeed })} format={(n) => `${n.toFixed(2)}×`} />
        <Slider label="Ráfagas" value={w.windGusts ?? 0.45} min={0} max={1} step={0.02} onChange={(windGusts) => p.onUpdateWorld({ windGusts })} format={(n) => `${Math.round(n * 100)}%`} />
        {p.onGrassPaintMode && (
          <div className="space-y-1.5 rounded-md border border-emerald-500/30 bg-emerald-600/[0.08] p-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald-200">Pintar pasto en montañas</div>
            <div className="grid grid-cols-4 gap-1">
              {([
                ['none', 'Off'],
                ['add', 'Añadir'],
                ['raise', 'Subir'],
                ['erase', 'Borrar'],
              ] as const).map(([m, label]) => (
                <button key={m} type="button" onClick={() => p.onGrassPaintMode!(m)}
                  className={cx('h-6 rounded border text-[9.5px] font-semibold',
                    (p.grassPaintMode ?? 'none') === m ? 'border-emerald-400 bg-emerald-600 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                  {label}
                </button>
              ))}
            </div>
            {p.onAddGrassNode && (
              <Button variant="subtle" size="sm" className="w-full" onClick={p.onAddGrassNode}>
                + Nuevo parche de pasto realista
              </Button>
            )}
          </div>
        )}
      </Section>

      {/* Nubes */}
      <Section title="Nubes" icon={<Cloud size={13} />} defaultOpen={p.detailed || w.cloudsEnabled}>
        <div className="flex flex-wrap gap-1">
          {CLOUD_PRESETS.map((c) => {
            const active = (c.id === 'none' && !w.cloudsEnabled) || (w.cloudsEnabled && w.cloudCoverage === c.values.cloudCoverage && w.cloudDensity === c.values.cloudDensity);
            return (
              <button key={c.id} type="button" onClick={() => p.onApplyClouds(c.id)} title={c.desc}
                className={cx('rounded-md border px-2 py-1 text-[10.5px] font-medium transition-colors',
                  active ? 'border-violet-400 bg-violet-600/20 text-white' : 'border-line bg-ink-850 text-slate-300 hover:bg-ink-800')}>
                {c.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-300">Mostrar nubes</span>
          <Toggle checked={w.cloudsEnabled} onChange={(cloudsEnabled) => p.onUpdateWorld({ cloudsEnabled })} ariaLabel="Mostrar nubes" />
        </div>
        {w.cloudsEnabled && (
          <>
            <Slider label="Cobertura" value={w.cloudCoverage} min={0} max={1} step={0.02} onChange={(cloudCoverage) => p.onUpdateWorld({ cloudCoverage })} format={(n) => `${Math.round(n * 100)}%`} />
            <Slider label="Densidad" value={w.cloudDensity} min={0} max={1} step={0.02} onChange={(cloudDensity) => p.onUpdateWorld({ cloudDensity })} format={(n) => `${Math.round(n * 100)}%`} />
            <Slider label="Velocidad" value={w.cloudSpeed} min={0} max={1.5} step={0.02} onChange={(cloudSpeed) => p.onUpdateWorld({ cloudSpeed })} />
            <Slider label="Escala" value={w.cloudScale} min={0.4} max={2.5} step={0.05} onChange={(cloudScale) => p.onUpdateWorld({ cloudScale })} format={(n) => `${n.toFixed(2)}×`} />
            <ColorField label="Color nubes" value={w.cloudColor} onChange={(cloudColor) => p.onUpdateWorld({ cloudColor })} />
            <ColorField label="Sombra nubes" value={w.cloudShadow} onChange={(cloudShadow) => p.onUpdateWorld({ cloudShadow })} />
          </>
        )}
      </Section>

      {/* Terrenos opcionales */}
      <Section title="Terreno (opcional)" icon={<Mountain size={13} />} defaultOpen={p.detailed}>
        <div className="flex flex-wrap gap-1">
          {TERRAIN_PRESETS.map((t) => (
            <button key={t.id} type="button" onClick={() => p.onApplyTerrain(t.id)} title={`${t.label}: ${t.desc}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-ink-850 px-2 py-1 text-[10.5px] font-medium text-slate-300 hover:border-violet-500/50 hover:bg-violet-600/15 hover:text-white">
              <span className="h-2.5 w-2.5 rounded-full border border-white/15" style={{ background: t.color }} />
              {t.label}
            </button>
          ))}
        </div>
        <p className="text-[10px] leading-relaxed text-slate-500">
          Opcional: puedes usar tus propios modelos, texturas y materiales desde Recursos sin depender de estos terrenos.
        </p>
      </Section>

      {/* Atmósfera y render */}
      <Section title="Atmósfera y render" icon={<Palette size={13} />} defaultOpen={p.detailed}>
        <div className="space-y-1 pb-1">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-400">Preset de calidad</span>
          <div className="grid grid-cols-4 gap-1">
            {(['low', 'medium', 'high', 'ultra'] as QualityPresetId[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => p.onUpdateRender({ ...QUALITY_PRESET_SETTINGS[q] })}
                className={cx('h-6 rounded border text-[9.5px] font-bold uppercase transition-colors',
                  (r.qualityPreset ?? 'medium') === q ? 'border-violet-400 bg-violet-600 text-white' : 'border-line bg-ink-925 text-slate-400 hover:text-white')}
              >
                {q === 'low' ? 'Bajo' : q === 'medium' ? 'Medio' : q === 'high' ? 'Alto' : 'Ultra'}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5 rounded-md border border-amber-500/25 bg-amber-500/[0.06] p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-amber-200">Ciclo día / noche</span>
            <Toggle checked={w.dayNightEnabled === true} onChange={(dayNightEnabled) => p.onUpdateWorld({ dayNightEnabled })} ariaLabel="Ciclo día y noche" />
          </div>
          <Slider label="Hora del día" value={w.timeOfDay ?? 14} min={0} max={24} step={0.25} onChange={(timeOfDay) => p.onUpdateWorld({ timeOfDay })} format={(n) => `${Math.floor(n).toString().padStart(2, '0')}:${Math.round((n % 1) * 60).toString().padStart(2, '0')}`} />
          <Slider label="Velocidad" value={w.dayNightSpeed ?? 0.35} min={0.05} max={2} step={0.05} onChange={(dayNightSpeed) => p.onUpdateWorld({ dayNightSpeed })} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-300">Bloom selectivo</span>
          <Toggle checked={r.bloomEnabled === true} onChange={(bloomEnabled) => p.onUpdateRender({ bloomEnabled })} ariaLabel="Bloom" />
        </div>
        {r.bloomEnabled && (
          <Slider label="Intensidad bloom" value={r.bloomStrength ?? 0.25} min={0} max={1.5} step={0.05} onChange={(bloomStrength) => p.onUpdateRender({ bloomStrength })} />
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-300">Viñeta cinematográfica</span>
          <Toggle checked={r.vignetteEnabled === true} onChange={(vignetteEnabled) => p.onUpdateRender({ vignetteEnabled })} ariaLabel="Viñeta" />
        </div>
        <Slider label="Contraste" value={r.contrast ?? 1} min={0.6} max={1.6} step={0.05} onChange={(contrast) => p.onUpdateRender({ contrast })} />
        <Slider label="Saturación" value={r.saturation ?? 1} min={0} max={1.8} step={0.05} onChange={(saturation) => p.onUpdateRender({ saturation })} />
        <Slider label="Calidez" value={r.warmth ?? 0} min={-0.6} max={0.8} step={0.05} onChange={(warmth) => p.onUpdateRender({ warmth })} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-300">Niebla atmosférica</span>
          <Toggle checked={r.fogEnabled} onChange={(fogEnabled) => p.onUpdateRender({ fogEnabled })} ariaLabel="Niebla atmosférica" />
        </div>
        {r.fogEnabled && (
          <>
            <ColorField label="Color niebla" value={r.fogColor} onChange={(fogColor) => p.onUpdateRender({ fogColor })} />
            <Slider label="Inicio" value={r.fogNear} min={2} max={120} step={1} onChange={(fogNear) => p.onUpdateRender({ fogNear })} format={(n) => `${Math.round(n)} m`} />
            <Slider label="Fin" value={r.fogFar} min={r.fogNear + 2} max={400} step={2} onChange={(fogFar) => p.onUpdateRender({ fogFar })} format={(n) => `${Math.round(n)} m`} />
          </>
        )}
        <Slider label="Luz ambiental" value={r.hemiIntensity} min={0} max={3} step={0.05} onChange={(hemiIntensity) => p.onUpdateRender({ hemiIntensity })} />
        <ColorField label="Luz cielo" value={r.hemiSkyColor} onChange={(hemiSkyColor) => p.onUpdateRender({ hemiSkyColor })} />
        <ColorField label="Luz suelo" value={r.hemiGroundColor} onChange={(hemiGroundColor) => p.onUpdateRender({ hemiGroundColor })} />
        <Slider label="Exposición" value={r.exposure} min={0.3} max={2.5} step={0.05} onChange={(exposure) => p.onUpdateRender({ exposure })} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-300">Sombras (modo Renderizado)</span>
          <Toggle checked={r.shadows} onChange={(shadows) => p.onUpdateRender({ shadows })} ariaLabel="Sombras" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-300">Reflejos IBL (entorno PBR)</span>
          <Toggle checked={r.iblEnabled} onChange={(iblEnabled) => p.onUpdateRender({ iblEnabled })} ariaLabel="Reflejos IBL" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] text-slate-300"><Leaf size={12} className="text-emerald-300" /> Calidad adaptativa automática</span>
          <Toggle checked={r.autoQuality !== false} onChange={(autoQuality) => p.onUpdateRender({ autoQuality })} ariaLabel="Calidad adaptativa" />
        </div>
        <div className="flex gap-1.5 pt-1">
          <Button variant="subtle" size="sm" className="flex-1" onClick={() => p.onApplyPreset('pastoral')}>Pastoral-realista</Button>
          <Button variant="outline" size="sm" className="flex-1" onClick={() => p.onApplyPreset('studio')}>Volver a estudio</Button>
        </div>
      </Section>
    </Panel>
  );
}
