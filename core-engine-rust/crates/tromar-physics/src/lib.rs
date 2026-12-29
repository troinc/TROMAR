//! TROMAR Physics — simulación nativa real en Rapier3D (paso fijo 60 Hz + interpolación).

use std::collections::HashMap;
use glam::{Quat, Vec3};
use hecs::Entity;
use rapier3d::prelude::*;
use tromar_core::{BodyKind, ColliderShape, MeshPrimitive, PhysicsComponent, SceneWorld, Transform};

pub const FIXED_STEP: f32 = 1.0 / 60.0;

struct TrackedBody {
    handle: RigidBodyHandle,
    dynamic: bool,
    prev_pos: Vec3,
    curr_pos: Vec3,
    prev_rot: Quat,
    curr_rot: Quat,
}

/// Mundo físico nativo backed por Rapier3D sin GC y con omisión de cuerpos dormidos.
pub struct PhysicsWorld {
    pub gravity: Vector<Real>,
    pub integration_parameters: IntegrationParameters,
    pub physics_pipeline: PhysicsPipeline,
    pub island_manager: IslandManager,
    pub broad_phase: DefaultBroadPhase,
    pub narrow_phase: NarrowPhase,
    pub rigid_body_set: RigidBodySet,
    pub collider_set: ColliderSet,
    pub impulse_joint_set: ImpulseJointSet,
    pub multibody_joint_set: MultibodyJointSet,
    pub ccd_solver: CCDSolver,
    pub query_pipeline: QueryPipeline,
    bodies: HashMap<Entity, TrackedBody>,
    acc: f32,
}

impl Default for PhysicsWorld {
    fn default() -> Self {
        Self::new(-9.81)
    }
}

impl PhysicsWorld {
    pub fn new(gravity_y: f32) -> Self {
        Self {
            gravity: vector![0.0, gravity_y, 0.0],
            integration_parameters: IntegrationParameters {
                dt: FIXED_STEP,
                ..Default::default()
            },
            physics_pipeline: PhysicsPipeline::new(),
            island_manager: IslandManager::new(),
            broad_phase: DefaultBroadPhase::new(),
            narrow_phase: NarrowPhase::new(),
            rigid_body_set: RigidBodySet::new(),
            collider_set: ColliderSet::new(),
            impulse_joint_set: ImpulseJointSet::new(),
            multibody_joint_set: MultibodyJointSet::new(),
            ccd_solver: CCDSolver::new(),
            query_pipeline: QueryPipeline::new(),
            bodies: HashMap::new(),
            acc: 0.0,
        }
    }

    /// Reconstruye los cuerpos rígidos y colisionadores a partir del ECS `SceneWorld`.
    pub fn rebuild_from_world(&mut self, scene: &SceneWorld, with_ground: bool) {
        self.rigid_body_set = RigidBodySet::new();
        self.collider_set = ColliderSet::new();
        self.island_manager = IslandManager::new();
        self.broad_phase = DefaultBroadPhase::new();
        self.narrow_phase = NarrowPhase::new();
        self.impulse_joint_set = ImpulseJointSet::new();
        self.multibody_joint_set = MultibodyJointSet::new();
        self.bodies.clear();
        self.acc = 0.0;

        if with_ground {
            let ground = RigidBodyBuilder::fixed().translation(vector![0.0, -0.5, 0.0]).build();
            let col = ColliderBuilder::cuboid(60.0, 0.5, 60.0)
                .friction(0.85)
                .restitution(0.1)
                .build();
            let gh = self.rigid_body_set.insert(ground);
            self.collider_set.insert_with_parent(col, gh, &mut self.rigid_body_set);
        }

        for (entity, (tr, prim, phys)) in scene.ecs.query::<(&Transform, &MeshPrimitive, &PhysicsComponent)>().iter() {
            if !phys.enabled {
                continue;
            }
            let rot = tr.quat();
            let isometry = Isometry::from_parts(
                Translation::new(tr.position.x, tr.position.y, tr.position.z),
                rapier3d::na::UnitQuaternion::from_quaternion(rapier3d::na::Quaternion::new(rot.w, rot.x, rot.y, rot.z)),
            );

            let (builder, dynamic) = match phys.kind {
                BodyKind::Dynamic => (RigidBodyBuilder::dynamic().position(isometry), true),
                BodyKind::Kinematic => (RigidBodyBuilder::kinematic_position_based().position(isometry), false),
                BodyKind::Static => (RigidBodyBuilder::fixed().position(isometry), false),
            };
            let handle = self.rigid_body_set.insert(builder.build());

            let he = prim.half_extents(tr.scale);
            let mut cbuilder = match phys.shape {
                ColliderShape::Sphere => ColliderBuilder::ball(he.x.max(he.y).max(he.z).max(0.05)),
                ColliderShape::Capsule => {
                    let r = he.x.max(he.z).max(0.05);
                    let hh = (he.y - r).max(0.02);
                    ColliderBuilder::capsule_y(hh, r)
                }
                ColliderShape::Box => ColliderBuilder::cuboid(he.x.max(0.02), he.y.max(0.02), he.z.max(0.02)),
            };
            cbuilder = cbuilder.friction(phys.friction).restitution(phys.restitution);
            if dynamic {
                cbuilder = cbuilder.mass(phys.mass.max(0.05));
            }
            self.collider_set.insert_with_parent(cbuilder.build(), handle, &mut self.rigid_body_set);

            self.bodies.insert(
                entity,
                TrackedBody {
                    handle,
                    dynamic,
                    prev_pos: tr.position,
                    curr_pos: tr.position,
                    prev_rot: rot,
                    curr_rot: rot,
                },
            );
        }
    }

