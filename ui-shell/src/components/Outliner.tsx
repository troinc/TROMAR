import { useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Box, Camera, ChevronRight, Circle, Cone, Cuboid, Cylinder, Diamond, Disc, Droplets, Eye, EyeOff, Home, Layers, Lightbulb, Lock, MapPin, Mountain,
  Pill, Plus, Pyramid, Search, Sprout, SquareDashed, Torus, Trash2, TreePine, Trees, Unlock, Upload, X,
} from 'lucide-react';
import type { LightType, NodeKind, PrimitiveType, SceneNode } from '../types';
import { PRIMITIVES } from '../engine/geometry';
import { isDescendantId } from '../engine/project';
import { cx, EmptyHint } from './ui';

export const KIND_META: Record<NodeKind, { icon: typeof Box; tone: string }> = {
  group: { icon: Layers, tone: 'text-slate-400' },
  camera: { icon: Camera, tone: 'text-sky-300' },
  light: { icon: Lightbulb, tone: 'text-amber-300' },
  mesh: { icon: Cuboid, tone: 'text-slate-300' },
};

const PRIMITIVE_ICONS: Record<Exclude<PrimitiveType, 'model'>, typeof Box> = {
  box: Box, sphere: Circle, cylinder: Cylinder, cone: Cone, plane: SquareDashed,
  torus: Disc, capsule: Pill, terrain: Mountain, icosphere: Diamond, tube: Cylinder, torusknot: Torus, wedge: Pyramid,
  grass: Sprout, tree_pine: TreePine, tree_oak: Trees, bush: Sprout, palm: TreePine, rock: Diamond, water: Droplets, spawn: MapPin,
};

const PRIMITIVE_ORDER: Exclude<PrimitiveType, 'model'>[] = [
  'box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'capsule', 'terrain',
  'icosphere', 'tube', 'torusknot', 'wedge', 'grass', 'rock', 'water', 'spawn',
];

const ENTITY_ITEMS: { label: string; kind: 'camera' | 'light' | 'group'; lightType?: LightType; icon: typeof Box; tone: string }[] = [
  { label: 'Cámara', kind: 'camera', icon: Camera, tone: 'text-sky-300' },
  { label: 'Luz direccional', kind: 'light', lightType: 'directional', icon: Lightbulb, tone: 'text-amber-300' },
  { label: 'Luz puntual', kind: 'light', lightType: 'point', icon: Lightbulb, tone: 'text-amber-300' },
  { label: 'Foco', kind: 'light', lightType: 'spot', icon: Lightbulb, tone: 'text-amber-300' },
  { label: 'Grupo', kind: 'group', icon: Layers, tone: 'text-slate-400' },
];

function nodeIcon(node: SceneNode) {
  if (node.kind === 'mesh') {
    if (node.primitive === 'model') return { icon: Box, tone: 'text-violet-300' };
    const p = node.primitive ?? 'box';
    return { icon: PRIMITIVE_ICONS[p], tone: 'text-slate-300' };
  }
  return KIND_META[node.kind];
}

interface Props {
  nodes: SceneNode[];
  selectedId: string;
  renamingId?: string | null;
  onSelect: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onAddPrimitive: (primitive: Exclude<PrimitiveType, 'model'>) => void;
  onAddEntity: (kind: 'camera' | 'light' | 'group', lightType?: LightType) => void;
  onReparent: (id: string, parentId: string | null) => void;
  onRequestRename?: (id: string) => void;
  onRenameCommit?: (id: string, name: string) => void;
  onRenameCancel?: () => void;
  onImport?: () => void;
  onDeleteNode?: (id: string) => void;
  onClearScene?: () => void;
  /** Doble clic en un objeto: abre el editor detallado por piezas. */
  onOpenDetail?: (id: string) => void;
}

const ROOT_DROP = '__root__';

