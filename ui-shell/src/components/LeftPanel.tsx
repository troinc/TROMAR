import { FolderOpen, Layers, X } from 'lucide-react';
import Outliner from './Outliner';
import Resources from './Resources';
import type { LightType, MaterialDef, PrimitiveType, ProjectDoc, Workspace } from '../types';
import { cx } from './ui';

export type LeftTab = 'outliner' | 'resources';

interface Props {
  tab: LeftTab;
  onTab: (t: LeftTab) => void;
  doc: ProjectDoc;
  selectedId: string;
  renamingId: string | null;
  activeMaterialId: string | null;
  onSelect: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onAddPrimitive: (primitive: Exclude<PrimitiveType, 'model'>) => void;
  onAddEntity: (kind: 'camera' | 'light' | 'group', lightType?: LightType) => void;
  onReparent: (id: string, parentId: string | null) => void;
  onRequestRename: (id: string) => void;
  onRenameCommit: (id: string, name: string) => void;
  onRenameCancel: () => void;
  onImport: () => void;
  onInstantiateModel: (resId: string) => void;
  onDeleteResource: (resId: string) => void;
  onApplyTexture: (resId: string, channel: 'map' | 'normalMap') => void;
  onOpenMaterial: (materialId: string) => void;
  onCreateMaterial?: () => void;
  onUpdateMaterial?: (id: string, patch: Partial<MaterialDef>) => void;
  onDeleteMaterial?: (id: string) => void;
  onOpenWorkspace?: (w: Workspace) => void;
  onDeleteNode?: (id: string) => void;
  onClearScene?: () => void;
  /** Doble clic en un objeto/escenario: abre el editor detallado por piezas. */
  onOpenDetail?: (id: string) => void;
  /** Doble clic en un recurso importado: abre su editor detallado. */
  onOpenResourceDetail?: (id: string) => void;
  onClose?: () => void;
}

/** Panel izquierdo con pestañas: Jerarquía (escena) y Recursos del proyecto. */
export default function LeftPanel(p: Props) {
  const resourceCount = p.doc.resources.length + p.doc.materials.length;

  return (
    <section data-tour="left-panel" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-ink-875">
      <header className="flex h-9 shrink-0 items-center gap-1 border-b border-line bg-ink-850 px-2">
        {([['outliner', 'Jerarquía', Layers], ['resources', 'Recursos', FolderOpen]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => p.onTab(id)} aria-pressed={p.tab === id}
            className={cx('inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold transition-colors',
              p.tab === id ? 'bg-violet-600/15 text-violet-200 ring-1 ring-inset ring-violet-500/40' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100')}>
            <Icon size={13} className={p.tab === id ? 'text-violet-300' : 'text-slate-500'} /> {label}
          </button>
        ))}
        <span title={p.tab === 'outliner' ? `${p.doc.nodes.length} objetos en la escena` : `${resourceCount} recursos en el proyecto`}
          className="ml-auto shrink-0 whitespace-nowrap rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] leading-none text-slate-400">
          {p.tab === 'outliner'
            ? `${p.doc.nodes.length} ${p.doc.nodes.length === 1 ? 'objeto' : 'objetos'}`
            : `${resourceCount} ${resourceCount === 1 ? 'recurso' : 'recursos'}`}
        </span>
        {p.onClose && (
          <button type="button" onClick={p.onClose} title="Cerrar panel" aria-label="Cerrar panel izquierdo"
            className="ml-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white">
            <X size={14} />
          </button>
        )}
      </header>

      <div className={cx('min-h-0 flex-1', p.tab !== 'outliner' && 'hidden')}>
        <Outliner
          nodes={p.doc.nodes} selectedId={p.selectedId} renamingId={p.renamingId}
          onSelect={p.onSelect} onToggleVisible={p.onToggleVisible} onToggleLock={p.onToggleLock}
          onAddPrimitive={p.onAddPrimitive} onAddEntity={p.onAddEntity} onReparent={p.onReparent}
          onRequestRename={p.onRequestRename} onRenameCommit={p.onRenameCommit} onRenameCancel={p.onRenameCancel}
          onImport={p.onImport}
          onDeleteNode={p.onDeleteNode}
          onClearScene={p.onClearScene}
          onOpenDetail={p.onOpenDetail}
        />
      </div>
      <div className={cx('min-h-0 flex-1', p.tab !== 'resources' && 'hidden')}>
        <Resources
          doc={p.doc} activeMaterialId={p.activeMaterialId} onImport={p.onImport}
          onInstantiateModel={p.onInstantiateModel} onDeleteResource={p.onDeleteResource}
          onApplyTexture={p.onApplyTexture} onOpenMaterial={p.onOpenMaterial}
          onCreateMaterial={p.onCreateMaterial} onUpdateMaterial={p.onUpdateMaterial} onDeleteMaterial={p.onDeleteMaterial}
          onOpenWorkspace={p.onOpenWorkspace} onSelectNode={p.onSelect}
          onOpenDetail={p.onOpenResourceDetail}
        />
      </div>
    </section>
  );
}