    pub fn body_count(&self) -> usize {
        self.bodies.len()
    }

    /// Avanza la simulación con acumulador fijo de 60 Hz e interpola poses hacia el ECS.
    pub fn step(&mut self, scene: &mut SceneWorld, dt: f32) {
        self.acc = (self.acc + dt.clamp(0.0, 0.1)).min(0.25);
        let mut stepped = 0;

        while self.acc >= FIXED_STEP && stepped < 5 {
            for tracked in self.bodies.values_mut() {
                if !tracked.dynamic {
                    continue;
                }
                tracked.prev_pos = tracked.curr_pos;
                tracked.prev_rot = tracked.curr_rot;
            }

            self.physics_pipeline.step(
                &self.gravity,
                &self.integration_parameters,
                &mut self.island_manager,
                &mut self.broad_phase,
                &mut self.narrow_phase,
                &mut self.rigid_body_set,
                &mut self.collider_set,
                &mut self.impulse_joint_set,
                &mut self.multibody_joint_set,
                &mut self.ccd_solver,
                Some(&mut self.query_pipeline),
                &(),
                &(),
            );

            for tracked in self.bodies.values_mut() {
                if !tracked.dynamic {
                    continue;
                }
                if let Some(rb) = self.rigid_body_set.get(tracked.handle) {
                    if rb.is_sleeping() {
                        continue;
                    }
                    let t = rb.translation();
                    let r = rb.rotation();
                    tracked.curr_pos = Vec3::new(t.x, t.y, t.z);
                    tracked.curr_rot = Quat::from_xyzw(r.i, r.j, r.k, r.w);
                }
            }

            self.acc -= FIXED_STEP;
            stepped += 1;
        }

        let alpha = (self.acc / FIXED_STEP).clamp(0.0, 1.0);
        for (&entity, tracked) in &self.bodies {
            if !tracked.dynamic {
                continue;
            }
            if let Ok(mut tr) = scene.ecs.get::<&mut Transform>(entity) {
                let p = tracked.prev_pos.lerp(tracked.curr_pos, alpha);
                let q = tracked.prev_rot.slerp(tracked.curr_rot, alpha);
                let (rx, ry, rz) = q.to_euler(glam::EulerRot::XYZ);
                tr.position = p;
                tr.rotation_deg = Vec3::new(rx.to_degrees(), ry.to_degrees(), rz.to_degrees());
            }
        }
    }

    /// Aplica un impulso real a un cuerpo dinámico (para ataques/explosiones/interacción).
    pub fn apply_impulse(&mut self, entity: Entity, impulse: Vec3) -> bool {
        if let Some(tracked) = self.bodies.get(&entity) {
            if let Some(rb) = self.rigid_body_set.get_mut(tracked.handle) {
                if tracked.dynamic {
                    rb.wake_up(true);
                    rb.apply_impulse(vector![impulse.x, impulse.y, impulse.z], true);
                    return true;
                }
            }
        }
        false
    }

    /// Aplica un impulso radial hacia arriba/afuera a todos los cuerpos dinámicos (tecla Espacio en nativo).
    pub fn pulse_all_dynamic(&mut self, strength: f32) {
        for tracked in self.bodies.values() {
            if !tracked.dynamic {
                continue;
            }
            if let Some(rb) = self.rigid_body_set.get_mut(tracked.handle) {
                rb.wake_up(true);
                let t = rb.translation();
                let dir = Vec3::new(t.x, 1.2, t.z).normalize_or_zero();
                rb.apply_impulse(vector![dir.x * strength * 0.5, strength, dir.z * strength * 0.5], true);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dynamic_body_falls_and_hits_floor() {
        let mut scene = SceneWorld::new("phys_test");
        scene.populate_default_demo();
        let mut pw = PhysicsWorld::default();
        pw.rebuild_from_world(&scene, true);
        assert!(pw.body_count() >= 6);

        let ball = scene.id_to_entity["steel_ball"];
        let y0 = scene.ecs.get::<&Transform>(ball).unwrap().position.y;
        for _ in 0..90 {
            pw.step(&mut scene, FIXED_STEP);
        }
        let y1 = scene.ecs.get::<&Transform>(ball).unwrap().position.y;
        assert!(y1 < y0, "la esfera metálica debe caer bajo gravedad ({y0} -> {y1})");
        assert!(y1 > 0.0, "la esfera no debe atravesar el suelo ({y1})");
    }
}
