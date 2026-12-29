import type { LightType, PhysicsType } from '../types';

export const TAGS = [
  'Sin etiqueta',
  'Escena',
  'Player',
  'NPC',
  'Enemigo',
  'Aliado',
  'Jefe (Boss)',
  'Interactuable',
  'Recogible',
  'Proyectil',
  'Vehículo',
  'Arquitectura',
  'Entorno',
  'Decoración',
  'Obstáculo',
  'Iluminación',
  'Cámara',
  'Física',
  'Spawn',
  'Trigger / Zona',
];

export const LAYERS = ['Default', 'Escenario', 'Estructuras', 'Terreno', 'Luces', 'Cámaras', 'Física'];

export const COLLISION_SHAPES = ['Caja', 'Esfera', 'Cápsula', 'Malla (trimesh)'];

export const PHYSICS_TYPES: PhysicsType[] = ['Estática', 'Dinámica', 'Cinemática'];

export const LIGHT_TYPES: { value: LightType; label: string }[] = [
  { value: 'directional', label: 'Direccional' },
  { value: 'point', label: 'Puntual' },
  { value: 'spot', label: 'Foco' },
];

export const LIGHT_LABEL: Record<LightType, string> = {
  directional: 'Direccional',
  point: 'Puntual',
  spot: 'Foco',
};
