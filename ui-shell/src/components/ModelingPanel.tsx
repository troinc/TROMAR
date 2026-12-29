import { useState } from 'react';
import {
  ArrowDownToLine, Box, Cuboid, Eye, FlipHorizontal2, Grid, Layers, Loader2, Merge, Scissors, Sparkles, Upload, Wand2, X,
} from 'lucide-react';
import type { EditSubMode, PrimitiveType, ProjectDoc, SceneNode, SculptBrush } from '../types';
import { PRIMITIVES, PRIMITIVE_LABEL } from '../engine/geometry';
import { Button, cx, Panel, Section, Slider, Toggle } from './ui';

export type MeshOpId =
  | 'weld'
  | 'dissolve'
  | 'bevel'
  | 'subdivide'
  | 'smooth'
  | 'autosmooth'
  | 'mirrorX'
  | 'mirrorY'
  | 'pivotGround'
  | 'mergeAll';

interface Props {
  doc: ProjectDoc;
  selectedNode: SceneNode | null;
  editSubMode: EditSubMode;
  onEditSubMode: (mode: EditSubMode) => void;
  sculptBrush: SculptBrush;
  onSculptBrush: (brush: SculptBrush) => void;
  sculptRadius: number;
  onSculptRadius: (v: number) => void;
  sculptStrength: number;
  onSculptStrength: (v: number) => void;
  sculptSymmetryX: boolean;
  onSculptSymmetryX: (v: boolean) => void;
  onAddPrimitive: (prim: Exclude<PrimitiveType, 'model'>) => void;
  onImport: () => void;
  onRunMeshOp: (op: MeshOpId, param?: number) => Promise<void>;
  onRebuildSimplify: (ratio: number, smooth: boolean) => Promise<void>;
  onClose?: () => void;
}

const SCULPT_BRUSHES: { id: SculptBrush; label: string; desc: string }[] = [
  { id: 'none', label: 'Off', desc: 'Salir del pincel de escultura' },
  { id: 'raise', label: 'Elevar', desc: 'Levanta la superficie hacia la normal' },
  { id: 'lower', label: 'Hundir', desc: 'Empuja la superficie hacia dentro' },
  { id: 'smooth', label: 'Suavizar', desc: 'Suaviza bordes bruscos y arrugas' },
  { id: 'flatten', label: 'Aplanar', desc: 'Nivela los vértices al plano medio' },
  { id: 'inflate', label: 'Inflar', desc: 'Expande cada vértice por su normal' },
];

/**
 * Panel de Modelado 3D estilo Blender:
 * - Modo inspección de sub-objetos (Vértices / Aristas / Caras)
 * - Quitar / suavizar bordes: Disolver, Soldar (Weld), Bisel (Bevel), Subdividir, Auto-Smooth
 * - Espejo, Unir mallas, Pivote al suelo y Simplificar
 * - Pinceles de escultura 3D en vivo (Elevar, Hundir, Suavizar, Aplanar, Inflar) con simetría X
 */
