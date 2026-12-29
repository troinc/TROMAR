//! TROMAR Core — ECS real (`hecs`), transformaciones (`glam`) y cargador `.tromar` v1.

use std::collections::HashMap;
use glam::{EulerRot, Mat4, Quat, Vec3};
use hecs::{Entity, World as HecsWorld};
use serde::{Deserialize, Serialize};

/// Transformación local de una entidad (espejo exacto de `TransformState` en `ui-shell`).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Transform {
    pub position: Vec3,
    /// Rotación en grados XYZ.
    pub rotation_deg: Vec3,
    pub scale: Vec3,
}

impl Default for Transform {
    fn default() -> Self {
        Self {
            position: Vec3::ZERO,
            rotation_deg: Vec3::ZERO,
            scale: Vec3::ONE,
        }
    }
}

impl Transform {
    pub fn quat(&self) -> Quat {
        Quat::from_euler(
            EulerRot::XYZ,
            self.rotation_deg.x.to_radians(),
            self.rotation_deg.y.to_radians(),
            self.rotation_deg.z.to_radians(),
        )
    }

    pub fn matrix(&self) -> Mat4 {
        Mat4::from_scale_rotation_translation(self.scale.max(Vec3::splat(0.001)), self.quat(), self.position)
    }
}

/// Tipo de superficie física/visual (determina chispas, rebote y sonido).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum SurfaceType {
    Cardboard,
    Metal,
    Wood,
    Rubber,
    Ceramic,
    #[default]
    Stone,
}

impl SurfaceType {
    pub fn from_hint(raw: Option<&str>, name: &str, metalness: f32) -> Self {
        if let Some(s) = raw {
            return match s.to_ascii_lowercase().as_str() {
                "cardboard" => Self::Cardboard,
                "metal" => Self::Metal,
                "wood" => Self::Wood,
                "rubber" => Self::Rubber,
                "ceramic" => Self::Ceramic,
                _ => Self::Stone,
            };
        }
        let n = name.to_ascii_lowercase();
        if n.contains("carton") || n.contains("caja") {
            Self::Cardboard
        } else if n.contains("metal") || n.contains("acero") || n.contains("diana") || metalness >= 0.55 {
            Self::Metal
        } else if n.contains("goma") || n.contains("bola") {
            Self::Rubber
        } else if n.contains("madera") {
            Self::Wood
        } else {
            Self::Stone
        }
    }

    pub fn emits_sparks(self) -> bool {
        matches!(self, Self::Metal)
    }
}

/// Material PBR nativo almacenado en el mundo.
#[derive(Debug, Clone)]
pub struct MaterialData {
    pub id: String,
    pub name: String,
    pub color: [f32; 3],
    pub metalness: f32,
    pub roughness: f32,
    pub opacity: f32,
    pub emissive: [f32; 3],
    pub emissive_intensity: f32,
    pub surface: SurfaceType,
}

impl Default for MaterialData {
    fn default() -> Self {
        Self {
            id: "default".into(),
            name: "Base".into(),
            color: [0.65, 0.69, 0.75],
            metalness: 0.05,
            roughness: 0.6,
            opacity: 1.0,
            emissive: [0.0; 3],
            emissive_intensity: 0.0,
            surface: SurfaceType::Stone,
        }
    }
}

/// Primitiva geométrica paramétrica para el renderer y los colisionadores.
#[derive(Debug, Clone)]
pub enum MeshPrimitive {
    Box { width: f32, height: f32, depth: f32 },
    Sphere { radius: f32 },
    Cylinder { radius: f32, height: f32 },
    Cone { radius: f32, height: f32 },
    Capsule { radius: f32, height: f32 },
    Plane { width: f32, depth: f32 },
    Torus { radius: f32, tube: f32 },
}

