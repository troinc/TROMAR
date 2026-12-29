import { useEffect, useRef, useState } from 'react';
import {
  Blocks, Brush, CloudSun, Download, Eraser, Eye, EyeOff, FolderUp, Globe2, Layers, MousePointerClick, Palette, Plus, Trash2, Upload, Users, Wrench, X,
} from 'lucide-react';
import type { CloudPresetId, MaterialDef, ProjectDoc, RenderSettings, SceneNode, SkyPresetId, ToolboxBrushMode, WorldSettings } from '../types';
import { CLOUD_PRESETS, SKY_PRESETS, type WorldPresetId } from '../engine/world';
import { TOOLBOX_ITEMS, type ToolboxItemDef } from '../engine/toolbox';
import {
  COMMUNITY_CATEGORIES, deleteCommunityItem, listCommunityItems, saveCommunityItem, type CommunityCategory, type CommunityItem,
} from '../engine/community';
import { downloadBytes, formatBytes, mimeForExt, textToBytes } from '../engine/assets';
import { Button, cx, Panel, Section, Slider, Toggle } from './ui';

interface Props {
  doc: ProjectDoc;
  selectedNode: SceneNode | null;
  world: WorldSettings;
  render: RenderSettings;
  activeMaterial: MaterialDef | null;
  activeItemId: string | null;
  onSelectItem: (id: string | null) => void;
  brushMode: ToolboxBrushMode;
  onBrushMode: (m: ToolboxBrushMode) => void;
  scatterRadius: number;
  onScatterRadius: (r: number) => void;
  scatterDensity: number;
  onScatterDensity: (d: number) => void;
  onQuickPlaceCenter: (item: ToolboxItemDef) => void;
  onToggleBiome: (nodeId: string, enabled: boolean) => void;
  onApplySky: (id: SkyPresetId) => void;
  onApplyClouds: (id: CloudPresetId) => void;
  onApplyWorldPreset: (id: WorldPresetId) => void;
  onUpdateWorld: (patch: Partial<WorldSettings>) => void;
  onUpdateRender: (patch: Partial<RenderSettings>) => void;
  onUseCommunityItem: (item: CommunityItem) => void;
  onImportToProject: () => void;
  onOpenWorld: () => void;
  onClose?: () => void;
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="truncate text-[10.5px] text-slate-400">{label}</span>
      <span className="flex items-center gap-1.5">
        <span className="font-mono text-[9.5px] text-slate-500">{value.toUpperCase()}</span>
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
          className="h-5 w-7 cursor-pointer rounded border border-line bg-ink-925 p-0.5" />
      </span>
    </label>
  );
}

/**
 * «Modelos de comunidad»: biblioteca donde las personas suben, editan, comparten y usan
 * sus propios modelos, herramientas, atmósferas, escenarios, bloques y materiales.
 * Los presets por defecto de la IA permanecen ocultos por defecto en un apartado colapsable.
 */
