//! TROMAR Bridge — frontera C-ABI real (`cdylib` / `rlib`) conectando:
//! - `tromar-core` (ECS `hecs` + cargador `.tromar` JSON)
//! - `tromar-physics` (Rapier3D nativo a paso fijo 60 Hz)
//! - `tromar-render` (wgpu PBR Vulkan / DX12 / Metal / WebGPU)

use std::ffi::CStr;
use std::os::raw::c_char;
use glam::Vec3;
use tromar_core::{SceneWorld, Transform};
use tromar_physics::PhysicsWorld;
use tromar_render::Renderer;

pub struct Engine {
    pub world: SceneWorld,
    pub physics: PhysicsWorld,
    pub renderer: Option<Renderer>,
}

impl Engine {
    pub fn new() -> Self {
        let mut world = SceneWorld::new("TROMAR_Native");
        world.populate_default_demo();
        let mut physics = PhysicsWorld::default();
        physics.rebuild_from_world(&world, true);
        Self { world, physics, renderer: None }
    }

    pub fn load_tromar_json(&mut self, json: &str) -> Result<usize, String> {
        let loaded = SceneWorld::load_from_tromar_json(json)?;
        self.physics.rebuild_from_world(&loaded, true);
        let count = loaded.entity_count();
        self.world = loaded;
        Ok(count)
    }
}

impl Default for Engine {
    fn default() -> Self {
        Self::new()
    }
}

/// Crea una instancia del motor nativo (ECS + Rapier3D listo).
#[no_mangle]
pub extern "C" fn tromar_create() -> *mut Engine {
    Box::into_raw(Box::new(Engine::new()))
}

/// Libera la instancia creada por `tromar_create`.
/// # Safety
/// `engine` debe provenir de `tromar_create` y no volver a usarse.
#[no_mangle]
pub unsafe extern "C" fn tromar_shutdown(engine: *mut Engine) {
    if !engine.is_null() {
        drop(Box::from_raw(engine));
    }
}

/// Carga un archivo `.tromar` (UTF-8 JSON) en el ECS y reconstruye Rapier3D.
/// Devuelve el número de entidades cargadas, o `-1` en caso de error.
/// # Safety
/// `engine` y `json_utf8` deben ser punteros válidos durante la llamada.
#[no_mangle]
pub unsafe extern "C" fn tromar_load_tromar_json(engine: *mut Engine, json_utf8: *const c_char) -> i64 {
    if engine.is_null() || json_utf8.is_null() {
        return -1;
    }
    let Ok(s) = CStr::from_ptr(json_utf8).to_str() else {
        return -1;
    };
    match (*engine).load_tromar_json(s) {
        Ok(n) => n as i64,
        Err(_) => -1,
    }
}

/// # Safety
/// `engine` debe ser un puntero válido o nulo.
#[no_mangle]
pub unsafe extern "C" fn tromar_entity_count(engine: *const Engine) -> u64 {
    if engine.is_null() {
        return 0;
    }
    (*engine).world.entity_count() as u64
}

/// # Safety
/// `engine` debe ser un puntero válido o nulo.
#[no_mangle]
pub unsafe extern "C" fn tromar_body_count(engine: *const Engine) -> u64 {
    if engine.is_null() {
        return 0;
    }
    (*engine).physics.body_count() as u64
}

/// Avanza el mundo físico Rapier3D (paso fijo 60 Hz + interpolación).
/// # Safety
/// `engine` debe ser un puntero válido o nulo.
#[no_mangle]
pub unsafe extern "C" fn tromar_step_physics(engine: *mut Engine, dt: f32) {
    if engine.is_null() {
        return;
    }
    let eng = &mut *engine;
    eng.physics.step(&mut eng.world, dt);
}

/// Aplica un impulso a un nodo identificado por su ID de string `.tromar`.
/// # Safety
/// `engine` y `node_id` deben ser punteros válidos durante la llamada.
#[no_mangle]
pub unsafe extern "C" fn tromar_apply_impulse(
    engine: *mut Engine,
    node_id: *const c_char,
    ix: f32,
    iy: f32,
    iz: f32,
) -> bool {
    if engine.is_null() || node_id.is_null() {
        return false;
    }
    let Ok(id) = CStr::from_ptr(node_id).to_str() else {
        return false;
    };
    let eng = &mut *engine;
    if let Some(&entity) = eng.world.id_to_entity.get(id) {
        eng.physics.apply_impulse(entity, Vec3::new(ix, iy, iz))
    } else {
        false
    }
}

/// Lee posición + rotación (en grados) de un nodo hacia `out6 = [px, py, pz, rx, ry, rz]`.
/// # Safety
/// `engine`, `node_id` y `out6` deben ser punteros válidos.
#[no_mangle]
pub unsafe extern "C" fn tromar_get_transform(
    engine: *const Engine,
    node_id: *const c_char,
    out6: *mut f32,
) -> bool {
    if engine.is_null() || node_id.is_null() || out6.is_null() {
        return false;
    }
    let Ok(id) = CStr::from_ptr(node_id).to_str() else {
        return false;
    };
    let eng = &*engine;
    let Some(&entity) = eng.world.id_to_entity.get(id) else {
        return false;
    };
    let Ok(tr) = eng.world.ecs.get::<&Transform>(entity) else {
        return false;
    };
    let slice = std::slice::from_raw_parts_mut(out6, 6);
    slice[0] = tr.position.x;
    slice[1] = tr.position.y;
    slice[2] = tr.position.z;
    slice[3] = tr.rotation_deg.x;
    slice[4] = tr.rotation_deg.y;
    slice[5] = tr.rotation_deg.z;
    true
}

/// Inicializa el renderer `wgpu` headless (Vulkan/DX12/Metal). Devuelve `true` si tuvo éxito.
/// # Safety
/// `engine` debe ser un puntero válido o nulo.
#[no_mangle]
pub unsafe extern "C" fn tromar_init_gpu_headless(engine: *mut Engine, width: u32, height: u32) -> bool {
    if engine.is_null() {
        return false;
    }
    match Renderer::new_headless(width, height) {
        Ok(r) => {
            (*engine).renderer = Some(r);
            true
        }
        Err(_) => false,
    }
}

/// Renderiza un frame RGBA8 offscreen en el buffer proporcionado por el host (`width * height * 4`).
/// # Safety
/// `engine` y `out_rgba` deben ser válidos y `out_len >= width * height * 4`.
#[no_mangle]
pub unsafe extern "C" fn tromar_render_rgba(engine: *mut Engine, out_rgba: *mut u8, out_len: usize) -> bool {
    if engine.is_null() || out_rgba.is_null() {
        return false;
    }
    let eng = &mut *engine;
    let Some(renderer) = eng.renderer.as_mut() else {
        return false;
    };
    let Ok(pixels) = renderer.render_offscreen_rgba(&eng.world) else {
        return false;
    };
    if pixels.len() > out_len {
        return false;
    }
    std::ptr::copy_nonoverlapping(pixels.as_ptr(), out_rgba, pixels.len());
    true
}
