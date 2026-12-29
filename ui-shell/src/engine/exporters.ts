import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { zipSync } from 'fflate';
import type { MaterialDef, ProjectDoc, ResourceItem, SceneNode } from '../types';
import {
  cloneModelObject, loadTextureFromBytes, parseModelBytes, sanitizeFileName, textToBytes,
} from './assets';
import { buildGeometry } from './geometry';
import { hexToLinearRgb, makeStandardMaterial } from './materials';
import { serializeProject } from './project';

export type ExportFormatId = 'project' | 'glb' | 'obj';
export const EXPORT_STRUCTURES = ['Conservar jerarquía', 'Plano (sin subcarpetas)', 'Agrupado por formato'] as const;
export type ExportStructure = (typeof EXPORT_STRUCTURES)[number];

export const FORMAT_INFO: Record<ExportFormatId, { name: string; short: string; desc: string; ext: string }> = {
  project: { name: 'Proyecto TROMAR', short: 'Proyecto', desc: 'Escena, materiales y recursos embebidos', ext: '.tromar' },
  glb: { name: 'GLB', short: 'GLB', desc: 'glTF 2.0 binario con PBR y texturas', ext: '.glb' },
  obj: { name: 'OBJ + MTL', short: 'OBJ', desc: 'Wavefront OBJ, materiales MTL y texturas', ext: '.obj' },
};

export interface ExportOptions {
  formats: ExportFormatId[];
  structure: ExportStructure;
}

export interface ExportFile { path: string; data: Uint8Array }

export interface PlanEntry {
  path: string;
  isFolder: boolean;
  note?: string;
  bytes?: number;
}

export interface ExportCheck {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'error';
  detail: string;
}

export interface ExportPlan {
  entries: PlanEntry[];
  checks: ExportCheck[];
  blockers: string[];
  totalFiles: number;
  knownBytes: number;
  hasUnknownSizes: boolean;
}

function projectBase(doc: ProjectDoc) {
  return sanitizeFileName(doc.projectName, 'Escena_Principal');
}

/** Nombres y rutas que producirá la exportación para la estructura elegida. */
export function resolveLayout(doc: ProjectDoc, structure: ExportStructure) {
  const base = projectBase(doc);
  const projectPath = structure === 'Agrupado por formato' ? `Proyecto/${base}.tromar` : `${base}.tromar`;
  const glbPath = structure === 'Conservar jerarquía' ? `Modelos/${base}.glb` : structure === 'Agrupado por formato' ? `GLB/${base}.glb` : `${base}.glb`;
  const objDir = structure === 'Conservar jerarquía' ? 'Modelos/OBJ' : structure === 'Agrupado por formato' ? 'OBJ' : '';
  const texPrefix = structure === 'Plano (sin subcarpetas)' ? '' : 'texturas/';
  const pref = (p: string) => (objDir ? `${objDir}/${p}` : p);
  return {
    base,
    projectPath,
    glbPath,
    objPath: pref(`${base}.obj`),
    mtlPath: pref(`${base}.mtl`),
    objDir,
    texPrefix,
    texDir: pref(texPrefix).replace(/\/$/, ''),
    pref,
  };
}

function textureResourcesForDoc(doc: ProjectDoc): { res: ResourceItem; file: string }[] {
  const used = new Set<string>();
  for (const m of doc.materials) {
    if (m.mapResourceId) used.add(m.mapResourceId);
    if (m.normalMapResourceId) used.add(m.normalMapResourceId);
  }
  const out: { res: ResourceItem; file: string }[] = [];
  const names = new Set<string>();
  let i = 0;
  for (const r of doc.resources) {
    if (r.category !== 'Texturas' || !used.has(r.id)) continue;
    i += 1;
    let file = sanitizeFileName(r.name, `textura_${i}.png`);
    if (!/\.[a-z0-9]+$/i.test(file)) file += `.${(r.ext || 'png').toLowerCase()}`;
    let candidate = file, k = 2;
    while (names.has(candidate.toLowerCase())) {
      const ext = file.split('.').pop() ?? 'png';
      candidate = `${file.replace(/\.[^.]+$/, '')}_${k++}.${ext}`;
    }
    names.add(candidate.toLowerCase());
    out.push({ res: r, file: candidate });
  }
  return out;
}