export default function ModelingPanel(p: Props) {
  const [bevelAmt, setBevelAmt] = useState(0.08);
  const [dissolveStr, setDissolveStr] = useState(0.03);
  const [smoothAngle, setSmoothAngle] = useState(42);
  const [simplifyRatio, setSimplifyRatio] = useState(0.6);
  const [busy, setBusy] = useState<string | null>(null);

  const node = p.selectedNode;
  const isMesh = node?.kind === 'mesh' && node.primitive !== 'grass' && node.primitive !== 'spawn' && node.primitive !== 'water';
  const meshCount = p.doc.nodes.filter((n) => n.kind === 'mesh' && n.visible && n.primitive !== 'grass' && n.primitive !== 'spawn').length;

  const exec = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try { await fn(); } finally { setBusy(null); }
  };

  return (
    <Panel
      title="Modelado 3D · Blender"
      icon={<Cuboid size={14} />}
      className="flex-1"
      bodyClassName="flex flex-col"
      actions={p.onClose ? (
        <button type="button" onClick={p.onClose} aria-label="Cerrar modelado"
          className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-white/[0.07] hover:text-white">
          <X size={14} />
        </button>
      ) : undefined}
    >
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {/* Crear moldes rápido */}
        <Section title="Añadir moldes y primitivas" icon={<Box size={13} />}>
          <div className="flex gap-1.5">
            <Button variant="primary" size="sm" className="flex-1" onClick={p.onImport}>
              <Upload size={12} /> Importar 3D
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'capsule', 'icosphere', 'tube', 'torusknot', 'wedge', 'terrain'] as Exclude<PrimitiveType, 'model'>[]).map((prim) => (
              <button key={prim} type="button" onClick={() => p.onAddPrimitive(prim)} title={PRIMITIVES[prim].desc}
                className="truncate rounded-md border border-line bg-ink-925 px-1.5 py-1.5 text-[10px] font-medium text-slate-300 hover:border-violet-500/60 hover:bg-violet-600/15 hover:text-white">
                {PRIMITIVE_LABEL[prim]}
              </button>
            ))}
          </div>
        </Section>

        {/* Modo de inspección sub-objeto (Vértices / Aristas / Caras) */}
        <Section title="Inspección de malla (Edit Mode)" icon={<Eye size={13} />}>
          <div className="grid grid-cols-4 gap-1">
            {([
              ['none', 'Objeto'],
              ['vertices', 'Vértices'],
              ['edges', 'Aristas'],
              ['faces', 'Caras'],
            ] as const).map(([mode, label]) => (
              <button key={mode} type="button" onClick={() => p.onEditSubMode(mode)} disabled={!isMesh}
                className={cx('h-7 rounded-md border text-[10px] font-semibold transition-colors disabled:opacity-40',
                  p.editSubMode === mode ? 'border-violet-400 bg-violet-600 text-white shadow-glow' : 'border-line bg-ink-925 text-slate-300 hover:border-line-strong')}>
                {label}
              </button>
            ))}
          </div>
          {isMesh && node && (
            <p className="font-mono text-[10px] text-slate-400">
              «{node.name}» · {(node.vertices ?? 0).toLocaleString('es')} vért · {(node.polygons ?? 0).toLocaleString('es')} tri
            </p>
          )}
        </Section>

        {/* Pinceles de escultura 3D en vivo */}
        <Section title="Moldear figuras (Sculpt 3D)" icon={<Wand2 size={13} />}>
          <div className="grid grid-cols-3 gap-1">
            {SCULPT_BRUSHES.map((b) => (
              <button key={b.id} type="button" onClick={() => p.onSculptBrush(b.id)} disabled={!isMesh && b.id !== 'none'} title={b.desc}
                className={cx('h-7 rounded-md border text-[10px] font-semibold transition-colors disabled:opacity-40',
                  p.sculptBrush === b.id ? 'border-emerald-400 bg-emerald-600 text-white shadow-glow' : 'border-line bg-ink-925 text-slate-300 hover:border-line-strong')}>
                {b.label}
              </button>
            ))}
          </div>
          <Slider label="Tamaño" value={p.sculptRadius} min={0.1} max={4} step={0.05} onChange={p.onSculptRadius} format={(n) => `${n.toFixed(2)} m`} />
          <Slider label="Fuerza" value={p.sculptStrength} min={0.05} max={1} step={0.05} onChange={p.onSculptStrength} format={(n) => `${Math.round(n * 100)}%`} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-300">Simetría en eje X</span>
            <Toggle checked={p.sculptSymmetryX} onChange={p.onSculptSymmetryX} ariaLabel="Simetría X" />
          </div>
          <p className="text-[9.5px] leading-relaxed text-slate-500">
            Elige un pincel y arrastra directamente sobre la malla o terreno en el 3D. Al soltar se guarda en el borrador único (con Ctrl+Z).
          </p>
        </Section>

        {/* Quitar / suavizar bordes y topología */}
        <Section title="Quitar bordes y topología" icon={<Scissors size={13} />}>
          {!isMesh && <p className="text-[10px] text-slate-500">Selecciona una malla para editar sus bordes y geometría.</p>}

          <div className="space-y-1.5 rounded-md border border-line bg-ink-925/60 p-2">
            <Slider label="Disolver" value={dissolveStr} min={0.005} max={0.12} step={0.005} onChange={setDissolveStr} format={(n) => `${(n * 100).toFixed(1)}%`} disabled={!isMesh} />
            <div className="grid grid-cols-2 gap-1.5">
              <Button variant="subtle" size="sm" disabled={!isMesh || busy !== null} onClick={() => void exec('dissolve', () => p.onRunMeshOp('dissolve', dissolveStr))}>
                {busy === 'dissolve' ? <Loader2 size={11} className="animate-spin" /> : <Scissors size={11} />} Quitar bordes
              </Button>
              <Button variant="subtle" size="sm" disabled={!isMesh || busy !== null} onClick={() => void exec('weld', () => p.onRunMeshOp('weld', 0.008))}>
                {busy === 'weld' ? <Loader2 size={11} className="animate-spin" /> : <Layers size={11} />} Soldar (Weld)
              </Button>
            </div>
          </div>

          <div className="space-y-1.5 rounded-md border border-line bg-ink-925/60 p-2">
            <Slider label="Bisel" value={bevelAmt} min={0.02} max={0.28} step={0.01} onChange={setBevelAmt} format={(n) => `${Math.round(n * 100)}%`} disabled={!isMesh} />
            <div className="grid grid-cols-2 gap-1.5">
              <Button variant="subtle" size="sm" disabled={!isMesh || busy !== null} onClick={() => void exec('bevel', () => p.onRunMeshOp('bevel', bevelAmt))}>
                {busy === 'bevel' ? <Loader2 size={11} className="animate-spin" /> : <Grid size={11} />} Bisel / Chaflán
              </Button>
              <Button variant="subtle" size="sm" disabled={!isMesh || busy !== null} onClick={() => void exec('subdivide', () => p.onRunMeshOp('subdivide', 0.28))}>
                {busy === 'subdivide' ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />} Subdividir 4×
              </Button>
            </div>
          </div>

          <div className="space-y-1.5 rounded-md border border-line bg-ink-925/60 p-2">
            <Slider label="Ángulo" value={smoothAngle} min={10} max={120} step={2} onChange={setSmoothAngle} format={(n) => `${Math.round(n)}°`} disabled={!isMesh} />
            <div className="grid grid-cols-2 gap-1.5">
              <Button variant="subtle" size="sm" disabled={!isMesh || busy !== null} onClick={() => void exec('autosmooth', () => p.onRunMeshOp('autosmooth', smoothAngle))}>
                Auto-Smooth
              </Button>
              <Button variant="subtle" size="sm" disabled={!isMesh || busy !== null} onClick={() => void exec('smooth', () => p.onRunMeshOp('smooth', 0.35))}>
                Suavizar malla
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <Button variant="outline" size="sm" disabled={!isMesh || busy !== null} onClick={() => void exec('mirrorX', () => p.onRunMeshOp('mirrorX'))}>
              <FlipHorizontal2 size={11} /> Espejo X
            </Button>
            <Button variant="outline" size="sm" disabled={!isMesh || busy !== null} onClick={() => void exec('pivotGround', () => p.onRunMeshOp('pivotGround'))}>
              <ArrowDownToLine size={11} /> Pivote al suelo
            </Button>
          </div>

          <Button variant="outline" size="sm" className="w-full" disabled={meshCount < 2 || busy !== null}
            onClick={() => void exec('mergeAll', () => p.onRunMeshOp('mergeAll'))}
            title="Une las mallas visibles en un solo objeto (reduce draw calls y mejora FPS)">
            <Merge size={12} /> Unir mallas visibles ({meshCount})
          </Button>
        </Section>

        {/* Simplificación para FPS */}
        <Section title="Optimizar polígonos (GLB)" icon={<Sparkles size={13} />} defaultOpen={false}>
          <Slider label="Detalle" value={simplifyRatio} min={0.15} max={1} step={0.05} onChange={setSimplifyRatio} format={(n) => `${Math.round(n * 100)}%`} disabled={!isMesh} />
          <Button variant="primary" size="sm" className="w-full" disabled={!isMesh || busy !== null}
            onClick={() => void exec('simplify', () => p.onRebuildSimplify(simplifyRatio, true))}>
            {busy === 'simplify' ? <Loader2 size={11} className="animate-spin" /> : null}
            Reconstruir y reducir polígonos
          </Button>
        </Section>
      </div>
    </Panel>
  );
}