function RenameInput({ initial, onCommit, onCancel }: { initial: string; onCommit: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(initial);
  const doneRef = useRef(false);
  return (
    <input
      autoFocus value={v} aria-label="Renombrar objeto"
      onChange={(e) => setV(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => { if (!doneRef.current) { doneRef.current = true; onCommit(v); } }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { doneRef.current = true; onCommit(v); }
        else if (e.key === 'Escape') { doneRef.current = true; onCancel(); }
      }}
      className="h-5 min-w-0 flex-1 rounded border border-violet-500 bg-ink-925 px-1 text-[12px] text-white outline-none"
    />
  );
}

export default function Outliner({ nodes, selectedId, renamingId, onSelect, onToggleVisible, onToggleLock, onAddPrimitive, onAddEntity, onReparent, onRequestRename, onRenameCommit, onRenameCancel, onImport, onDeleteNode, onClearScene, onOpenDetail }: Props) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const visibleIds = useMemo(() => {
    if (!q) return null;
    const ids = new Set<string>();
    for (const n of nodes) {
      if (!n.name.toLowerCase().includes(q)) continue;
      let cur: SceneNode | undefined = n;
      let guard = 0;
      while (cur && guard++ < 10000) {
        ids.add(cur.id);
        cur = cur.parentId ? nodes.find((x) => x.id === cur?.parentId) : undefined;
      }
    }
    return ids;
  }, [nodes, q]);

  const roots = nodes.filter((n) => !n.parentId);
  const childrenOf = (id: string) => nodes.filter((n) => n.parentId === id);
  const toggleCollapse = (id: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const canDropOn = (targetId: string | null): boolean => {
    if (!dragId) return false;
    if (targetId === dragId) return false;
    const dragged = nodes.find((n) => n.id === dragId);
    if (!dragged) return false;
    if (targetId === null) return dragged.parentId !== null;
    if (dragged.parentId === targetId) return false;
    return !isDescendantId(nodes, dragId, targetId);
  };

  const handleDragStart = (e: DragEvent, id: string) => {
    setDragId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };
  const handleDragEnd = () => { setDragId(null); setDropTarget(null); };
  const handleDragOver = (e: DragEvent, targetId: string | null) => {
    const key = targetId ?? ROOT_DROP;
    if (!canDropOn(targetId)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropTarget !== key) setDropTarget(key);
  };
  const handleDrop = (e: DragEvent, targetId: string | null) => {
    e.preventDefault();
    const id = dragId ?? e.dataTransfer.getData('text/plain');
    setDropTarget(null);
    setDragId(null);
    if (!id || !canDropOn(targetId)) return;
    onReparent(id, targetId);
  };

  const renderNode = (node: SceneNode, depth: number) => {
    if (visibleIds && !visibleIds.has(node.id)) return null;
    const kids = childrenOf(node.id);
    const isCollapsed = !q && collapsed.has(node.id);
    const { icon: Icon, tone } = nodeIcon(node);
    const selected = node.id === selectedId;
    const isDropTarget = dropTarget === node.id;
    const droppable = dragId ? canDropOn(node.id) : false;
    const renaming = renamingId === node.id;
    return (
      <div key={node.id}>
        <div
          role="treeitem"
          aria-selected={selected}
          aria-expanded={kids.length ? !isCollapsed : undefined}
          draggable={!renaming}
          onDragStart={(e) => handleDragStart(e, node.id)}
          onDragEnd={handleDragEnd}
          onDragOver={(e) => handleDragOver(e, node.id)}
          onDrop={(e) => handleDrop(e, node.id)}
          onClick={() => onSelect(node.id)}
          onDoubleClick={() => { if (onOpenDetail) onOpenDetail(node.id); else onRequestRename?.(node.id); }}
          title={`${node.name} · doble clic para editor detallado · F2 renombrar · arrastra para cambiar de padre`}
          className={cx('group flex h-[26px] cursor-pointer items-center gap-1 rounded-md pr-1 text-[12px] transition-colors',
            selected ? 'bg-violet-600/20 text-white ring-1 ring-inset ring-violet-500/40' : 'text-slate-300 hover:bg-white/[0.04] hover:text-white',
            droppable && dropTarget !== node.id && 'ring-1 ring-inset ring-violet-500/20',
            isDropTarget && 'bg-violet-600/30 ring-1 ring-inset ring-violet-400')}
          style={{ paddingLeft: 4 + (depth + 1) * 14 }}
        >
          <button type="button" aria-label={isCollapsed ? 'Expandir' : 'Colapsar'} onClick={(e) => { e.stopPropagation(); toggleCollapse(node.id); }}
            className={cx('grid h-4 w-4 shrink-0 place-items-center rounded text-slate-500 hover:text-white', !kids.length && 'pointer-events-none opacity-0')}>
            <ChevronRight size={12} className={cx('transition-transform', !isCollapsed && 'rotate-90')} />
          </button>
          <Icon size={14} className={cx('shrink-0', selected ? 'text-violet-200' : tone, !node.visible && 'opacity-40')} />
          {renaming ? (
            <RenameInput initial={node.name} onCommit={(v) => onRenameCommit?.(node.id, v)} onCancel={() => onRenameCancel?.()} />
          ) : (
            <span className={cx('min-w-0 flex-1 truncate', !node.visible && 'text-slate-500 line-through decoration-slate-600', node.locked && 'italic')}>{node.name}</span>
          )}
          <button type="button" title={node.locked ? 'Desbloquear' : 'Bloquear'} aria-label={node.locked ? 'Desbloquear' : 'Bloquear'}
            onClick={(e) => { e.stopPropagation(); onToggleLock(node.id); }}
            className={cx('grid h-5 w-5 shrink-0 place-items-center rounded transition-opacity hover:text-white',
              node.locked ? 'text-amber-300 opacity-100' : 'text-slate-500 opacity-0 group-hover:opacity-100')}>
            {node.locked ? <Lock size={12} /> : <Unlock size={12} />}
          </button>
          <button type="button" title={node.visible ? 'Ocultar' : 'Mostrar'} aria-label={node.visible ? 'Ocultar' : 'Mostrar'}
            onClick={(e) => { e.stopPropagation(); onToggleVisible(node.id); }}
            className={cx('grid h-5 w-5 shrink-0 place-items-center rounded hover:text-white',
              node.visible ? (selected ? 'text-violet-100' : 'text-slate-500 group-hover:text-slate-300') : 'text-slate-600')}>
            {node.visible ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          {onDeleteNode && (
            <button type="button" title={`Eliminar «${node.name}»`} aria-label={`Eliminar ${node.name}`}
              onClick={(e) => { e.stopPropagation(); onDeleteNode(node.id); }}
              className="grid h-5 w-5 shrink-0 place-items-center rounded text-slate-500 opacity-0 transition-opacity hover:bg-red-500/20 hover:text-red-300 group-hover:opacity-100">
              <Trash2 size={12} />
            </button>
          )}
        </div>
        {!isCollapsed && kids.map((k) => renderNode(k, depth + 1))}
      </div>
    );
  };

  const visibleCount = nodes.filter((n) => n.visible).length;
  const rootIsDropTarget = dropTarget === ROOT_DROP;
  const rootDroppable = dragId ? canDropOn(null) : false;

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* Barra: búsqueda + añadir */}
      <div className="relative flex shrink-0 items-center gap-1.5 px-2.5 pb-2 pt-2.5">
        <label className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-ink-925 px-2 focus-within:border-violet-500/70">
          <Search size={13} className="shrink-0 text-slate-500" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar objetos…" aria-label="Buscar objetos"
            className="w-full bg-transparent text-[11px] text-slate-100 outline-none placeholder:text-slate-500" />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda" className="text-slate-500 hover:text-white"><X size={12} /></button>}
        </label>
        <button type="button" onClick={() => setAddOpen(!addOpen)} aria-expanded={addOpen}
          className={cx('inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors',
            addOpen ? 'bg-violet-600 text-white shadow-glow' : 'bg-ink-700 text-slate-200 hover:bg-ink-650 hover:text-white')}>
          <Plus size={13} /> Añadir
        </button>
        {addOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setAddOpen(false)} />
            <div className="fade-up absolute right-2 top-11 z-50 max-h-[min(70vh,460px)] w-60 overflow-y-auto rounded-xl border border-line-strong bg-ink-800 p-1.5 shadow-pop">
              {onImport && (
                <>
                  <div className="px-2 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Importar</div>
                  <button type="button" onClick={() => { onImport(); setAddOpen(false); }}
                    className="mb-1 flex w-full items-center gap-2 rounded-md bg-violet-600/15 px-2 py-1.5 text-left text-xs font-semibold text-violet-100 ring-1 ring-inset ring-violet-500/35 hover:bg-violet-600 hover:text-white">
                    <Upload size={14} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">Importar 3D…</span>
                    <span className="shrink-0 font-mono text-[9px] opacity-75">GLB/OBJ</span>
                  </button>
                  <div className="mb-1 border-t border-line" />
                </>
              )}
              <div className="px-2 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Primitivas</div>
              {PRIMITIVE_ORDER.map((prim) => {
                const Icon = PRIMITIVE_ICONS[prim];
                return (
                  <button key={prim} type="button" onClick={() => { onAddPrimitive(prim); setAddOpen(false); }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white">
                    <Icon size={14} className="shrink-0 text-violet-300" /> {PRIMITIVES[prim].label}
                  </button>
                );
              })}
              <div className="mt-1 border-t border-line px-2 pb-1 pt-2 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Entidades</div>
              {ENTITY_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button key={item.label} type="button" onClick={() => { onAddEntity(item.kind, item.lightType); setAddOpen(false); }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-slate-200 hover:bg-violet-600 hover:text-white">
                    <Icon size={14} className={cx('shrink-0', item.tone)} /> {item.label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Árbol */}
      <div role="tree" aria-label="Jerarquía de la escena" className="min-h-0 flex-1 space-y-px overflow-y-auto px-1.5 pb-1.5">
        {(!q || (visibleIds && visibleIds.size > 0)) && (
          <div
            onDragOver={(e) => handleDragOver(e, null)}
            onDrop={(e) => handleDrop(e, null)}
            className={cx('flex h-6 items-center gap-1.5 rounded-md px-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors',
              rootIsDropTarget ? 'bg-violet-600/30 text-violet-100 ring-1 ring-inset ring-violet-400'
                : rootDroppable ? 'text-violet-200 ring-1 ring-inset ring-violet-500/30' : 'text-slate-500')}
          >
            <Home size={12} className="shrink-0" />
            <span className="truncate">Escena principal</span>
            {rootDroppable && <span className="ml-auto normal-case tracking-normal text-[9px] text-violet-300">Soltar en la raíz</span>}
          </div>
        )}
        {roots.map((r) => renderNode(r, 0))}
        {!nodes.length && <EmptyHint>Escena vacía. Usa «+ Añadir» para crear tu primer objeto.</EmptyHint>}
        {nodes.length > 0 && visibleIds && visibleIds.size === 0 && <EmptyHint>Sin objetos que coincidan con «{query}».</EmptyHint>}
      </div>

      <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-line px-2.5 text-[10px] text-slate-500">
        <span className="truncate">{nodes.length} {nodes.length === 1 ? 'objeto' : 'objetos'} · {visibleCount} vis.</span>
        {nodes.length > 0 && onClearScene && (
          <button type="button" onClick={onClearScene} title="Eliminar todos los objetos de la escena (deshacer con Ctrl+Z)"
            className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-semibold text-red-300/85 transition-colors hover:bg-red-500/15 hover:text-red-200">
            <Trash2 size={10} /> Vaciar
          </button>
        )}
      </div>
    </div>
  );
}