function collectFolders(paths: string[]): string[] {
  const folders = new Set<string>();
  for (const p of paths) {
    const parts = p.split('/');
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'));
  }
  return [...folders];
}

function buildPlanEntries(leaves: Map<string, { note?: string; bytes?: number }>): PlanEntry[] {
  const folderSet = new Set(collectFolders([...leaves.keys()]));
  const children = new Map<string, string[]>();
  const addChild = (parent: string, child: string) => {
    const arr = children.get(parent);
    if (arr) arr.push(child); else children.set(parent, [child]);
  };
  for (const folder of folderSet) addChild(folder.split('/').slice(0, -1).join('/'), folder);
  for (const file of leaves.keys()) addChild(file.split('/').slice(0, -1).join('/'), file);
  for (const arr of children.values()) {
    arr.sort((a, b) => {
      const af = folderSet.has(a) ? 0 : 1, bf = folderSet.has(b) ? 0 : 1;
      if (af !== bf) return af - bf;
      const an = (a.split('/').pop() ?? a).toLowerCase(), bn = (b.split('/').pop() ?? b).toLowerCase();
      return an.localeCompare(bn, 'es');
    });
  }
  const entries: PlanEntry[] = [];
  const walk = (parent: string) => {
    for (const p of children.get(parent) ?? []) {
      const isFolder = folderSet.has(p);
      entries.push({ path: p, isFolder, note: isFolder ? undefined : leaves.get(p)?.note, bytes: isFolder ? undefined : leaves.get(p)?.bytes });
      if (isFolder) walk(p);
    }
  };
  walk('');
  return entries;
}

export function validateProject(doc: ProjectDoc, formats: ExportFormatId[]): ExportCheck[] {
  const checks: ExportCheck[] = [];
  const finite = (v: number) => Number.isFinite(v);

  const badTransform = doc.nodes.some((n) =>
    !finite(n.position.x) || !finite(n.position.y) || !finite(n.position.z)
    || !finite(n.rotation.x) || !finite(n.rotation.y) || !finite(n.rotation.z)
    || !finite(n.scale.x) || !finite(n.scale.y) || !finite(n.scale.z)
    || !n.scale.x || !n.scale.y || !n.scale.z);
  checks.push({
    id: 'transform', label: 'Transformaciones válidas',
    status: badTransform ? 'error' : 'ok',
    detail: badTransform ? 'Hay valores no finitos o escala 0 en algún objeto' : `${doc.nodes.length} nodo(s) con transformaciones finitas`,
  });

  const resIds = new Set(doc.resources.map((r) => r.id));
  const brokenModel = doc.nodes.some((n) => n.kind === 'mesh' && n.primitive === 'model' && (!n.modelResourceId || !resIds.has(n.modelResourceId)));
  const brokenTex = doc.materials.some((m) => (m.mapResourceId && !resIds.has(m.mapResourceId)) || (m.normalMapResourceId && !resIds.has(m.normalMapResourceId)));
  const orphanMat = doc.nodes.some((n) => n.kind === 'mesh' && n.primitive !== 'model' && n.materialId && !doc.materials.some((m) => m.id === n.materialId));
  const refBad = brokenModel || brokenTex || orphanMat || doc.keyframes.some((k) => !doc.nodes.some((n) => n.id === k.nodeId));
  checks.push({
    id: 'refs', label: 'Referencias internas',
    status: refBad ? 'error' : 'ok',
    detail: refBad ? 'Hay modelos, materiales, texturas o keyframes con referencias rotas' : 'Recursos, materiales y keyframes referencian nodos existentes',
  });

  const badScale = doc.nodes.some((n) => n.kind === 'mesh' && n.primitive !== 'model' && Object.values(n.params ?? {}).some((v) => !Number.isFinite(v) || v <= 0));
  checks.push({
    id: 'geometry', label: 'Geometría paramétrica',
    status: badScale ? 'error' : 'ok',
    detail: badScale ? 'Algún parámetro de geometría es inválido' : `${doc.nodes.filter((n) => n.kind === 'mesh').length} malla(s) lista(s) para construir`,
  });

  const empty = doc.nodes.length === 0;
  checks.push({
    id: 'content', label: 'Contenido de escena',
    status: empty ? 'warn' : 'ok',
    detail: empty ? 'La escena está vacía; se exportará sin geometría' : `${doc.nodes.length} objeto(s) · ${doc.keyframes.length} keyframe(s)`,
  });

  const textures = doc.resources.filter((r) => r.category === 'Texturas');
  const models = doc.resources.filter((r) => r.category === 'Modelos');
  checks.push({
    id: 'assets', label: 'Recursos inventariados',
    status: 'ok',
    detail: `${models.length} modelo(s) · ${textures.length} textura(s) · ${doc.materials.length} material(es)`,
  });

  if (formats.includes('glb') && models.some((m) => doc.nodes.some((n) => n.modelResourceId === m.id))) {
    checks.push({
      id: 'glb-models', label: 'Modelos importados en GLB',
      status: 'ok',
      detail: 'Se incluyen con sus mallas y materiales originales',
    });
  }
  if (formats.includes('obj') && models.some((m) => doc.nodes.some((n) => n.modelResourceId === m.id))) {
    checks.push({
      id: 'obj-models', label: 'Modelos importados en OBJ',
      status: 'warn',
      detail: 'OBJ no conserva PBR: los modelos usan un material neutro en el MTL',
    });
  }
  return checks;
}

