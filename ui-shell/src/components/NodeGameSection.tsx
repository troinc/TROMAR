import { Gamepad2, Sparkles, Volume2 } from 'lucide-react';
import type { AnimatorStateName, ParticlePreset, ResourceItem, SceneNode } from '../types';
import { PARTICLE_PRESET_COLOR } from '../engine/particles';
import { cx, Section, Select, Slider, Toggle } from './ui';

const PARTICLE_PRESETS: { id: ParticlePreset; label: string }[] = [
  { id: 'sparks', label: 'Chispas' },
  { id: 'dust', label: 'Polvo' },
  { id: 'splash', label: 'Salpicadura' },
  { id: 'smoke', label: 'Humo' },
  { id: 'fire', label: 'Fuego' },
  { id: 'rain', label: 'Lluvia' },
  { id: 'snow', label: 'Nieve' },
];

const ANIM_STATES: { id: AnimatorStateName; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'jump', label: 'Jump' },
  { id: 'attack', label: 'Attack' },
  { id: 'hurt', label: 'Hurt' },
  { id: 'die', label: 'Die' },
];

interface Props {
  node: SceneNode;
  audioResources: ResourceItem[];
  onPatch: (patch: Partial<SceneNode>) => void;
  defaultOpen?: boolean;
}

export default function NodeGameSection({ node, audioResources, onPatch, defaultOpen = false }: Props) {
  const pSpec = node.particles ?? {
    enabled: false, preset: 'fire' as ParticlePreset, count: 60, rate: 1, size: 0.16, speed: 1.5, spread: 0.8, color: PARTICLE_PRESET_COLOR.fire,
  };
  const aSpec = node.audioSource ?? {
    enabled: false, resourceId: null, volume: 0.8, pitch: 1, loop: false, autoplay: true, maxDistance: 20, triggerOn: 'touch' as const,
  };
  const cSpec = node.combat ?? { hp: 100, maxHp: 100, damage: 15, scoreValue: 10, collectible: false, itemName: '' };
  const animSpec = node.animator ?? { enabled: false, state: 'idle' as AnimatorStateName, clips: {} };

  return (
    <Section title="Juego: VFX, Audio 3D y Combate" icon={<Gamepad2 size={13} />} defaultOpen={defaultOpen}>
      {/* Partículas VFX */}
      <div className="space-y-1.5 rounded-lg border border-line bg-ink-900/60 p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-200"><Sparkles size={12} className="text-amber-300" /> Emisor de partículas</span>
          <Toggle checked={pSpec.enabled} onChange={(enabled) => onPatch({ particles: { ...pSpec, enabled } })} ariaLabel="Emisor de partículas" />
        </div>
        {pSpec.enabled && (
          <>
            <div className="flex flex-wrap gap-1">
              {PARTICLE_PRESETS.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => onPatch({ particles: { ...pSpec, preset: pr.id, color: PARTICLE_PRESET_COLOR[pr.id] } })}
                  className={cx('rounded border px-1.5 py-0.5 text-[9.5px] font-semibold',
                    pSpec.preset === pr.id ? 'border-violet-400 bg-violet-600 text-white' : 'border-line bg-ink-925 text-slate-400')}
                >
                  {pr.label}
                </button>
              ))}
            </div>
            <Slider label="Cantidad" value={pSpec.count} min={10} max={400} step={10} onChange={(count) => onPatch({ particles: { ...pSpec, count } })} />
            <Slider label="Tamaño" value={pSpec.size} min={0.05} max={0.8} step={0.02} onChange={(size) => onPatch({ particles: { ...pSpec, size } })} />
            <Slider label="Velocidad" value={pSpec.speed} min={0.2} max={5} step={0.1} onChange={(speed) => onPatch({ particles: { ...pSpec, speed } })} />
            <Slider label="Dispersión" value={pSpec.spread} min={0.1} max={4} step={0.1} onChange={(spread) => onPatch({ particles: { ...pSpec, spread } })} />
          </>
        )}
      </div>

      {/* Audio 3D espacial */}
      <div className="space-y-1.5 rounded-lg border border-line bg-ink-900/60 p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-200"><Volume2 size={12} className="text-sky-300" /> AudioSource 3D</span>
          <Toggle checked={aSpec.enabled} onChange={(enabled) => onPatch({ audioSource: { ...aSpec, enabled } })} ariaLabel="Audio 3D" />
        </div>
        {aSpec.enabled && (
          <>
            <Select
              value={aSpec.resourceId ?? ''}
              ariaLabel="Clip de audio"
              onChange={(resourceId) => onPatch({ audioSource: { ...aSpec, resourceId: resourceId || null } })}
              options={[
                { value: '', label: '(Sin clip / usar SFX)' },
                ...audioResources.map((r) => ({ value: r.id, label: r.name })),
              ]}
            />
            <Slider label="Volumen" value={aSpec.volume} min={0} max={1.5} step={0.05} onChange={(volume) => onPatch({ audioSource: { ...aSpec, volume } })} />
            <Slider label="Tono (pitch)" value={aSpec.pitch} min={0.5} max={2} step={0.05} onChange={(pitch) => onPatch({ audioSource: { ...aSpec, pitch } })} />
            <Slider label="Distancia máx" value={aSpec.maxDistance} min={4} max={80} step={2} onChange={(maxDistance) => onPatch({ audioSource: { ...aSpec, maxDistance } })} format={(n) => `${Math.round(n)} m`} />
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-[10px] text-slate-300">Loop <Toggle checked={aSpec.loop} onChange={(loop) => onPatch({ audioSource: { ...aSpec, loop } })} ariaLabel="Loop" /></label>
              <label className="flex items-center gap-1.5 text-[10px] text-slate-300">Autoplay <Toggle checked={aSpec.autoplay} onChange={(autoplay) => onPatch({ audioSource: { ...aSpec, autoplay } })} ariaLabel="Autoplay" /></label>
            </div>
          </>
        )}
      </div>

      {/* Combate / Coleccionable */}
      <div className="space-y-1.5 rounded-lg border border-line bg-ink-900/60 p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-200">Vida / Daño / Coleccionable</span>
          <Toggle
            checked={Boolean(node.combat)}
            onChange={(on) => onPatch({ combat: on ? cSpec : undefined })}
            ariaLabel="Estadísticas de combate"
          />
        </div>
        {node.combat && (
          <>
            <Slider label="Vida máx." value={cSpec.maxHp} min={10} max={500} step={10} onChange={(maxHp) => onPatch({ combat: { ...cSpec, maxHp, hp: maxHp } })} />
            <Slider label="Daño" value={cSpec.damage ?? 15} min={0} max={100} step={5} onChange={(damage) => onPatch({ combat: { ...cSpec, damage } })} />
            <Slider label="Puntos" value={cSpec.scoreValue ?? 10} min={0} max={100} step={5} onChange={(scoreValue) => onPatch({ combat: { ...cSpec, scoreValue } })} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] text-slate-300">Es objeto recogible</span>
              <Toggle checked={cSpec.collectible === true} onChange={(collectible) => onPatch({ combat: { ...cSpec, collectible } })} ariaLabel="Coleccionable" />
            </div>
          </>
        )}
      </div>

      {/* Animator (máquina de estados) */}
      <div className="space-y-1.5 rounded-lg border border-line bg-ink-900/60 p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-200">Máquina de estados (Animator)</span>
          <Toggle checked={animSpec.enabled} onChange={(enabled) => onPatch({ animator: { ...animSpec, enabled } })} ariaLabel="Animator" />
        </div>
        {animSpec.enabled && (
          <div className="flex flex-wrap gap-1">
            {ANIM_STATES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onPatch({ animator: { ...animSpec, state: st.id } })}
                className={cx('rounded border px-1.5 py-0.5 text-[9.5px] font-semibold',
                  animSpec.state === st.id ? 'border-emerald-400 bg-emerald-600 text-white' : 'border-line bg-ink-925 text-slate-400')}
              >
                {st.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}
