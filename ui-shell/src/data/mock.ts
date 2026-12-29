import type { ConsoleEntry, FileNode, ResourceItem, SceneNode } from '../types';

/** Escena inicial: completamente vacía. El usuario crea sus objetos con «+ Añadir». */
export function createEmptyScene(): SceneNode[] {
  return [];
}

/** Recursos del proyecto: vacío hasta que el usuario importe o cree contenido. */
export const mockResources: ResourceItem[] = [];

/** Consola: sin registros iniciales; solo se llena con la actividad del usuario. */
export const initialLogs: ConsoleEntry[] = [];

/** Carpeta del proyecto vacía (sin archivos ni subcarpetas de ejemplo). */
export const projectFiles: FileNode = {
  name: 'Proyecto_Tromar', type: 'folder', children: [],
};

export const MATERIALS = ['Material_01'];
export const TAGS = ['Sin etiqueta', 'Escena', 'Player', 'NPC', 'Arquitectura', 'Entorno', 'Iluminación', 'VFX', 'Cámara'];
export const LAYERS = ['Default', 'Personajes', 'Escenario', 'Estructuras', 'Terreno', 'Luces', 'Cámaras', 'Efectos', 'Colisión'];
export const ANIMATIONS = ['Ninguna', 'Reposo'];
export const ANIM_CONTROLLERS = ['Ninguno'];
export const COLLISION_SHAPES = ['Caja', 'Esfera', 'Cápsula', 'Altura (Heightfield)', 'Malla convexa'];