export function planExport(doc: ProjectDoc, formats: ExportFormatId[], structure: ExportStructure): ExportPlan {
  const layout = resolveLayout(doc, structure);
  const checks = validateProject(doc, formats);
  const sel = new Set(formats);
  const leaves = new Map<string, { note?: string; bytes?: number }>();

  if (sel.has('project')) {
    const bytes = textToBytes(serializeProject(doc)).byteLength;
    leaves.set(layout.projectPath, { note: 'Proyecto completo', bytes });
  }
  if (sel.has('glb')) {
    leaves.set(layout.glbPath, { note: 'glTF 2.0 binario' });
  }
  if (sel.has('obj')) {
    leaves.set(layout.objPath, { note: 'Wavefront OBJ' });
    leaves.set(layout.mtlPath, { note: 'Materiales MTL' });
    for (const { res, file } of textureResourcesForDoc(doc)) {
      leaves.set(layout.pref(`${layout.texPrefix}${file}`), { note: `Textura ${res.ext}`, bytes: res.bytes });
    }
  }
  const entries = buildPlanEntries(leaves);
  let knownBytes = 0;
  let hasUnknownSizes = false;
  for (const leaf of leaves.values()) {
    if (leaf.bytes !== undefined) knownBytes += leaf.bytes;
    else hasUnknownSizes = true;
  }
  return {
    entries,
    checks,
    blockers: checks.filter((c) => c.status === 'error').map((c) => c.label),
    totalFiles: leaves.size,
    knownBytes,
    hasUnknownSizes,
  };
}

/* ---------------- Construcción real de la escena de exportación ---------------- */
interface BuiltScene {
  root: THREE.Group;
  materialNames: Map<string, string>;
  extraMaterials: { name: string; color: string; roughness: number; metalness: number }[];
  cleanup: () => void;
}

const DEG = Math.PI / 180;

