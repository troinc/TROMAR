import { Check, Copy, Image as ImageIcon, Palette, Plus, Trash2, Upload, X } from 'lucide-react';
import type { MaterialDef, ProjectDoc, SceneNode } from '../types';
import MaterialFields from './MaterialFields';
import { Button, cx, IconButton, Panel } from './ui';

interface Props {
  doc: ProjectDoc;
  activeMaterialId: string | null;
  selectedNode: SceneNode | null;
  onSetActiveMaterial: (id: string) => void;
  onUpdateMaterial: (id: string, patch: Partial<MaterialDef>) => void;
  onAddMaterial: () => void;
  onDuplicateMaterial: (id: string) => void;
  onDeleteMaterial: (id: string) => void;
  onAssignMaterial: (materialId: string) => void;
  onImportTexture: () => void;
  onClose?: () => void;
}

export default function MaterialsPanel({
  doc, activeMaterialId, selectedNode, onSetActiveMaterial, onUpdateMaterial, onAddMaterial,
  onDuplicateMaterial, onDeleteMaterial, onAssignMaterial, onImportTexture, onClose,
}: Props) {
  const active = doc.materials.find((m) => m.id === activeMaterialId) ?? null;
  const textures = doc.resources.filter((r) => r.category === 'Texturas');
  const usage = (id: string) => doc.nodes.filter((n) => n.materialId === id).length;
  const canAssign = selectedNode?.kind === 'mesh' && selectedNode.primitive !== 'model';
  const assigned = canAssign && active && selectedNode?.materialId === active.id;

  return (
    <Panel title="Materiales" icon={<Palette size={14} />} className="flex-1" bodyClassName="flex flex-col"
      actions={
        <>
          <IconButton title="Nuevo material" aria-label="Nuevo material" onClick={onAddMaterial}><Plus size={14} /></IconButton>
          {onClose && <IconButton title="Cerrar panel" aria-label="Cerrar panel de materiales" onClick={onClose}><X size={14} /></IconButton>}
        </>
      }>
      {/* Lista de materiales */}
      <div className="max-h-[180px] shrink-0 space-y-1 overflow-y-auto border-b border-line p-2">
        {doc.materials.length ? doc.materials.map((m) => {
          const isActive = m.id === activeMaterialId;
          return (
            <button key={m.id} type="button" onClick={() => onSetActiveMaterial(m.id)} aria-pressed={isActive}
              className={cx('flex w-full min-w-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors',
                isActive ? 'border-violet-500/70 bg-violet-600/15' : 'border-line bg-ink-850 hover:border-line-strong hover:bg-ink-800')}>
              <span className="h-6 w-6 shrink-0 rounded-md border border-white/15 shadow-inner" style={{ background: m.color }} />
              <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-slate-200">{m.name}</span>
              <span className="shrink-0 font-mono text-[9px] text-slate-500">{usage(m.id)} nodo(s)</span>
            </button>
          );
        }) : <p className="px-2 py-3 text-center text-[11px] text-slate-500">Sin materiales todavía. Crea uno con «+».</p>}
      </div>

      {/* Editor del material activo */}
      {active ? (
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5">
          <label className="block">
            <span className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">Nombre del material</span>
            <input value={active.name} aria-label="Nombre del material"
              onChange={(e) => onUpdateMaterial(active.id, { name: e.target.value })}
              className="h-8 w-full rounded-lg border border-line bg-ink-925 px-2.5 text-xs font-semibold text-white outline-none transition-colors focus:border-violet-500" />
          </label>

          <div className="rounded-lg border border-line bg-ink-850/70 p-2.5">
            <MaterialFields material={active} textures={textures} onChange={(patch) => onUpdateMaterial(active.id, patch)} />
          </div>

          <div className="rounded-lg border border-line bg-ink-925/60 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-300"><ImageIcon size={13} className="shrink-0 text-sky-300" /> Texturas</span>
              <Button variant="subtle" size="sm" onClick={onImportTexture}><Upload size={12} /> Importar</Button>
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
              {textures.length ? `${textures.length} textura(s) disponibles en Recursos.` : 'Sin texturas en el proyecto. Formatos: PNG, JPG, WEBP.'}
            </p>
          </div>

          <div className="space-y-1.5 pt-0.5">
            <Button variant={assigned ? 'subtle' : 'primary'} className="w-full" disabled={!canAssign || !!assigned}
              title={!canAssign ? 'Selecciona una malla paramétrica en la escena para asignar el material' : assigned ? 'El material ya está asignado' : 'Asignar al objeto seleccionado'}
              onClick={() => onAssignMaterial(active.id)}>
              {assigned ? <Check size={13} /> : <Palette size={13} />}
              {assigned ? 'Asignado al objeto seleccionado' : 'Asignar al objeto seleccionado'}
            </Button>
            {!canAssign && (
              <p className="text-[10px] leading-relaxed text-slate-500">
                {selectedNode?.primitive === 'model'
                  ? 'Los modelos importados conservan sus propios materiales.'
                  : 'Selecciona una malla paramétrica (cubo, esfera, terreno…) para asignarle este material.'}
              </p>
            )}
            <div className="flex gap-1.5">
              <Button variant="subtle" size="sm" className="flex-1" title="Duplicar material" onClick={() => onDuplicateMaterial(active.id)}>
                <Copy size={12} /> Duplicar
              </Button>
              <Button variant="ghost" size="sm" className="flex-1 text-red-300 hover:bg-red-500/10 hover:text-red-200"
                title={usage(active.id) > 0 ? 'Reasigna los nodos que lo usan a otro material antes de eliminar' : 'Eliminar material'}
                onClick={() => onDeleteMaterial(active.id)}>
                <Trash2 size={12} /> Eliminar
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center p-4 text-center">
          <div>
            <p className="text-xs font-semibold text-slate-200">Sin material activo</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">Crea un material para editar color, metalicidad, rugosidad y mapas de textura.</p>
            <Button variant="primary" size="sm" className="mt-3" onClick={onAddMaterial}><Plus size={12} /> Nuevo material</Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
