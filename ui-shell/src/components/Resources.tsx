import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Atom, Box, CheckCircle2, ChevronRight, Code2, Film, Folder, FolderOpen, Globe2, Image as ImageIcon, Layers, Palette, Plus, Trash2, Upload, Volume2,
} from 'lucide-react';
import type { MaterialDef, ProjectDoc, ResourceItem, Workspace } from '../types';
import { AUDIO_EXTS, formatBytes, MODEL_EXTS, TEXTURE_EXTS } from '../engine/assets';
import MaterialFields from './MaterialFields';
import { Button, cx, EmptyHint } from './ui';

type ResTab = 'Modelos' | 'Texturas' | 'Audio' | 'Materiales' | 'Carpetas';

interface Props {
  doc: ProjectDoc;
  activeMaterialId: string | null;
  onImport: () => void;
  onInstantiateModel: (resId: string) => void;
  onDeleteResource: (resId: string) => void;
  onApplyTexture: (resId: string, channel: 'map' | 'normalMap') => void;
  onOpenMaterial: (materialId: string) => void;
  onCreateMaterial?: () => void;
  onUpdateMaterial?: (id: string, patch: Partial<MaterialDef>) => void;
  onDeleteMaterial?: (id: string) => void;
  onOpenWorkspace?: (w: Workspace) => void;
  onSelectNode?: (id: string) => void;
  /** Doble clic en un recurso importado: abre el editor detallado por piezas. */
  onOpenDetail?: (resId: string) => void;
}

function resourceMeta(r: ResourceItem): string {
  if (r.category === 'Modelos') {
    const m = r.meta;
    if (!m) return `${r.ext} · ${formatBytes(r.bytes)}`;
    return `${(m.vertices ?? 0).toLocaleString('es')} vért · ${(m.polygons ?? 0).toLocaleString('es')} tri${m.meshes ? ` · ${m.meshes} malla(s)` : ''}`;
  }
  const m = r.meta;
  if (m && m.width && m.height) return `${m.width}×${m.height} px · ${formatBytes(r.bytes)}`;
  return `${r.ext} · ${formatBytes(r.bytes)}`;
}

/**
 * Panel de Recursos con edición inline de Materiales, importación directa y
 * vista de Carpetas del proyecto (para ver dónde vive el Render, Atmósfera,
 * Escena, Modelos, Texturas, Materiales, Físicas, Animación y Scripts).
 */