async function buildExportScene(doc: ProjectDoc, forObj: boolean): Promise<BuiltScene> {
  const root = new THREE.Group();
  root.name = sanitizeFileName(doc.projectName, 'Escena');
  const cleanupFns: (() => void)[] = [];
  const textureCache = new Map<string, Promise<THREE.Texture | null>>();
  const modelCache = new Map<string, Promise<THREE.Object3D | null>>();

  const getTexture = (id: string | null, srgb: boolean): Promise<THREE.Texture | null> => {
    if (!id) return Promise.resolve(null);
    const key = `${id}:${srgb ? 's' : 'l'}`;
    if (!textureCache.has(key)) {
      const res = doc.resources.find((r) => r.id === id && r.category === 'Texturas');
      const p = res
        ? loadTextureFromBytes(res.data, res.mime, srgb).then((t) => { cleanupFns.push(() => t.dispose()); return t; }).catch(() => null)
        : Promise.resolve(null);
      textureCache.set(key, p);
    }
    return textureCache.get(key)!;
  };
  const getModel = (resId: string | undefined): Promise<THREE.Object3D | null> => {
    if (!resId) return Promise.resolve(null);
    if (!modelCache.has(resId)) {
      const res = doc.resources.find((r) => r.id === resId && r.category === 'Modelos');
      const p = res
        ? parseModelBytes(res.data, res.ext).then((parsed) => parsed.object).catch(() => null)
        : Promise.resolve(null);
      modelCache.set(resId, p);
    }
    return modelCache.get(resId)!;
  };

  /* Nombres seguros y únicos de materiales para OBJ/MTL y GLB */
  const usedNames = new Set<string>();
  const makeUniqueMatName = (raw: string) => {
    let base = sanitizeFileName(raw, 'Material').replace(/[^A-Za-z0-9_\-.()]/g, '_');
    if (!base) base = 'Material';
    let name = base, k = 2;
    while (usedNames.has(name.toLowerCase())) name = `${base}_${k++}`;
    usedNames.add(name.toLowerCase());
    return name;
  };
  const materialNames = new Map<string, string>();
  for (const m of doc.materials) materialNames.set(m.id, makeUniqueMatName(m.name));
  const extraMaterials: BuiltScene['extraMaterials'] = [];

  const fallbackDef = (): MaterialDef => ({
    id: '__default', name: 'Material_01', color: '#a7b0c0', metalness: 0.05, roughness: 0.55, opacity: 1,
    emissive: '#000000', emissiveIntensity: 0, mapResourceId: null, normalMapResourceId: null,
  });
  const threeMats = new Map<string, THREE.MeshStandardMaterial>();
  const getMaterial = async (def: MaterialDef): Promise<THREE.MeshStandardMaterial> => {
    let mat = threeMats.get(def.id);
    if (!mat) {
      const map = await getTexture(def.mapResourceId, true);
      const normalMap = await getTexture(def.normalMapResourceId, false);
      mat = makeStandardMaterial(def, { map, normalMap });
      if (!materialNames.has(def.id)) materialNames.set(def.id, makeUniqueMatName(def.name));
      mat.name = materialNames.get(def.id)!;
      threeMats.set(def.id, mat);
      cleanupFns.push(() => mat!.dispose());
    }
    return mat;
  };

  let neutralMat: THREE.MeshStandardMaterial | null = null;
  const getNeutral = () => {
    if (!neutralMat) {
      const matName = makeUniqueMatName('Importado');
      extraMaterials.push({ name: matName, color: '#9aa3b5', roughness: 0.65, metalness: 0.05 });
      neutralMat = new THREE.MeshStandardMaterial({ color: '#9aa3b5', roughness: 0.65, metalness: 0.05 });
      neutralMat.name = matName;
      cleanupFns.push(() => neutralMat!.dispose());
    }
    return neutralMat;
  };

  const buildOne = async (node: SceneNode): Promise<THREE.Object3D | null> => {
    if (node.kind === 'mesh') {
      if (node.primitive === 'model') {
        const src = await getModel(node.modelResourceId);
        if (!src) return null;
        const cloned = cloneModelObject(src);
        cloned.name = node.name;
        if (forObj) {
          const neutral = getNeutral();
          cloned.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) m.material = neutral;
          });
        }
        return cloned;
      }
      const geo = buildGeometry(node);
      if (!geo) return null;
      cleanupFns.push(() => geo.dispose());
      const def = doc.materials.find((m) => m.id === node.materialId) ?? doc.materials[0] ?? fallbackDef();
      const mat = await getMaterial(def);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = node.name;
      return mesh;
    }
    if (node.kind === 'camera') {
      const cam = new THREE.PerspectiveCamera(node.fov ?? 45, 16 / 9, node.near ?? 0.1, node.far ?? 500);
      cam.name = node.name;
      return cam;
    }
    if (node.kind === 'light') {
      const color = new THREE.Color(node.color ?? '#ffffff');
      const type = node.lightType ?? 'directional';
      let l: THREE.DirectionalLight | THREE.PointLight | THREE.SpotLight;
      if (type === 'point') l = new THREE.PointLight(color, node.intensity ?? 1.5, node.distance ?? 15, 2);
      else if (type === 'spot') l = new THREE.SpotLight(color, node.intensity ?? 1.5, node.distance ?? 25, node.angle ?? 0.5, node.penumbra ?? 0.35, 2);
      else l = new THREE.DirectionalLight(color, node.intensity ?? 1.5);
      l.name = node.name;
      if (!(l instanceof THREE.PointLight)) {
        const target = new THREE.Object3D();
        target.position.set(0, 0, -1);
        l.add(target);
        l.target = target;
      }
      return l;
    }
    const g = new THREE.Group();
    g.name = node.name;
    return g;
  };

  const objMap = new Map<string, THREE.Object3D>();
  const objParents = new Map<string, string | null>();
  for (const node of doc.nodes) {
    const obj = await buildOne(node);
    if (!obj) continue;
    objMap.set(node.id, obj);
    objParents.set(node.id, node.parentId);
    obj.position.set(node.position.x, node.position.y, node.position.z);
    obj.rotation.set(node.rotation.x * DEG, node.rotation.y * DEG, node.rotation.z * DEG, 'XYZ');
    obj.scale.set(node.scale.x || 0.001, node.scale.y || 0.001, node.scale.z || 0.001);
    obj.visible = node.visible;
  }
  const attached = new Set<string>();
  const attach = (id: string) => {
    if (attached.has(id)) return;
    const obj = objMap.get(id);
    if (!obj) return;
    const pid = objParents.get(id) ?? null;
    let parent: THREE.Object3D = root;
    if (pid && objMap.has(pid) && !isAncestor(pid, id, objParents)) {
      attach(pid);
      parent = objMap.get(pid)!;
    }
    parent.add(obj);
    attached.add(id);
  };
  for (const id of objMap.keys()) attach(id);
  root.updateMatrixWorld(true);
  return {
    root, materialNames, extraMaterials,
    cleanup: () => {
      for (const f of cleanupFns) { try { f(); } catch { /* recurso ya liberado */ } }
    },
  };
}

