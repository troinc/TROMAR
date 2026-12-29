import { useMemo, useState, type ReactNode } from 'react';
import {
  Activity, Box, Copy, Gamepad2, Layers, Plus, RefreshCw, Save, Sparkles, Trash2, Volume2, VolumeX, Zap,
} from 'lucide-react';
import type {
  AudioMixerSettings, EventActionType, EventTriggerType, GameEventRule, GameHudConfig, ProjectDoc, QualityPresetId, RenderSettings,
} from '../types';
import { formatBytes } from '../engine/assets';
import { DEFAULT_AUDIO_MIXER } from '../engine/audio';
import { computeProfilerReport, createEmptyEventRule, DEFAULT_GAME_HUD, ensureSceneSlots } from '../engine/gameSystems';
import { QUALITY_PRESET_SETTINGS } from '../engine/postfx';
import { Button, cx, Slider, Toggle } from './ui';

function SectionHeader({ children }: { children: ReactNode }) {
  return <h4 className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">{children}</h4>;
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] text-slate-300">{label}</span>
      <Toggle checked={checked} onChange={onChange} ariaLabel={label} />
    </div>
  );
}

type GameTab = 'hud' | 'events' | 'scenes' | 'audio' | 'prefabs' | 'profiler';

interface Props {
  doc: ProjectDoc;
  selectedId: string;
  onUpdateDoc: (fn: (d: ProjectDoc) => ProjectDoc) => void;
  onSwitchScene: (sceneId: string) => void;
  onCreateScene: (name: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onCreatePrefabFromSelected: () => void;
  onInstantiatePrefab: (prefabId: string) => void;
  onSyncPrefabFromSelected: () => void;
  onDeletePrefab: (prefabId: string) => void;
  onApplyQualityPreset: (preset: QualityPresetId) => void;
  onUpdateRender: (patch: Partial<RenderSettings>) => void;
  onTestSound: (resId: string) => void;
  onSavePlayerProgress?: () => void;
  onResetPlayerProgress?: () => void;
}

const TRIGGERS: { id: EventTriggerType; label: string }[] = [
  { id: 'enter', label: 'Entra en zona' },
  { id: 'touch', label: 'Toca / Agarra' },
  { id: 'attack', label: 'Ataca' },
  { id: 'hit', label: 'Recibe golpe' },
];

const ACTIONS: { id: EventActionType; label: string }[] = [
  { id: 'score', label: 'Sumar puntos' },
  { id: 'damage', label: 'Quitar vida' },
  { id: 'heal', label: 'Curar vida' },
  { id: 'sound', label: 'Reproducir sonido' },
  { id: 'dialogue', label: 'Mostrar diálogo' },
  { id: 'animate', label: 'Cambiar pose/animación' },
  { id: 'push', label: 'Empujar física' },
  { id: 'scene', label: 'Cambiar escena' },
  { id: 'spawn', label: 'Spawnear partículas' },
  { id: 'script', label: 'Ejecutar script JS' },
];

export default function GamePanel(p: Props) {
  const [tab, setTab] = useState<GameTab>('hud');
  const [newSceneName, setNewSceneName] = useState('Nivel_2');

  const hud: GameHudConfig = { ...DEFAULT_GAME_HUD, ...(p.doc.hud ?? {}) };
  const mixer: AudioMixerSettings = { ...DEFAULT_AUDIO_MIXER, ...(p.doc.audioMixer ?? {}) };
  const events = p.doc.events ?? [];
  const prefabs = p.doc.prefabs ?? [];
  const audioResources = useMemo(() => p.doc.resources.filter((r) => r.category === 'Audio'), [p.doc.resources]);
  const { scenes, activeSceneId } = useMemo(() => ensureSceneSlots(p.doc), [p.doc]);
  const report = useMemo(() => computeProfilerReport(p.doc), [p.doc]);
  const selectedNode = p.doc.nodes.find((n) => n.id === p.selectedId) ?? null;

  const setHud = (patch: Partial<GameHudConfig>) =>
    p.onUpdateDoc((d) => ({ ...d, hud: { ...DEFAULT_GAME_HUD, ...(d.hud ?? {}), ...patch } }));

  const setMixer = (patch: Partial<AudioMixerSettings>) =>
    p.onUpdateDoc((d) => ({ ...d, audioMixer: { ...DEFAULT_AUDIO_MIXER, ...(d.audioMixer ?? {}), ...patch } }));

  const addEvent = () =>
    p.onUpdateDoc((d) => ({ ...d, events: [...(d.events ?? []), createEmptyEventRule()] }));

  const updateEvent = (id: string, patch: Partial<GameEventRule>) =>
    p.onUpdateDoc((d) => ({ ...d, events: (d.events ?? []).map((ev) => (ev.id === id ? { ...ev, ...patch } : ev)) }));

  const removeEvent = (id: string) =>
    p.onUpdateDoc((d) => ({ ...d, events: (d.events ?? []).filter((ev) => ev.id !== id) }));

  const tabs: { id: GameTab; label: string; icon: typeof Gamepad2 }[] = [
    { id: 'hud', label: 'HUD', icon: Gamepad2 },
    { id: 'events', label: 'Eventos', icon: Zap },
    { id: 'scenes', label: 'Escenas', icon: Layers },
    { id: 'audio', label: 'Audio', icon: Volume2 },
    { id: 'prefabs', label: 'Prefabs', icon: Box },
    { id: 'profiler', label: 'Profiler', icon: Activity },
  ];

  const currentQuality: QualityPresetId = p.doc.render?.qualityPreset ?? 'medium';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-line p-2">
        <div className="grid grid-cols-3 gap-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cx(
                  'flex h-7 items-center justify-center gap-1 rounded-md px-1.5 text-[10px] font-semibold transition-colors',
                  tab === t.id ? 'bg-violet-600 text-white shadow-glow' : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-slate-100',
                )}
              >
                <Icon size={11} />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {tab === 'hud' && (
          <>
            <SectionHeader>HUD y Menús (ocultos por defecto)</SectionHeader>
            <div className="space-y-2 rounded-lg border border-line bg-ink-900/60 p-2.5">
              <ToggleRow checked={hud.enabled} onChange={(v) => setHud({ enabled: v })} label="Activar HUD en Play Mode" />
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Título del juego</span>
                <input
                  value={hud.title}
                  onChange={(e) => setHud({ title: e.target.value })}
                  className="h-7 w-full rounded border border-line bg-ink-925 px-2 text-[11px] text-white outline-none focus:border-violet-500"
                />
              </label>
              <ToggleRow checked={hud.startMenuEnabled} onChange={(v) => setHud({ startMenuEnabled: v })} label="Menú de inicio al pulsar Play" />
              <ToggleRow checked={hud.showScore} onChange={(v) => setHud({ showScore: v, enabled: v ? true : hud.enabled })} label="Contador de puntuación" />
              <ToggleRow checked={hud.showInventory} onChange={(v) => setHud({ showInventory: v, enabled: v ? true : hud.enabled })} label="Inventario rápido" />
              <ToggleRow checked={hud.showActionButtons === true} onChange={(v) => setHud({ showActionButtons: v })} label="Botones Atacar / Agarrar en pantalla" />
              <ToggleRow checked={hud.showControlsHint === true} onChange={(v) => setHud({ showControlsHint: v })} label="Barra superior de aviso de teclas" />
              <ToggleRow checked={hud.showCrosshair !== false} onChange={(v) => setHud({ showCrosshair: v })} label="Mira central (crosshair)" />
              <Slider label="Meta de victoria (pts)" value={hud.victoryScore} min={10} max={1000} step={10} onChange={(v) => setHud({ victoryScore: v })} />
            </div>

            <SectionHeader>Controles de ratón (PC)</SectionHeader>
            <div className="space-y-2 rounded-lg border border-line bg-ink-900/60 p-2.5">
              <ToggleRow checked={hud.mouseLeftAttack !== false} onChange={(v) => setHud({ mouseLeftAttack: v })} label="Clic izquierdo = Golpear / Atacar" />
              <ToggleRow checked={hud.mouseRightGrabHold !== false} onChange={(v) => setHud({ mouseRightGrabHold: v })} label="Mantener clic derecho = Agarrar" />
              <ToggleRow checked={hud.doubleClickThrow !== false} onChange={(v) => setHud({ doubleClickThrow: v })} label="Doble clic rápido = Agarrar y lanzar" />
            </div>

            <SectionHeader>Personalización visual de botones</SectionHeader>
            <div className="space-y-2 rounded-lg border border-line bg-ink-900/60 p-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-slate-400">Texto Atacar</span>
                  <input value={hud.attackLabel ?? 'Atacar'} onChange={(e) => setHud({ attackLabel: e.target.value })}
                    className="h-6 w-full rounded border border-line bg-ink-925 px-1.5 text-[10.5px] text-white outline-none" />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[9.5px] text-slate-400">Texto Agarrar</span>
                  <input value={hud.grabLabel ?? 'Agarrar'} onChange={(e) => setHud({ grabLabel: e.target.value })}
                    className="h-6 w-full rounded border border-line bg-ink-925 px-1.5 text-[10.5px] text-white outline-none" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                  Color Atacar
                  <input type="color" value={hud.attackColor ?? '#ea580c'} onChange={(e) => setHud({ attackColor: e.target.value })} className="h-6 w-8 rounded border border-line bg-ink-925" />
                </label>
                <label className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                  Color Agarrar
                  <input type="color" value={hud.grabColor ?? '#0891b2'} onChange={(e) => setHud({ grabColor: e.target.value })} className="h-6 w-8 rounded border border-line bg-ink-925" />
                </label>
              </div>
              <Slider label="Escala botones" value={hud.buttonScale ?? 1} min={0.6} max={2.0} step={0.05} onChange={(v) => setHud({ buttonScale: v })} />
            </div>

            <SectionHeader>Código funcional de HUD / Controles (JS)</SectionHeader>
            <textarea
              value={hud.customHudCode ?? ''}
              onChange={(e) => setHud({ customHudCode: e.target.value })}
              spellCheck={false}
              rows={5}
              placeholder={'// event: "attack" | "grab" | "release"\n// ctx: { event, node, log, addScore, addHp }\nif (event === "attack" && node) log("Golpeaste " + node.name);'}
              aria-label="Código funcional del HUD"
              className="w-full resize-y rounded-lg border border-line bg-ink-925 p-2 font-mono text-[10px] leading-relaxed text-emerald-200 outline-none placeholder:text-slate-600 focus:border-violet-500"
            />

            <SectionHeader>Partida del jugador (Save / Load)</SectionHeader>
            <div className="flex gap-1.5">
              {p.onSavePlayerProgress && (
                <Button variant="outline" size="sm" className="flex-1" onClick={p.onSavePlayerProgress}>
                  <Save size={12} /> Guardar partida
                </Button>
              )}
              {p.onResetPlayerProgress && (
                <Button variant="ghost" size="sm" className="text-amber-300" onClick={p.onResetPlayerProgress}>
                  Reiniciar
                </Button>
              )}
            </div>
            <p className="text-[10px] leading-relaxed text-slate-500">
              Separado del borrador del editor: guarda vida, estamina, puntuación, inventario y posición en Play Mode.
            </p>
          </>
        )}

        {tab === 'events' && (
          <>
            <div className="flex items-center justify-between">
              <SectionHeader>Eventos / Triggers</SectionHeader>
              <Button variant="primary" size="sm" onClick={addEvent}><Plus size={12} /> Regla</Button>
            </div>
            {events.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line p-3 text-[10.5px] leading-relaxed text-slate-500">
                Crea reglas visuales sin código: «Cuando el jugador entra / toca / ataca → sumar puntos, quitar vida, reproducir sonido, mostrar diálogo o cambiar escena».
              </p>
            ) : (
              <div className="space-y-2">
                {events.map((ev) => (
                  <div key={ev.id} className="space-y-2 rounded-lg border border-line bg-ink-900/70 p-2.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={ev.name}
                        onChange={(e) => updateEvent(ev.id, { name: e.target.value })}
                        className="h-6 min-w-0 flex-1 rounded border border-line bg-ink-925 px-2 text-[11px] font-semibold text-white outline-none focus:border-violet-500"
                      />
                      <Toggle checked={ev.enabled} onChange={(v) => updateEvent(ev.id, { enabled: v })} ariaLabel="Activar evento" />
                      <button type="button" onClick={() => removeEvent(ev.id)} className="grid h-6 w-6 place-items-center rounded text-red-300 hover:bg-red-500/15">
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5">
                        <span className="text-[9px] uppercase text-slate-500">Disparador</span>
                        <select
                          value={ev.trigger}
                          onChange={(e) => updateEvent(ev.id, { trigger: e.target.value as EventTriggerType })}
                          className="h-6 w-full rounded border border-line bg-ink-925 px-1.5 text-[10px] text-slate-200 outline-none"
                        >
                          {TRIGGERS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[9px] uppercase text-slate-500">Nodo origen</span>
                        <select
                          value={ev.sourceNodeId ?? ''}
                          onChange={(e) => updateEvent(ev.id, { sourceNodeId: e.target.value || undefined })}
                          className="h-6 w-full rounded border border-line bg-ink-925 px-1.5 text-[10px] text-slate-200 outline-none"
                        >
                          <option value="">(Cualquiera)</option>
                          {p.doc.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5">
                        <span className="text-[9px] uppercase text-slate-500">Acción</span>
                        <select
                          value={ev.action}
                          onChange={(e) => updateEvent(ev.id, { action: e.target.value as EventActionType })}
                          className="h-6 w-full rounded border border-line bg-ink-925 px-1.5 text-[10px] text-slate-200 outline-none"
                        >
                          {ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[9px] uppercase text-slate-500">Valor / texto</span>
                        <input
                          value={ev.value ?? ''}
                          onChange={(e) => updateEvent(ev.id, { value: e.target.value })}
                          placeholder="ej: 10 o ¡Hola!"
                          className="h-6 w-full rounded border border-line bg-ink-925 px-1.5 text-[10px] text-slate-200 outline-none"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Slider label="Radio (m)" value={ev.radius} min={0.5} max={15} step={0.5} onChange={(v) => updateEvent(ev.id, { radius: v })} />
                      <Slider label="Cantidad" value={ev.amount ?? 10} min={1} max={100} step={1} onChange={(v) => updateEvent(ev.id, { amount: v })} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'scenes' && (
          <>
            <SectionHeader>Multi-escena del proyecto</SectionHeader>
            <div className="flex gap-1.5">
              <input
                value={newSceneName}
                onChange={(e) => setNewSceneName(e.target.value)}
                placeholder="Nivel_2, Menu…"
                className="h-7 min-w-0 flex-1 rounded border border-line bg-ink-925 px-2 text-[11px] text-white outline-none focus:border-violet-500"
              />
              <Button variant="primary" size="sm" onClick={() => { if (newSceneName.trim()) { p.onCreateScene(newSceneName.trim()); setNewSceneName(`Nivel_${scenes.length + 2}`); } }}>
                <Plus size={12} /> Crear
              </Button>
            </div>
            <div className="space-y-1.5">
              {scenes.map((s) => {
                const active = s.id === activeSceneId;
                return (
                  <div key={s.id} className={cx('flex items-center gap-2 rounded-lg border px-2.5 py-2',
                    active ? 'border-violet-500/70 bg-violet-600/15' : 'border-line bg-ink-900/60')}>
                    <button type="button" onClick={() => p.onSwitchScene(s.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-[11px] font-semibold text-slate-100">{s.name}</span>
                      <span className="font-mono text-[9.5px] text-slate-500">{s.nodes.length} nodo(s) · {s.keyframes.length} kf</span>
                    </button>
                    {active && <span className="rounded bg-violet-600 px-1.5 py-0.5 text-[9px] font-bold text-white">ACTIVA</span>}
                    {scenes.length > 1 && (
                      <button type="button" onClick={() => p.onDeleteScene(s.id)} className="grid h-6 w-6 place-items-center rounded text-red-300 hover:bg-red-500/15">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'audio' && (
          <>
            <SectionHeader>Mezclador global (Web Audio 3D)</SectionHeader>
            <div className="space-y-2 rounded-lg border border-line bg-ink-900/60 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-semibold text-slate-300">Silenciar todo</span>
                <button
                  type="button"
                  onClick={() => setMixer({ muted: !mixer.muted })}
                  className={cx('inline-flex h-6 items-center gap-1 rounded px-2 text-[10px] font-semibold',
                    mixer.muted ? 'bg-red-500/20 text-red-200' : 'bg-white/[0.06] text-slate-300')}
                >
                  {mixer.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                  {mixer.muted ? 'Silenciado' : 'Activo'}
                </button>
              </div>
              <Slider label="Master" value={mixer.master} min={0} max={1.2} step={0.05} onChange={(v) => setMixer({ master: v })} />
              <Slider label="Música" value={mixer.music} min={0} max={1.2} step={0.05} onChange={(v) => setMixer({ music: v })} />
              <Slider label="SFX (Ataque / Pasos)" value={mixer.sfx} min={0} max={1.2} step={0.05} onChange={(v) => setMixer({ sfx: v })} />
              <Slider label="Ambiente (Viento / Agua)" value={mixer.ambient} min={0} max={1.2} step={0.05} onChange={(v) => setMixer({ ambient: v })} />
            </div>

            <SectionHeader>Pistas de audio importadas ({audioResources.length})</SectionHeader>
            {audioResources.length === 0 ? (
              <p className="text-[10px] leading-relaxed text-slate-500">
                Importa archivos <span className="font-mono text-slate-300">.mp3 / .ogg / .wav</span> desde el panel Recursos → Audio.
              </p>
            ) : (
              <div className="space-y-1.5">
                {audioResources.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-lg border border-line bg-ink-900/60 px-2.5 py-1.5">
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-medium text-slate-200">{r.name}</p>
                      <p className="font-mono text-[9px] text-slate-500">{r.ext} · {formatBytes(r.bytes)}</p>
                    </div>
                    <Button variant="subtle" size="sm" onClick={() => p.onTestSound(r.id)}>Probar</Button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'prefabs' && (
          <>
            <SectionHeader>Prefabs reutilizables</SectionHeader>
            <Button variant="primary" size="sm" className="w-full" disabled={!selectedNode} onClick={p.onCreatePrefabFromSelected}>
              <Plus size={12} /> Guardar «{selectedNode?.name ?? 'selección'}» como Prefab
            </Button>
            {selectedNode?.prefabId && (
              <Button variant="outline" size="sm" className="w-full" onClick={p.onSyncPrefabFromSelected}>
                <RefreshCw size={12} /> Sincronizar cambios en todas las instancias
              </Button>
            )}
            <div className="space-y-1.5">
              {prefabs.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line p-3 text-[10.5px] text-slate-500">
                  Selecciona cualquier objeto (con sus físicas, materiales, script o partículas) y guárdalo como plantilla reutilizable.
                </p>
              ) : prefabs.map((pf) => (
                <div key={pf.id} className="flex items-center gap-1.5 rounded-lg border border-line bg-ink-900/70 px-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold text-slate-100">{pf.name}</p>
                    <p className="font-mono text-[9px] text-slate-500">{pf.nodes.length} nodo(s)</p>
                  </div>
                  <Button variant="subtle" size="sm" onClick={() => p.onInstantiatePrefab(pf.id)}><Copy size={11} /> Usar</Button>
                  <button type="button" onClick={() => p.onDeletePrefab(pf.id)} className="grid h-6 w-6 place-items-center rounded text-red-300 hover:bg-red-500/15">
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'profiler' && (
          <>
            <SectionHeader>Calidad global y post-procesado</SectionHeader>
            <div className="grid grid-cols-4 gap-1">
              {(['low', 'medium', 'high', 'ultra'] as QualityPresetId[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => p.onApplyQualityPreset(q)}
                  className={cx(
                    'h-7 rounded-md text-[10px] font-bold uppercase transition-colors',
                    currentQuality === q ? 'bg-violet-600 text-white shadow-glow' : 'border border-line bg-ink-900 text-slate-400 hover:text-white',
                  )}
                >
                  {q === 'low' ? 'Bajo' : q === 'medium' ? 'Medio' : q === 'high' ? 'Alto' : 'Ultra'}
                </button>
              ))}
            </div>
            <p className="text-[9.5px] text-slate-500">
              Escala: {(QUALITY_PRESET_SETTINGS[currentQuality].renderScale ?? 1).toFixed(2)}× · Bloom: {QUALITY_PRESET_SETTINGS[currentQuality].bloomEnabled ? 'Sí' : 'No'} · Sombras: {QUALITY_PRESET_SETTINGS[currentQuality].shadows ? 'Sí' : 'No'}
            </p>
            <div className="space-y-1.5 rounded-lg border border-line bg-ink-900/60 p-2.5">
              <ToggleRow checked={p.doc.render?.bloomEnabled === true} onChange={(v) => p.onUpdateRender({ bloomEnabled: v })} label="Bloom selectivo" />
              <Slider label="Fuerza Bloom" value={p.doc.render?.bloomStrength ?? 0.25} min={0} max={1.5} step={0.05} onChange={(v) => p.onUpdateRender({ bloomStrength: v })} />
              <ToggleRow checked={p.doc.render?.vignetteEnabled === true} onChange={(v) => p.onUpdateRender({ vignetteEnabled: v })} label="Viñeta cinematográfica" />
              <Slider label="Contraste" value={p.doc.render?.contrast ?? 1} min={0.6} max={1.6} step={0.05} onChange={(v) => p.onUpdateRender({ contrast: v })} />
              <Slider label="Saturación" value={p.doc.render?.saturation ?? 1} min={0} max={1.8} step={0.05} onChange={(v) => p.onUpdateRender({ saturation: v })} />
              <Slider label="Calidez (atardecer)" value={p.doc.render?.warmth ?? 0} min={-0.6} max={0.8} step={0.05} onChange={(v) => p.onUpdateRender({ warmth: v })} />
            </div>

            <SectionHeader>Presupuesto de rendimiento</SectionHeader>
            <div className={cx('rounded-lg border p-2.5 text-[10.5px]',
              report.budgetStatus === 'ok' ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                : report.budgetStatus === 'warn' ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                  : 'border-red-500/40 bg-red-950/30 text-red-200')}>
              <div className="flex items-center gap-1.5 font-bold">
                <Sparkles size={12} />
                {report.budgetStatus === 'ok' ? 'Óptimo (30+ FPS PC oficina / 60 móvil)'
                  : report.budgetStatus === 'warn' ? 'Carga media (vigilar sombras/pasto)'
                    : 'Por encima del presupuesto recomendado'}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-[10px] text-slate-200">
                <span>Nodos: {report.nodes}</span>
                <span>Mallas: {report.meshes}</span>
                <span>Rapier activos: {report.physicsBodies}</span>
                <span>Pasto: {report.grassPatches}</span>
                <span>Emisores VFX: {report.particles}</span>
                <span>Audio 3D: {report.audioSources}</span>
                <span>Geo est.: {formatBytes(report.estGeometryBytes)}</span>
                <span>Recursos: {formatBytes(report.estResourceBytes)}</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