export default function Resources({
  doc, activeMaterialId, onImport, onInstantiateModel, onDeleteResource, onApplyTexture,
  onOpenMaterial, onCreateMaterial, onUpdateMaterial, onDeleteMaterial, onOpenWorkspace, onSelectNode, onOpenDetail,
}: Props) {
  const [tab, setTab] = useState<ResTab>('Modelos');
  const [selectedId, setSelectedId] = useState('');
  const [editingMatId, setEditingMatId] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    escena: true, render: true, modelos: true, texturas: false, materiales: true, fisicas: false, anim: false, scripts: false,
  });

  const items = useMemo(() => doc.resources.filter((r) => r.category === tab), [doc.resources, tab]);
  const models = doc.resources.filter((r) => r.category === 'Modelos');
  const textures = doc.resources.filter((r) => r.category === 'Texturas');
  const audios = doc.resources.filter((r) => r.category === 'Audio');
  const activeMaterial = doc.materials.find((m) => m.id === activeMaterialId) ?? null;
  const physCount = doc.nodes.filter((n) => n.physicsEnabled || (n.paintedZones?.length ?? 0) > 0 || n.vertexPaint).length;
  const scriptNodes = doc.nodes.filter((n) => n.scriptEnabled && n.scriptCode?.trim());

  useEffect(() => {
    if (selectedId && !doc.resources.some((r) => r.id === selectedId)) setSelectedId('');
  }, [doc.resources, selectedId]);

  const usedBy = (resId: string): string[] => {
    const out: string[] = [];
    for (const n of doc.nodes) if (n.modelResourceId === resId) out.push(n.name);
    for (const m of doc.materials) {
      if (m.mapResourceId === resId || m.normalMapResourceId === resId) out.push(m.name);
    }
    return out;
  };

  const toggleFolder = (key: string) => setExpandedFolders((s) => ({ ...s, [key]: !s[key] }));

  const tabs: { id: ResTab; label: string; count?: number }[] = [
    { id: 'Modelos', label: 'Modelos', count: models.length },
    { id: 'Texturas', label: 'Texturas', count: textures.length },
    { id: 'Audio', label: 'Audio', count: audios.length },
    { id: 'Materiales', label: 'Mat.', count: doc.materials.length },
    { id: 'Carpetas', label: 'Carpetas' },
  ];

  const folderHeader = (key: string, label: string, count: number, icon: typeof Folder, action?: () => void) => {
    const open = expandedFolders[key];
    const Icon = icon;
    return (
      <div className="flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-white/[0.04]">
        <button type="button" onClick={() => toggleFolder(key)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          <ChevronRight size={11} className={cx('shrink-0 text-slate-500 transition-transform', open && 'rotate-90')} />
          {open ? <FolderOpen size={12} className="shrink-0 text-amber-300" /> : <Folder size={12} className="shrink-0 text-amber-400/80" />}
          <Icon size={11} className="shrink-0 text-violet-300" />
          <span className="truncate text-[11px] font-semibold text-slate-200">{label}</span>
          <span className="ml-auto font-mono text-[9px] text-slate-500">{count}</span>
        </button>
        {action && (
          <button type="button" onClick={action} className="rounded px-1.5 py-0.5 text-[9px] font-semibold text-violet-300 hover:bg-violet-600/20">
            Editar
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 px-2 pb-2 pt-2">
        <div className="grid grid-cols-5 gap-1">
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-pressed={tab === t.id}
              className={cx('inline-flex h-7 items-center justify-center gap-0.5 rounded-md px-1 text-[9.5px] font-semibold transition-colors',
                tab === t.id ? 'bg-violet-600 text-white shadow-glow' : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-slate-100')}>
              <span className="truncate">{t.label}</span>
              {t.count !== undefined && (
                <span className={cx('font-mono text-[8.5px]', tab === t.id ? 'text-violet-100' : 'text-slate-500')}>{t.count}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 gap-1.5 px-2.5 pb-2">
        <Button variant="outline" size="sm" className="flex-1" onClick={onImport} title="Importar GLB, GLTF, OBJ, PNG, JPG o WEBP">
          <Upload size={12} /> Importar
        </Button>
        {tab === 'Materiales' && onCreateMaterial && (
          <Button variant="primary" size="sm" onClick={onCreateMaterial} title="Crear un nuevo material PBR propio">
            <Plus size={12} /> Nuevo
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5 pb-2">
        {tab === 'Carpetas' ? (
          <div className="space-y-1 rounded-lg border border-line bg-ink-900/60 p-1.5">
            <div className="flex items-center gap-1.5 px-1.5 py-1 text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
              <FolderOpen size={12} className="text-violet-300" />
              <span className="truncate">{doc.projectName}/</span>
            </div>

            {/* Render y Atmósfera */}
            {folderHeader('render', 'Render y Atmósfera', 1, Globe2, () => onOpenWorkspace?.('Mundo'))}
            {expandedFolders.render && (
              <div className="ml-5 space-y-1 border-l border-line pl-2 text-[10px] text-slate-400">
                <button type="button" onClick={() => onOpenWorkspace?.('Mundo')} className="block w-full truncate rounded px-1 py-0.5 text-left hover:bg-white/[0.05] hover:text-white">
                  Cielo: <span className="text-slate-200">{doc.world?.skyPreset ?? 'studio'}</span> · Nubes: <span className="text-slate-200">{doc.world?.cloudsEnabled ? 'sí' : 'no'}</span>
                </button>
                <div className="px-1 font-mono text-[9.5px] text-slate-500">
                  Exp {doc.render?.exposure?.toFixed(2) ?? '1.00'} · {doc.render?.toneMapping ?? 'ACESFilmic'} · Sombras {doc.render?.shadows ? 'sí' : 'no'} · Niebla {doc.render?.fogEnabled ? 'sí' : 'no'}
                </div>
              </div>
            )}

            {/* Escena */}
            {folderHeader('escena', 'Escena', doc.nodes.length, Layers, () => onOpenWorkspace?.('Escena'))}
            {expandedFolders.escena && (
              <div className="ml-5 space-y-0.5 border-l border-line pl-2">
                {doc.nodes.length ? doc.nodes.slice(0, 12).map((n) => (
                  <button key={n.id} type="button" onClick={() => onSelectNode?.(n.id)}
                    className="block w-full truncate rounded px-1 py-0.5 text-left text-[10px] text-slate-300 hover:bg-white/[0.05] hover:text-white">
                    {n.name} <span className="font-mono text-[8.5px] text-slate-500">({n.tag})</span>
                  </button>
                )) : <p className="px-1 text-[9.5px] text-slate-600">Vacía</p>}
                {doc.nodes.length > 12 && <p className="px-1 text-[9px] text-slate-500">… y {doc.nodes.length - 12} más</p>}
              </div>
            )}

            {/* Modelos */}
            {folderHeader('modelos', 'Modelos 3D', models.length, Box)}
            {expandedFolders.modelos && (
              <div className="ml-5 space-y-0.5 border-l border-line pl-2">
                {models.length ? models.map((r) => (
                  <button key={r.id} type="button" onClick={() => onOpenDetail ? onOpenDetail(r.id) : onInstantiateModel(r.id)}
                    className="block w-full truncate rounded px-1 py-0.5 text-left text-[10px] text-slate-300 hover:bg-white/[0.05] hover:text-white">
                    {r.name} <span className="font-mono text-[8.5px] text-slate-500">{formatBytes(r.bytes)}</span>
                  </button>
                )) : <p className="px-1 text-[9.5px] text-slate-600">Sin modelos importados</p>}
              </div>
            )}

            {/* Texturas */}
            {folderHeader('texturas', 'Texturas', textures.length, ImageIcon)}
            {expandedFolders.texturas && (
              <div className="ml-5 space-y-0.5 border-l border-line pl-2">
                {textures.length ? textures.map((r) => (
                  <div key={r.id} className="truncate px-1 py-0.5 text-[10px] text-slate-300">{r.name}</div>
                )) : <p className="px-1 text-[9.5px] text-slate-600">Sin texturas</p>}
              </div>
            )}

            {/* Materiales */}
            {folderHeader('materiales', 'Materiales PBR', doc.materials.length, Palette, () => onOpenWorkspace?.('Materiales'))}
            {expandedFolders.materiales && (
              <div className="ml-5 space-y-0.5 border-l border-line pl-2">
                {doc.materials.length ? doc.materials.map((m) => (
                  <button key={m.id} type="button" onClick={() => { setTab('Materiales'); setEditingMatId(m.id); }}
                    className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-[10px] text-slate-300 hover:bg-white/[0.05] hover:text-white">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/15" style={{ background: m.color }} />
                    <span className="truncate">{m.name}</span>
                  </button>
                )) : <p className="px-1 text-[9.5px] text-slate-600">Sin materiales</p>}
              </div>
            )}

            {/* Físicas */}
            {folderHeader('fisicas', 'Físicas y Pintura 3D', physCount, Atom, () => onOpenWorkspace?.('Físicas'))}
            {/* Audio */}
            {folderHeader('audio', 'Audio 3D (.mp3/.ogg/.wav)', audios.length, Volume2, () => onOpenWorkspace?.('Juego'))}
            {/* Animación */}
            {folderHeader('anim', 'Animación (Keyframes)', doc.keyframes.length, Film, () => onOpenWorkspace?.('Animación'))}
            {/* Scripts */}
            {folderHeader('scripts', 'Scripts JS', scriptNodes.length, Code2)}
            {expandedFolders.scripts && scriptNodes.length > 0 && (
              <div className="ml-5 space-y-0.5 border-l border-line pl-2">
                {scriptNodes.map((n) => (
                  <button key={n.id} type="button" onClick={() => onSelectNode?.(n.id)}
                    className="block w-full truncate rounded px-1 py-0.5 text-left text-[10px] text-emerald-300 hover:bg-white/[0.05]">
                    {n.name}.js
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : tab === 'Materiales' ? (
          doc.materials.length ? doc.materials.map((m) => {
            const inUse = doc.nodes.filter((n) => n.materialId === m.id).length;
            const isExpanded = editingMatId === m.id;
            return (
              <div key={m.id} className={cx('overflow-hidden rounded-lg border transition-colors',
                isExpanded || activeMaterialId === m.id ? 'border-violet-500/70 bg-violet-600/[0.08]' : 'border-line bg-ink-850 hover:border-line-strong')}>
                <button type="button" onClick={() => setEditingMatId(isExpanded ? null : m.id)}
                  className="flex w-full min-w-0 items-center gap-2 px-2 py-1.5 text-left">
                  <span className="h-7 w-7 shrink-0 rounded-md border border-white/15" style={{ background: m.color }} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[11px] font-medium text-slate-200">{m.name}</span>
                    <span className="mt-0.5 block truncate font-mono text-[9px] text-slate-500">M {m.metalness.toFixed(2)} · R {m.roughness.toFixed(2)} · {inUse} uso(s)</span>
                  </span>
                  <ChevronRight size={13} className={cx('shrink-0 text-slate-500 transition-transform', isExpanded && 'rotate-90')} />
                </button>
                {isExpanded && onUpdateMaterial && (
                  <div className="space-y-2 border-t border-line/80 bg-ink-925/60 p-2">
                    <input value={m.name} onChange={(e) => onUpdateMaterial(m.id, { name: e.target.value })} aria-label="Nombre material"
                      className="h-6 w-full rounded border border-line bg-ink-925 px-2 text-[11px] text-white outline-none focus:border-violet-500" />
                    <MaterialFields material={m} textures={textures} compact onChange={(patch) => onUpdateMaterial(m.id, patch)} />
                    <div className="flex gap-1.5">
                      <Button variant="subtle" size="sm" className="flex-1" onClick={() => onOpenMaterial(m.id)}>Abrir editor</Button>
                      {onDeleteMaterial && (
                        <Button variant="ghost" size="sm" disabled={inUse > 0} onClick={() => onDeleteMaterial(m.id)}
                          className="text-red-300 hover:bg-red-500/10">
                          <Trash2 size={12} />
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          }) : <EmptyHint>Sin materiales. Pulsa «+ Nuevo» para crear tu propio material PBR.</EmptyHint>
        ) : items.length ? items.map((r) => {
          const selected = selectedId === r.id;
          const uses = usedBy(r.id);
          const Icon = r.category === 'Modelos' ? Box : r.category === 'Audio' ? Volume2 : ImageIcon;
          const tile = r.category === 'Modelos' ? 'from-violet-500/45 text-violet-100' : r.category === 'Audio' ? 'from-amber-500/45 text-amber-100' : 'from-sky-500/40 text-sky-100';
          return (
            <div key={r.id} className={cx('overflow-hidden rounded-lg border transition-colors',
              selected ? 'border-violet-500/70 bg-violet-600/[0.07] shadow-glow' : 'border-line bg-ink-850 hover:border-line-strong')}>
              <button type="button" onClick={() => setSelectedId(selected ? '' : r.id)}
                onDoubleClick={() => { if (onOpenDetail) onOpenDetail(r.id); else if (r.category === 'Modelos') onInstantiateModel(r.id); }}
                title={`${r.name} · doble clic para editor detallado`}
                className="flex w-full min-w-0 items-center gap-2 px-2 py-1.5 text-left">
                <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-md bg-gradient-to-br to-ink-900', tile)}>
                  <Icon size={13} />
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[11px] font-medium text-slate-200">{r.name}</span>
                  <span className="mt-0.5 block truncate font-mono text-[9px] text-slate-500">{resourceMeta(r)}</span>
                </span>
                {uses.length > 0 && <span title={`En uso por: ${uses.join(', ')}`} className="shrink-0 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">{uses.length} uso(s)</span>}
              </button>
              {selected && (
                <div className="space-y-1.5 border-t border-line/80 bg-ink-925/60 px-2 py-2">
                  {r.category === 'Modelos' ? (
                    <>
                      <Button variant="primary" size="sm" className="w-full" onClick={() => onInstantiateModel(r.id)}><Plus size={12} /> Instanciar en la escena</Button>
                      <p className="text-[10px] leading-relaxed text-slate-500">El modelo se añade como nodo de malla con sus materiales originales.</p>
                    </>
                  ) : r.category === 'Audio' ? (
                    <p className="text-[10px] leading-relaxed text-slate-400">
                      Audio 3D listo. Asígnalo a un objeto en el Inspector / Detalle o pruébalo en <span className="font-semibold text-violet-300">Juego → Audio</span>.
                    </p>
                  ) : (
                    <>
                      <div className="text-[10px] leading-snug text-slate-400">
                        Aplicar a <span className="font-semibold text-violet-200">{activeMaterial ? activeMaterial.name : '— sin material activo —'}</span>
                      </div>
                      <div className="flex gap-1.5">
                        <Button variant="subtle" size="sm" className="flex-1" disabled={!activeMaterial} onClick={() => onApplyTexture(r.id, 'map')}>Mapa base</Button>
                        <Button variant="subtle" size="sm" className="flex-1" disabled={!activeMaterial} onClick={() => onApplyTexture(r.id, 'normalMap')}>Normal</Button>
                      </div>
                      {!activeMaterial && <p className="text-[10px] text-amber-300/90">Crea un material para poder aplicarla.</p>}
                      {activeMaterial && activeMaterial.mapResourceId === r.id && <p className="flex items-center gap-1 text-[10px] text-emerald-300"><CheckCircle2 size={11} /> Usada como mapa base</p>}
                      {activeMaterial && activeMaterial.normalMapResourceId === r.id && <p className="flex items-center gap-1 text-[10px] text-emerald-300"><CheckCircle2 size={11} /> Usada como mapa normal</p>}
                    </>
                  )}
                  <Button variant="ghost" size="sm" className="w-full text-red-300 hover:bg-red-500/10 hover:text-red-200"
                    disabled={uses.length > 0}
                    title={uses.length > 0 ? `En uso por: ${uses.join(', ')}. Quita las referencias antes de eliminar.` : 'Eliminar recurso del proyecto'}
                    onClick={() => onDeleteResource(r.id)}>
                    <Trash2 size={12} /> Eliminar recurso
                  </Button>
                  {uses.length > 0 && (
                    <p className="flex items-start gap-1 text-[10px] leading-snug text-amber-300/80">
                      <AlertTriangle size={11} className="mt-0.5 shrink-0" /> En uso por {uses.slice(0, 3).join(', ')}{uses.length > 3 ? '…' : ''}. Elimínalo de la escena o del material primero.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        }) : (
          <EmptyHint>
            {tab === 'Modelos'
              ? 'Sin modelos importados. Usa «Importar» para añadir archivos GLB, GLTF u OBJ propios.'
              : 'Sin texturas importadas. Usa «Importar» para añadir PNG, JPG o WEBP.'}
          </EmptyHint>
        )}
      </div>

      <div className="flex h-7 shrink-0 items-center justify-between border-t border-line px-2.5 text-[10px] text-slate-500">
        <span>{doc.resources.length} {doc.resources.length === 1 ? 'recurso' : 'recursos'} binarios</span>
        <span className="font-mono">{formatBytes(doc.resources.reduce((s, r) => s + r.bytes, 0))}</span>
      </div>
      <div className="shrink-0 border-t border-line px-2.5 py-1.5 text-[9.5px] leading-relaxed text-slate-500">
        Formatos admitidos: {MODEL_EXTS.map((e) => e.toUpperCase()).join(', ')} · {TEXTURE_EXTS.map((e) => e.toUpperCase()).join(', ')} · {AUDIO_EXTS.map((e) => e.toUpperCase()).join(', ')}
      </div>
    </div>
  );
}