function isAncestor(candidate: string, id: string, parents: Map<string, string | null>): boolean {
  let cur = parents.get(id) ?? null;
  let guard = 0;
  while (cur && guard++ < 1000) {
    if (cur === candidate) return true;
    cur = parents.get(cur) ?? null;
  }
  return cur === candidate;
}

function buildMtl(doc: ProjectDoc, built: BuiltScene, texFileByResId: Map<string, string>, texPrefix: string): string {
  const lines: string[] = ['# TROMAR Engine · materiales exportados a Wavefront MTL', ''];
  const usedIds = new Set<string>();
  for (const node of doc.nodes) {
    if (node.kind === 'mesh' && node.primitive !== 'model' && node.materialId) usedIds.add(node.materialId);
  }
  const fallbackUsed = doc.nodes.some((n) => n.kind === 'mesh' && n.primitive !== 'model' && (!n.materialId || !doc.materials.some((m) => m.id === n.materialId)));
  const defs: MaterialDef[] = [];
  for (const m of doc.materials) if (usedIds.has(m.id) || (m === doc.materials[0] && fallbackUsed)) defs.push(m);
  if (fallbackUsed && !doc.materials.length && doc.nodes.some((n) => n.kind === 'mesh' && n.primitive !== 'model')) {
    defs.push({
      id: '__default', name: 'Material_01', color: '#a7b0c0', metalness: 0.05, roughness: 0.55, opacity: 1,
      emissive: '#000000', emissiveIntensity: 0, mapResourceId: null, normalMapResourceId: null,
    });
  }
  for (const m of defs) {
    const name = built.materialNames.get(m.id) ?? m.name.replace(/\s+/g, '_');
    const [r, g, b] = hexToLinearRgb(m.color);
    const [er, eg, eb] = hexToLinearRgb(m.emissive);
    const ks = 0.04 + m.metalness * 0.6;
    const ns = 10 + (1 - m.roughness) * 900;
    lines.push(`newmtl ${name}`);
    lines.push(`Kd ${r.toFixed(4)} ${g.toFixed(4)} ${b.toFixed(4)}`);
    lines.push('Ka 0.0000 0.0000 0.0000');
    lines.push(`Ks ${ks.toFixed(4)} ${ks.toFixed(4)} ${ks.toFixed(4)}`);
    lines.push(`Ns ${ns.toFixed(1)}`);
    lines.push(`d ${m.opacity.toFixed(4)}`);
    if (m.emissiveIntensity > 0) lines.push(`Ke ${(er * m.emissiveIntensity).toFixed(4)} ${(eg * m.emissiveIntensity).toFixed(4)} ${(eb * m.emissiveIntensity).toFixed(4)}`);
    lines.push('illum 2');
    if (m.mapResourceId && texFileByResId.has(m.mapResourceId)) lines.push(`map_Kd ${texPrefix}${texFileByResId.get(m.mapResourceId)}`);
    if (m.normalMapResourceId && texFileByResId.has(m.normalMapResourceId)) lines.push(`map_Bump ${texPrefix}${texFileByResId.get(m.normalMapResourceId)}`);
    lines.push('');
  }
  for (const extra of built.extraMaterials) {
    const [r, g, b] = hexToLinearRgb(extra.color);
    lines.push(`newmtl ${extra.name}`);
    lines.push(`Kd ${r.toFixed(4)} ${g.toFixed(4)} ${b.toFixed(4)}`);
    lines.push('Ks 0.0600 0.0600 0.0600');
    lines.push('Ns 250.0');
    lines.push('d 1.0000');
    lines.push('illum 2');
    lines.push('');
  }
  return lines.join('\n');
}