export default function ToolboxPanel(p: Props) {
  const [cat, setCat] = useState<CommunityCategory>('modelos');
  const [communityItems, setCommunityItems] = useState<CommunityItem[]>([]);
  const [showDefaults, setShowDefaults] = useState(false);
  const [author, setAuthor] = useState('Comunidad');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const reload = async () => setCommunityItems(await listCommunityItems());
  useEffect(() => { void reload(); }, []);

  const catDef = COMMUNITY_CATEGORIES.find((c) => c.id === cat) ?? COMMUNITY_CATEGORIES[0];
  const filteredCommunity = communityItems.filter((it) => it.category === cat);

  const handleUploadFile = async (files: File[]) => {
    for (const file of files) {
      const ext = (file.name.split('.').pop() ?? '').toLowerCase();
      const data = new Uint8Array(await file.arrayBuffer());
      let payload: CommunityItem['payload'] | undefined;
      if (ext === 'json') {
        try {
          const parsed = JSON.parse(new TextDecoder().decode(data)) as Record<string, unknown>;
          if (parsed.world || parsed.render) payload = { world: parsed.world as WorldSettings, render: parsed.render as RenderSettings };
          else if (parsed.color && typeof parsed.roughness === 'number') payload = { material: parsed as unknown as MaterialDef };
        } catch { /* almacenar como binario */ }
      } else if (ext === 'js' || ext === 'txt') {
        payload = { scriptCode: new TextDecoder().decode(data) };
      }
      await saveCommunityItem({
        name: file.name.replace(/\.[^.]+$/, '') || file.name,
        category: cat,
        author: author.trim() || 'Comunidad',
        desc: `Subido como .${ext || 'bin'}`,
        ext,
        mime: mimeForExt(ext),
        bytes: data.byteLength,
        data,
        payload,
      });
    }
    await reload();
  };

  const publishCurrentAtmosphere = async () => {
    const json = JSON.stringify({ world: p.world, render: p.render }, null, 2);
    const bytes = textToBytes(json);
    await saveCommunityItem({
      name: `Atmósfera_${p.world.skyPreset}`,
      category: 'atmosfera',
      author: author.trim() || 'Comunidad',
      desc: 'Cielo, sol, nubes, niebla y render guardados desde tu proyecto.',
      ext: 'json',
      mime: 'application/json',
      bytes: bytes.byteLength,
      data: bytes,
      payload: { world: p.world, render: p.render },
    });
    await reload();
  };

  const publishCurrentMaterial = async () => {
    if (!p.activeMaterial) return;
    const json = JSON.stringify(p.activeMaterial, null, 2);
    const bytes = textToBytes(json);
    await saveCommunityItem({
      name: p.activeMaterial.name,
      category: 'materiales',
      author: author.trim() || 'Comunidad',
      desc: `PBR · metal ${p.activeMaterial.metalness.toFixed(2)} · rugosidad ${p.activeMaterial.roughness.toFixed(2)}`,
      ext: 'json',
      mime: 'application/json',
      bytes: bytes.byteLength,
      data: bytes,
      payload: { material: p.activeMaterial },
    });
    await reload();
  };

  const publishCurrentScript = async () => {
    const code = p.selectedNode?.scriptCode?.trim();
    if (!code) return;
    const bytes = textToBytes(code);
    await saveCommunityItem({
      name: `Script_${p.selectedNode!.name}`,
      category: 'herramientas',
      author: author.trim() || 'Comunidad',
      desc: 'Script / herramienta subida desde un objeto de la escena.',
      ext: 'js',
      mime: 'text/javascript',
      bytes: bytes.byteLength,
      data: bytes,
      payload: { scriptCode: code },
    });
    await reload();
  };

  const exportCommunityItem = (it: CommunityItem) => {
    if (it.data) {
      downloadBytes(`${it.name}.${it.ext || 'bin'}`, it.data, it.mime || 'application/octet-stream');
    } else if (it.payload) {
      downloadBytes(`${it.name}.json`, textToBytes(JSON.stringify(it.payload, null, 2)), 'application/json');
    }
  };

  const catIcon = (c: CommunityCategory) => {
    if (c === 'modelos') return <Layers size={11} />;
    if (c === 'herramientas') return <Wrench size={11} />;
    if (c === 'atmosfera') return <CloudSun size={11} />;
    if (c === 'escenarios') return <Globe2 size={11} />;
    if (c === 'bloques') return <Blocks size={11} />;
    return <Palette size={11} />;
  };

  const defaultItemsForCat = TOOLBOX_ITEMS.filter((it) => {
    if (cat === 'bloques') return it.category === 'bloques';
    if (cat === 'escenarios') return it.category === 'terreno';
    if (cat === 'herramientas') return it.category === 'juego';
    if (cat === 'modelos') return it.category === 'naturaleza';
    return false;
  });

  const activeItem = TOOLBOX_ITEMS.find((it) => it.id === p.activeItemId) ?? null;

  return (
    <Panel
      title="Modelos de comunidad"
      icon={<Users size={14} />}
      className="flex-1"
      bodyClassName="flex flex-col"
      actions={p.onClose ? (
        <button type="button" onClick={p.onClose} aria-label="Cerrar Modelos de comunidad"
          className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white/[0.07] hover:text-white">
          <X size={14} />
        </button>
      ) : undefined}
    >
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {/* Categorías: Modelos, Herramientas, Atmósfera, Escenarios, Bloques, Materiales */}
        <div className="grid grid-cols-3 gap-1">
          {COMMUNITY_CATEGORIES.map((c) => {
            const count = communityItems.filter((it) => it.category === c.id).length;
            return (
              <button key={c.id} type="button" onClick={() => setCat(c.id)}
                className={cx('inline-flex h-8 items-center justify-center gap-1 rounded-md border px-1.5 text-[10px] font-semibold transition-colors',
                  cat === c.id ? 'border-violet-400 bg-violet-600 text-white shadow-glow' : 'border-line bg-ink-850 text-slate-300 hover:border-line-strong')}>
                {catIcon(c.id)}
                <span className="truncate">{c.label}</span>
                {count > 0 && <span className="font-mono text-[8.5px] opacity-80">{count}</span>}
              </button>
            );
          })}
        </div>

        {/* Subir / compartir a Modelos de comunidad */}
        <div className="space-y-1.5 rounded-lg border border-violet-500/35 bg-violet-600/[0.07] p-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold text-violet-200">Autor</span>
            <input value={author} onChange={(e) => setAuthor(e.target.value)} aria-label="Autor"
              className="h-6 min-w-0 flex-1 rounded border border-line bg-ink-925 px-2 text-[10.5px] text-white outline-none focus:border-violet-500" />
          </div>
          <div className="flex gap-1.5">
            <Button variant="primary" size="sm" className="flex-1" onClick={() => fileRef.current?.click()}>
              <FolderUp size={12} /> Subir {catDef.label.toLowerCase()}
            </Button>
            <Button variant="subtle" size="sm" onClick={p.onImportToProject} title="Importar directo a la escena actual">
              <Upload size={12} /> Escena
            </Button>
          </div>
          {cat === 'atmosfera' && (
            <Button variant="outline" size="sm" className="w-full" onClick={() => void publishCurrentAtmosphere()}>
              <Plus size={12} /> Guardar atmósfera actual en comunidad
            </Button>
          )}
          {cat === 'materiales' && (
            <Button variant="outline" size="sm" className="w-full" disabled={!p.activeMaterial} onClick={() => void publishCurrentMaterial()}>
              <Plus size={12} /> Subir material activo ({p.activeMaterial?.name ?? '—'})
            </Button>
          )}
          {cat === 'herramientas' && (
            <Button variant="outline" size="sm" className="w-full" disabled={!p.selectedNode?.scriptCode?.trim()} onClick={() => void publishCurrentScript()}>
              <Plus size={12} /> Subir script del objeto seleccionado
            </Button>
          )}
          <input ref={fileRef} type="file" multiple accept={catDef.accept} className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) void handleUploadFile(files);
            }} />
        </div>

        {/* Contenido subido por usuarios / comunidad */}
        <Section title={`${catDef.label} de la comunidad (${filteredCommunity.length})`} icon={<Users size={13} />}>
          {filteredCommunity.length === 0 ? (
            <p className="py-3 text-center text-[10.5px] leading-relaxed text-slate-500">
              Aún no hay {catDef.label.toLowerCase()} subidos. Usa «Subir {catDef.label.toLowerCase()}» arriba para añadir archivos propios o compartir presets.
            </p>
          ) : (
            <div className="space-y-1.5">
              {filteredCommunity.map((it) => (
                <div key={it.id} className="rounded-lg border border-line bg-ink-925 p-2">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-semibold text-white">{it.name}</div>
                      <div className="mt-0.5 truncate font-mono text-[9px] text-slate-500">
                        por {it.author} · .{it.ext || 'json'} · {formatBytes(it.bytes)}
                      </div>
                      {it.desc && <p className="mt-0.5 text-[9.5px] text-slate-400">{it.desc}</p>}
                    </div>
                  </div>
                  <div className="mt-1.5 flex gap-1">
                    <Button variant="primary" size="sm" className="flex-1" onClick={() => p.onUseCommunityItem(it)}>
                      Usar en proyecto
                    </Button>
                    <button type="button" onClick={() => exportCommunityItem(it)} title="Descargar archivo para compartir"
                      className="grid h-7 w-7 place-items-center rounded-md border border-line bg-ink-850 text-slate-300 hover:border-line-strong hover:text-white">
                      <Download size={12} />
                    </button>
                    <button type="button" onClick={() => void deleteCommunityItem(it.id).then(reload)} title="Eliminar"
                      className="grid h-7 w-7 place-items-center rounded-md border border-line bg-ink-850 text-slate-400 hover:border-red-500/40 hover:text-red-300">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>

        {/* Editor editable de atmósfera directamente en la pestaña Atmósfera */}
        {cat === 'atmosfera' && (
          <Section title="Editar atmósfera y render" icon={<CloudSun size={13} />}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Domo de cielo activo</span>
              <Toggle
                checked={p.world.skyPreset !== 'studio'}
                onChange={(on) => onToggleSkyDome(on, p.world, p.onApplySky, p.onUpdateWorld)}
                ariaLabel="Activar domo de cielo"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {SKY_PRESETS.filter((s) => s.id !== 'studio').map((s) => (
                <button key={s.id} type="button" onClick={() => p.onApplySky(s.id)}
                  className={cx('rounded border px-1.5 py-0.5 text-[9.5px] font-medium',
                    p.world.skyPreset === s.id ? 'border-violet-400 bg-violet-600/20 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                  {s.label}
                </button>
              ))}
            </div>
            <ColorRow label="Cenit" value={p.world.skyTop} onChange={(skyTop) => p.onUpdateWorld({ skyTop, skyPreset: p.world.skyPreset === 'studio' ? 'clear' : p.world.skyPreset })} />
            <ColorRow label="Horizonte" value={p.world.skyHorizon} onChange={(skyHorizon) => p.onUpdateWorld({ skyHorizon, skyPreset: p.world.skyPreset === 'studio' ? 'clear' : p.world.skyPreset })} />
            <ColorRow label="Suelo lejano" value={p.world.skyBottom} onChange={(skyBottom) => p.onUpdateWorld({ skyBottom })} />
            <Slider label="Bruma" value={p.world.horizonHaze} min={0} max={1} step={0.02} onChange={(horizonHaze) => p.onUpdateWorld({ horizonHaze })} format={(n) => `${Math.round(n * 100)}%`} />
            <Slider label="Estrellas" value={p.world.stars} min={0} max={1} step={0.02} onChange={(stars) => p.onUpdateWorld({ stars })} format={(n) => `${Math.round(n * 100)}%`} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Sol</span>
              <Toggle checked={p.world.sunEnabled} onChange={(sunEnabled) => p.onUpdateWorld({ sunEnabled, skyPreset: p.world.skyPreset === 'studio' ? 'clear' : p.world.skyPreset })} ariaLabel="Sol" />
            </div>
            {p.world.sunEnabled && (
              <>
                <Slider label="Altura sol" value={p.world.sunElevation} min={-8} max={90} step={1} onChange={(sunElevation) => p.onUpdateWorld({ sunElevation })} format={(n) => `${Math.round(n)}°`} />
                <Slider label="Azimut" value={p.world.sunAzimuth} min={-180} max={180} step={1} onChange={(sunAzimuth) => p.onUpdateWorld({ sunAzimuth })} format={(n) => `${Math.round(n)}°`} />
                <Slider label="Intensidad" value={p.world.sunIntensity} min={0} max={6} step={0.05} onChange={(sunIntensity) => p.onUpdateWorld({ sunIntensity })} />
                <ColorRow label="Color sol" value={p.world.sunColor} onChange={(sunColor) => p.onUpdateWorld({ sunColor })} />
              </>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Nubes</span>
              <Toggle checked={p.world.cloudsEnabled} onChange={(cloudsEnabled) => p.onUpdateWorld({ cloudsEnabled, skyPreset: p.world.skyPreset === 'studio' ? 'clear' : p.world.skyPreset })} ariaLabel="Nubes" />
            </div>
            {p.world.cloudsEnabled && (
              <>
                <div className="flex flex-wrap gap-1">
                  {CLOUD_PRESETS.map((c) => (
                    <button key={c.id} type="button" onClick={() => p.onApplyClouds(c.id)}
                      className="rounded border border-line bg-ink-925 px-1.5 py-0.5 text-[9.5px] text-slate-300 hover:border-violet-400">
                      {c.label}
                    </button>
                  ))}
                </div>
                <Slider label="Cobertura" value={p.world.cloudCoverage} min={0} max={1} step={0.02} onChange={(cloudCoverage) => p.onUpdateWorld({ cloudCoverage })} />
                <Slider label="Densidad" value={p.world.cloudDensity} min={0} max={1} step={0.02} onChange={(cloudDensity) => p.onUpdateWorld({ cloudDensity })} />
                <Slider label="Velocidad" value={p.world.cloudSpeed} min={0} max={1.5} step={0.02} onChange={(cloudSpeed) => p.onUpdateWorld({ cloudSpeed })} />
              </>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-300">Niebla</span>
              <Toggle checked={p.render.fogEnabled} onChange={(fogEnabled) => p.onUpdateRender({ fogEnabled })} ariaLabel="Niebla" />
            </div>
            {p.render.fogEnabled && (
              <>
                <ColorRow label="Color niebla" value={p.render.fogColor} onChange={(fogColor) => p.onUpdateRender({ fogColor })} />
                <Slider label="Inicio" value={p.render.fogNear} min={2} max={120} step={1} onChange={(fogNear) => p.onUpdateRender({ fogNear })} format={(n) => `${Math.round(n)} m`} />
                <Slider label="Fin" value={p.render.fogFar} min={p.render.fogNear + 2} max={400} step={2} onChange={(fogFar) => p.onUpdateRender({ fogFar })} format={(n) => `${Math.round(n)} m`} />
              </>
            )}
            <Slider label="Exposición" value={p.render.exposure} min={0.2} max={2.5} step={0.05} onChange={(exposure) => p.onUpdateRender({ exposure })} />
            <Button variant="subtle" size="sm" className="w-full" onClick={p.onOpenWorld}>
              <Globe2 size={12} /> Abrir panel completo de Atmósfera y Render
            </Button>
          </Section>
        )}

        {/* Presets por defecto de la IA — OCULTOS por defecto */}
        <div className="overflow-hidden rounded-lg border border-dashed border-line bg-ink-900/50">
          <button
            type="button"
            onClick={() => setShowDefaults((v) => !v)}
            className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[10.5px] font-medium text-slate-400 hover:text-slate-200"
          >
            {showDefaults ? <EyeOff size={12} /> : <Eye size={12} />}
            <span className="flex-1">Presets base de IA (ocultos)</span>
            <span className="font-mono text-[9px] text-slate-500">{showDefaults ? 'Ocultar' : 'Mostrar'}</span>
          </button>
          {showDefaults && (
            <div className="space-y-2 border-t border-line/70 p-2.5">
              <div className="grid grid-cols-3 gap-1">
                {([
                  ['place', 'Colocar', MousePointerClick],
                  ['scatter', 'Scatter', Brush],
                  ['erase', 'Borrar', Eraser],
                ] as const).map(([mode, label, Icon]) => (
                  <button key={mode} type="button" onClick={() => p.onBrushMode(mode)}
                    className={cx('inline-flex h-7 items-center justify-center gap-1 rounded border text-[10px] font-semibold',
                      p.brushMode === mode ? 'border-violet-400 bg-violet-600 text-white' : 'border-line bg-ink-925 text-slate-300')}>
                    <Icon size={11} /> {label}
                  </button>
                ))}
              </div>
              {p.brushMode !== 'place' && (
                <Slider label="Radio" value={p.scatterRadius} min={1} max={18} step={0.5} onChange={p.onScatterRadius} format={(n) => `${n.toFixed(1)} m`} />
              )}
              {p.brushMode === 'scatter' && (
                <Slider label="Densidad" value={p.scatterDensity} min={1} max={8} step={1} onChange={(v) => p.onScatterDensity(Math.round(v))} format={(n) => `${Math.round(n)}/clic`} />
              )}
              {activeItem && (
                <p className="font-mono text-[9.5px] text-emerald-300">Activo: {activeItem.label} (clic en el 3D)</p>
              )}
              {defaultItemsForCat.length > 0 ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {defaultItemsForCat.map((item) => (
                    <div key={item.id} className={cx('rounded border p-1.5', p.activeItemId === item.id ? 'border-violet-400 bg-violet-600/15' : 'border-line bg-ink-850')}>
                      <button type="button" onClick={() => p.onSelectItem(p.activeItemId === item.id ? null : item.id)} className="flex w-full items-center gap-1.5 text-left">
                        <span className="h-4 w-4 shrink-0 rounded border border-white/15" style={{ background: item.color }} />
                        <span className="truncate text-[10px] font-semibold text-slate-200">{item.label}</span>
                      </button>
                      <button type="button" onClick={() => p.onQuickPlaceCenter(item)}
                        className="mt-1 h-5 w-full rounded bg-ink-925 text-[9.5px] font-medium text-violet-200 hover:bg-violet-600 hover:text-white">
                        + Añadir
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-slate-500">Sin presets base en esta categoría. Usa tus propios archivos arriba.</p>
              )}
              {p.selectedNode?.kind === 'mesh' && p.selectedNode.primitive === 'terrain' && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10.5px] text-slate-300">Biomas automáticos en terreno</span>
                  <Toggle checked={p.selectedNode.biomeEnabled === true} onChange={(v) => p.onToggleBiome(p.selectedNode!.id, v)} ariaLabel="Biomas" />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

function onToggleSkyDome(
  on: boolean,
  world: WorldSettings,
  onApplySky: (id: SkyPresetId) => void,
  onUpdateWorld: (patch: Partial<WorldSettings>) => void,
) {
  if (!on) {
    onApplySky('studio');
  } else if (world.skyPreset === 'studio') {
    onApplySky('clear');
  } else {
    onUpdateWorld({ skyPreset: world.skyPreset });
  }
}