impl MeshPrimitive {
    pub fn half_extents(&self, scale: Vec3) -> Vec3 {
        let s = scale.abs().max(Vec3::splat(0.001));
        match *self {
            Self::Box { width, height, depth } => Vec3::new(width * 0.5, height * 0.5, depth * 0.5) * s,
            Self::Sphere { radius } => Vec3::splat(radius) * s,
            Self::Cylinder { radius, height } | Self::Cone { radius, height } => Vec3::new(radius, height * 0.5, radius) * s,
            Self::Capsule { radius, height } => Vec3::new(radius, height * 0.5 + radius, radius) * s,
            Self::Plane { width, depth } => Vec3::new(width * 0.5, 0.05, depth * 0.5) * s,
            Self::Torus { radius, tube } => Vec3::new(radius + tube, tube, radius + tube) * s,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BodyKind {
    Static,
    Dynamic,
    Kinematic,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ColliderShape {
    Box,
    Sphere,
    Capsule,
}

/// Componente físico en el ECS.
#[derive(Debug, Clone, Copy)]
pub struct PhysicsComponent {
    pub enabled: bool,
    pub kind: BodyKind,
    pub shape: ColliderShape,
    pub mass: f32,
    pub friction: f32,
    pub restitution: f32,
}

/// Componente de luz en el ECS.
#[derive(Debug, Clone)]
pub struct LightComponent {
    pub color: [f32; 3],
    pub intensity: f32,
    pub is_directional: bool,
}

/// Identificador estable (string original `.tromar` + nombre visible).
#[derive(Debug, Clone)]
pub struct NodeMeta {
    pub source_id: String,
    pub name: String,
    pub visible: bool,
}

#[derive(Debug, Clone)]
pub struct MaterialRef {
    pub material_id: Option<String>,
}

/// Escena ECS de TROMAR (dueña de entidades, materiales y mapeo de IDs).
pub struct SceneWorld {
    pub project_name: String,
    pub ecs: HecsWorld,
    pub materials: HashMap<String, MaterialData>,
    pub id_to_entity: HashMap<String, Entity>,
    pub sun_dir: Vec3,
    pub sun_color: [f32; 3],
    pub sun_intensity: f32,
    pub sky_top: [f32; 3],
    pub sky_horizon: [f32; 3],
    pub sky_bottom: [f32; 3],
}

impl Default for SceneWorld {
    fn default() -> Self {
        Self::new("TROMAR_Scene")
    }
}

impl SceneWorld {
    pub fn new(project_name: impl Into<String>) -> Self {
        Self {
            project_name: project_name.into(),
            ecs: HecsWorld::new(),
            materials: HashMap::new(),
            id_to_entity: HashMap::new(),
            sun_dir: Vec3::new(0.45, 0.72, -0.52).normalize(),
            sun_color: [1.0, 0.88, 0.72],
            sun_intensity: 2.4,
            sky_top: [0.06, 0.08, 0.14],
            sky_horizon: [0.18, 0.22, 0.31],
            sky_bottom: [0.08, 0.10, 0.15],
        }
    }

    pub fn entity_count(&self) -> usize {
        self.ecs.len() as usize
    }

    pub fn material_for(&self, mat_id: Option<&str>) -> MaterialData {
        if let Some(id) = mat_id {
            if let Some(m) = self.materials.get(id) {
                return m.clone();
            }
        }
        MaterialData::default()
    }

    /// Crea una escena demo mínima para pruebas o arranque sin archivo `.tromar`.
    pub fn populate_default_demo(&mut self) {
        self.ecs.clear();
        self.materials.clear();
        self.id_to_entity.clear();

        self.materials.insert(
            "floor".into(),
            MaterialData {
                id: "floor".into(),
                name: "Plataforma".into(),
                color: [0.22, 0.26, 0.32],
                metalness: 0.05,
                roughness: 0.88,
                surface: SurfaceType::Stone,
                ..Default::default()
            },
        );
        self.materials.insert(
            "cardboard".into(),
            MaterialData {
                id: "cardboard".into(),
                name: "Caja_Carton".into(),
                color: [0.78, 0.61, 0.42],
                metalness: 0.0,
                roughness: 0.92,
                surface: SurfaceType::Cardboard,
                ..Default::default()
            },
        );
        self.materials.insert(
            "metal".into(),
            MaterialData {
                id: "metal".into(),
                name: "Acero".into(),
                color: [0.80, 0.84, 0.89],
                metalness: 0.95,
                roughness: 0.18,
                surface: SurfaceType::Metal,
                ..Default::default()
            },
        );
        self.materials.insert(
            "rubber".into(),
            MaterialData {
                id: "rubber".into(),
                name: "Goma".into(),
                color: [0.92, 0.24, 0.24],
                metalness: 0.0,
                roughness: 0.52,
                surface: SurfaceType::Rubber,
                ..Default::default()
            },
        );

        let floor = self.ecs.spawn((
            NodeMeta { source_id: "floor".into(), name: "Plataforma".into(), visible: true },
            Transform { position: Vec3::new(0.0, -0.25, 0.0), ..Default::default() },
            MeshPrimitive::Box { width: 22.0, height: 0.5, depth: 22.0 },
            MaterialRef { material_id: Some("floor".into()) },
            PhysicsComponent {
                enabled: true,
                kind: BodyKind::Static,
                shape: ColliderShape::Box,
                mass: 1.0,
                friction: 0.85,
                restitution: 0.2,
            },
        ));
        self.id_to_entity.insert("floor".into(), floor);

        for i in 0..4 {
            let id = format!("box_{i}");
            let e = self.ecs.spawn((
                NodeMeta { source_id: id.clone(), name: format!("Caja_Carton_{}", i + 1), visible: true },
                Transform { position: Vec3::new(-2.0 + (i as f32) * 1.15, 0.6 + (i as f32) * 0.9, -1.0), ..Default::default() },
                MeshPrimitive::Box { width: 1.0, height: 1.0, depth: 1.0 },
                MaterialRef { material_id: Some("cardboard".into()) },
                PhysicsComponent {
                    enabled: true,
                    kind: BodyKind::Dynamic,
                    shape: ColliderShape::Box,
                    mass: 0.8,
                    friction: 0.72,
                    restitution: 0.14,
                },
            ));
            self.id_to_entity.insert(id, e);
        }

        let sphere = self.ecs.spawn((
            NodeMeta { source_id: "steel_ball".into(), name: "Esfera_Acero".into(), visible: true },
            Transform { position: Vec3::new(2.2, 2.2, -1.5), ..Default::default() },
            MeshPrimitive::Sphere { radius: 0.65 },
            MaterialRef { material_id: Some("metal".into()) },
            PhysicsComponent {
                enabled: true,
                kind: BodyKind::Dynamic,
                shape: ColliderShape::Sphere,
                mass: 3.5,
                friction: 0.5,
                restitution: 0.35,
            },
        ));
        self.id_to_entity.insert("steel_ball".into(), sphere);

        let ball = self.ecs.spawn((
            NodeMeta { source_id: "rubber_ball".into(), name: "Bola_Goma".into(), visible: true },
            Transform { position: Vec3::new(0.4, 3.6, 1.2), ..Default::default() },
            MeshPrimitive::Sphere { radius: 0.5 },
            MaterialRef { material_id: Some("rubber".into()) },
            PhysicsComponent {
                enabled: true,
                kind: BodyKind::Dynamic,
                shape: ColliderShape::Sphere,
                mass: 0.9,
                friction: 0.35,
                restitution: 0.88,
            },
        ));
        self.id_to_entity.insert("rubber_ball".into(), ball);
    }

    /// Parsea un archivo `.tromar` (JSON v1 exportado por `ui-shell`) y puebla el ECS real.
    pub fn load_from_tromar_json(json: &str) -> Result<Self, String> {
        let doc: TromarFile = serde_json::from_str(json).map_err(|e| format!("JSON .tromar inválido: {e}"))?;
        let mut world = SceneWorld::new(doc.project_name.unwrap_or_else(|| "Proyecto_Tromar".into()));

        if let Some(w) = doc.world {
            if let Some(top) = w.sky_top.as_deref() { world.sky_top = parse_hex_linear(top); }
            if let Some(hor) = w.sky_horizon.as_deref() { world.sky_horizon = parse_hex_linear(hor); }
            if let Some(bot) = w.sky_bottom.as_deref() { world.sky_bottom = parse_hex_linear(bot); }
            if let Some(col) = w.sun_color.as_deref() { world.sun_color = parse_hex_linear(col); }
            if let Some(i) = w.sun_intensity { world.sun_intensity = i.clamp(0.1, 12.0); }
            let az = w.sun_azimuth.unwrap_or(145.0).to_radians();
            let el = w.sun_elevation.unwrap_or(28.0).to_radians();
            world.sun_dir = Vec3::new(el.cos() * az.sin(), el.sin().max(0.08), el.cos() * az.cos()).normalize();
        }

        for m in doc.materials.unwrap_or_default() {
            let color = parse_hex_linear(&m.color);
            let emissive = parse_hex_linear(m.emissive.as_deref().unwrap_or("#000000"));
            let metalness = m.metalness.unwrap_or(0.05).clamp(0.0, 1.0);
            let surface = SurfaceType::from_hint(m.surface_type.as_deref(), &m.name, metalness);
            world.materials.insert(
                m.id.clone(),
                MaterialData {
                    id: m.id,
                    name: m.name,
                    color,
                    metalness,
                    roughness: m.roughness.unwrap_or(0.6).clamp(0.04, 1.0),
                    opacity: m.opacity.unwrap_or(1.0).clamp(0.0, 1.0),
                    emissive,
                    emissive_intensity: m.emissive_intensity.unwrap_or(0.0).max(0.0),
                    surface,
                },
            );
        }

        for n in doc.nodes {
            let visible = n.visible.unwrap_or(true);
            let pos = n.position.map(|v| Vec3::new(v.x, v.y, v.z)).unwrap_or(Vec3::ZERO);
            let rot = n.rotation.map(|v| Vec3::new(v.x, v.y, v.z)).unwrap_or(Vec3::ZERO);
            let scale = n.scale.map(|v| Vec3::new(v.x, v.y, v.z)).unwrap_or(Vec3::ONE);
            let transform = Transform { position: pos, rotation_deg: rot, scale };
            let meta = NodeMeta { source_id: n.id.clone(), name: n.name.clone(), visible };

            let kind = n.kind.as_deref().unwrap_or("mesh");
            let entity = if kind == "light" {
                let col = parse_hex_linear(n.color.as_deref().unwrap_or("#ffffff"));
                let is_dir = n.light_type.as_deref().unwrap_or("point") == "directional";
                world.ecs.spawn((
                    meta,
                    transform,
                    LightComponent {
                        color: col,
                        intensity: n.intensity.unwrap_or(1.5).max(0.0),
                        is_directional: is_dir,
                    },
                ))
            } else if kind == "mesh" {
                let prim = n.primitive.as_deref().unwrap_or("box");
                if prim == "grass" || prim == "water" || prim == "spawn" {
                    continue;
                }
                let p = n.params.unwrap_or_default();
                let mesh_prim = match prim {
                    "sphere" | "icosphere" => MeshPrimitive::Sphere { radius: p.radius.unwrap_or(0.5) },
                    "cylinder" => MeshPrimitive::Cylinder {
                        radius: p.radius_bottom.or(p.radius_top).or(p.radius).unwrap_or(0.5),
                        height: p.height.unwrap_or(1.0),
                    },
                    "cone" => MeshPrimitive::Cone {
                        radius: p.radius.or(p.radius_bottom).unwrap_or(0.5),
                        height: p.height.unwrap_or(1.0),
                    },
                    "capsule" => MeshPrimitive::Capsule {
                        radius: p.radius.unwrap_or(0.35),
                        height: p.height.unwrap_or(1.0),
                    },
                    "plane" | "terrain" => MeshPrimitive::Plane {
                        width: p.width.or(p.size).unwrap_or(10.0),
                        depth: p.depth.or(p.size).unwrap_or(10.0),
                    },
                    "torus" | "torusknot" => MeshPrimitive::Torus {
                        radius: p.radius.unwrap_or(0.6),
                        tube: p.tube.unwrap_or(0.18),
                    },
                    _ => MeshPrimitive::Box {
                        width: p.width.unwrap_or(1.0),
                        height: p.height.unwrap_or(1.0),
                        depth: p.depth.unwrap_or(1.0),
                    },
                };

                let phys_kind = match n.physics_type.as_deref().unwrap_or("Dinámica") {
                    "Estática" => BodyKind::Static,
                    "Cinemática" => BodyKind::Kinematic,
                    _ => BodyKind::Dynamic,
                };
                let col_shape = match n.collision_shape.as_deref().unwrap_or("Caja") {
                    "Esfera" => ColliderShape::Sphere,
                    "Cápsula" => ColliderShape::Capsule,
                    _ => ColliderShape::Box,
                };

                world.ecs.spawn((
                    meta,
                    transform,
                    mesh_prim,
                    MaterialRef { material_id: n.material_id },
                    PhysicsComponent {
                        enabled: n.physics_enabled.unwrap_or(false),
                        kind: phys_kind,
                        shape: col_shape,
                        mass: n.mass.unwrap_or(1.0).max(0.01),
                        friction: n.friction.unwrap_or(0.55).clamp(0.0, 2.0),
                        restitution: n.restitution.unwrap_or(0.3).clamp(0.0, 1.0),
                    },
                ))
            } else {
                world.ecs.spawn((meta, transform))
            };
            world.id_to_entity.insert(n.id, entity);
        }

        Ok(world)
    }
}

/// Convierte `#rrggbb` sRGB a RGB lineal para shaders PBR WGSL.
pub fn parse_hex_linear(hex: &str) -> [f32; 3] {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() < 6 {
        return [0.7, 0.7, 0.7];
    }
    let parse = |range: std::ops::Range<usize>| -> f32 {
        u8::from_str_radix(&clean[range], 16).unwrap_or(180) as f32 / 255.0
    };
    let srgb_to_lin = |c: f32| {
        if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
    };
    [srgb_to_lin(parse(0..2)), srgb_to_lin(parse(2..4)), srgb_to_lin(parse(4..6))]
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TromarFile {
    project_name: Option<String>,
    nodes: Vec<TromarNode>,
    materials: Option<Vec<TromarMaterial>>,
    world: Option<TromarWorld>,
}

#[derive(Deserialize)]
struct Vec3Json {
    x: f32,
    y: f32,
    z: f32,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NodeParamsJson {
    width: Option<f32>,
    height: Option<f32>,
    depth: Option<f32>,
    size: Option<f32>,
    radius: Option<f32>,
    radius_top: Option<f32>,
    radius_bottom: Option<f32>,
    tube: Option<f32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TromarNode {
    id: String,
    name: String,
    kind: Option<String>,
    visible: Option<bool>,
    position: Option<Vec3Json>,
    rotation: Option<Vec3Json>,
    scale: Option<Vec3Json>,
    primitive: Option<String>,
    params: Option<NodeParamsJson>,
    material_id: Option<String>,
    physics_enabled: Option<bool>,
    physics_type: Option<String>,
    collision_shape: Option<String>,
    mass: Option<f32>,
    friction: Option<f32>,
    restitution: Option<f32>,
    light_type: Option<String>,
    color: Option<String>,
    intensity: Option<f32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TromarMaterial {
    id: String,
    name: String,
    color: String,
    metalness: Option<f32>,
    roughness: Option<f32>,
    opacity: Option<f32>,
    emissive: Option<String>,
    emissive_intensity: Option<f32>,
    surface_type: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TromarWorld {
    sky_top: Option<String>,
    sky_horizon: Option<String>,
    sky_bottom: Option<String>,
    sun_color: Option<String>,
    sun_intensity: Option<f32>,
    sun_azimuth: Option<f32>,
    sun_elevation: Option<f32>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn demo_scene_populates_ecs() {
        let mut w = SceneWorld::new("test");
        w.populate_default_demo();
        assert!(w.entity_count() >= 7);
        assert!(w.materials.get("cardboard").unwrap().surface == SurfaceType::Cardboard);
        assert!(!w.materials.get("cardboard").unwrap().surface.emits_sparks());
        assert!(w.materials.get("metal").unwrap().surface.emits_sparks());
    }

    #[test]
    fn parses_tromar_json_v1() {
        let sample = r##"{
            "format":"tromar-project","version":1,"projectName":"Test",
            "nodes":[{"id":"n1","name":"Caja","kind":"mesh","primitive":"box","params":{"width":2,"height":1,"depth":2},"position":{"x":0,"y":2,"z":0},"physicsEnabled":true,"physicsType":"Dinámica","collisionShape":"Caja","mass":1.5,"materialId":"m1"}],
            "materials":[{"id":"m1","name":"Caja_Carton","color":"#caa070","metalness":0,"roughness":0.92,"surfaceType":"cardboard"}]
        }"##;
        let w = SceneWorld::load_from_tromar_json(sample).unwrap();
        assert_eq!(w.project_name, "Test");
        assert_eq!(w.entity_count(), 1);
        let e = w.id_to_entity["n1"];
        let t = w.ecs.get::<&Transform>(e).unwrap();
        assert_eq!(t.position.y, 2.0);
    }
}