export type ExportProgress = (ratio: number, label: string) => void;

/** Genera todos los archivos reales de la exportación (en memoria, listos para ZIP o carpeta). */
export async function generateExportFiles(doc: ProjectDoc, options: ExportOptions, onProgress?: ExportProgress): Promise<ExportFile[]> {
  const layout = resolveLayout(doc, options.structure);
  const formats = options.formats.filter((f, i, a) => a.indexOf(f) === i);
  const files: ExportFile[] = [];
  const total = Math.max(1, formats.length);
  let done = 0;
  const step = (label: string) => {
    done += 1;
    onProgress?.(Math.min(0.94, 0.04 + (done / total) * 0.9), label);
  };

  for (const fmt of formats) {
    if (fmt === 'project') {
      onProgress?.(Math.min(0.9, 0.04 + (done / total) * 0.9), 'Generando proyecto .tromar…');
      files.push({ path: layout.projectPath, data: textToBytes(serializeProject(doc)) });
      step('Proyecto .tromar generado');
    } else if (fmt === 'glb') {
      onProgress?.(Math.min(0.9, 0.04 + (done / total) * 0.9), 'Exportando GLB (glTF 2.0)…');
      const built = await buildExportScene(doc, false);
      try {
        const exporter = new GLTFExporter();
        const result = await exporter.parseAsync(built.root, { binary: true, onlyVisible: true });
        if (!(result instanceof ArrayBuffer)) throw new Error('GLTFExporter no devolvió un binario GLB.');
        files.push({ path: layout.glbPath, data: new Uint8Array(result) });
      } finally {
        built.cleanup();
      }
      step('GLB generado');
    } else if (fmt === 'obj') {
      onProgress?.(Math.min(0.9, 0.04 + (done / total) * 0.9), 'Exportando OBJ + MTL…');
      const built = await buildExportScene(doc, true);
      try {
        const texs = textureResourcesForDoc(doc);
        const texFileByResId = new Map<string, string>();
        for (const { res, file } of texs) texFileByResId.set(res.id, file);
        const exporter = new OBJExporter();
        const objBody = exporter.parse(built.root);
        const mtlName = layout.mtlPath.split('/').pop() ?? `${layout.base}.mtl`;
        const objText = `# TROMAR Engine · Wavefront OBJ\nmtllib ${mtlName}\n${objBody}`;
        const mtlText = buildMtl(doc, built, texFileByResId, layout.texPrefix);
        files.push({ path: layout.objPath, data: textToBytes(objText) });
        files.push({ path: layout.mtlPath, data: textToBytes(mtlText) });
        for (const { res, file } of texs) {
          files.push({ path: layout.pref(`${layout.texPrefix}${file}`), data: res.data });
        }
      } finally {
        built.cleanup();
      }
      step('OBJ + MTL generados');
    }
  }
  onProgress?.(1, 'Archivos listos');
  return files;
}

/** Empaqueta los archivos en un ZIP real. */
export function zipExportFiles(files: ExportFile[]): Uint8Array {
  const record: Record<string, Uint8Array> = {};
  for (const f of files) record[f.path] = f.data;
  return zipSync(record, { level: 6 });
}

/** Exporta un único nodo (y sus hijos) a GLB u OBJ real para descarga directa. */
export async function exportSingleNode(
  doc: ProjectDoc,
  nodeId: string,
  format: 'glb' | 'obj',
): Promise<{ filename: string; bytes: Uint8Array; mime: string }> {
  const target = doc.nodes.find((n) => n.id === nodeId);
  if (!target) throw new Error('Objeto no encontrado.');
  const ids = new Set<string>();
  const collect = (id: string) => {
    ids.add(id);
    for (const n of doc.nodes) if (n.parentId === id) collect(n.id);
  };
  collect(nodeId);
  const subDoc: ProjectDoc = {
    ...doc,
    projectName: sanitizeFileName(target.name, 'modelo'),
    nodes: doc.nodes.filter((n) => ids.has(n.id)).map((n) => (n.id === nodeId ? { ...n, parentId: null } : n)),
  };
  const base = sanitizeFileName(target.name, 'modelo');
  const built = await buildExportScene(subDoc, format === 'obj');
  try {
    if (format === 'glb') {
      const exporter = new GLTFExporter();
      const result = await exporter.parseAsync(built.root, { binary: true, onlyVisible: false });
      if (!(result instanceof ArrayBuffer)) throw new Error('GLTFExporter no devolvió un binario GLB.');
      return { filename: `${base}.glb`, bytes: new Uint8Array(result), mime: 'model/gltf-binary' };
    }
    const exporter = new OBJExporter();
    const objText = `# TROMAR Engine · Wavefront OBJ (${target.name})\n${exporter.parse(built.root)}`;
    return { filename: `${base}.obj`, bytes: textToBytes(objText), mime: 'text/plain' };
  } finally {
    built.cleanup();
  }
}

/** Escribe los archivos reales en una carpeta del sistema (File System Access API). */
export async function writeFilesToDirectory(
  dir: FileSystemDirectoryHandle,
  files: ExportFile[],
  onProgress?: (ratio: number, label: string) => void,
): Promise<void> {
  const dirCache = new Map<string, FileSystemDirectoryHandle>();
  dirCache.set('', dir);
  const getDir = async (path: string): Promise<FileSystemDirectoryHandle> => {
    if (dirCache.has(path)) return dirCache.get(path)!;
    const parts = path.split('/');
    const name = parts.pop()!;
    const parent = await getDir(parts.join('/'));
    const h = await parent.getDirectoryHandle(name, { create: true });
    dirCache.set(path, h);
    return h;
  };
  let i = 0;
  for (const f of files) {
    const parts = f.path.split('/');
    const name = parts.pop()!;
    const folder = await getDir(parts.join('/'));
    const handle = await folder.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(f.data as unknown as BufferSource);
    await writable.close();
    i += 1;
    onProgress?.(i / files.length, `Escribiendo ${f.path}`);
  }
}
