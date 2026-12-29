//! TROMAR Native Runtime (`winit` + `wgpu` PBR + `Rapier3D` + cargador `.tromar`).
//! Uso:
//!   tromar-native.exe [ruta/al/proyecto.tromar]
//!   tromar-native.exe --headless-test [ruta/al/proyecto.tromar]
//! Controles:
//!   Arrastrar ratón / Flechas: orbitar cámara
//!   Rueda / + / -: zoom
//!   Espacio: impulso físico a todos los cuerpos dinámicos
//!   R: reiniciar escena
//!   Esc: salir

use std::env;
use std::fs;
use std::sync::Arc;
use std::time::Instant;
use tromar_core::SceneWorld;
use tromar_physics::{PhysicsWorld, FIXED_STEP};
use tromar_render::Renderer;
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::{ElementState, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop};
use winit::keyboard::{KeyCode, PhysicalKey};
use winit::window::{Window, WindowId};

fn load_scene(path: Option<&str>) -> (SceneWorld, Option<String>) {
    if let Some(p) = path {
        match fs::read_to_string(p) {
            Ok(raw) => match SceneWorld::load_from_tromar_json(&raw) {
                Ok(w) => {
                    println!("[TROMAR Native] Escena cargada: {} ({} entidades, {} materiales)", w.project_name, w.entity_count(), w.materials.len());
                    return (w, Some(raw));
                }
                Err(e) => eprintln!("[TROMAR Native] Error leyendo '{p}': {e}. Usando escena demo."),
            },
            Err(e) => eprintln!("[TROMAR Native] No se pudo abrir '{p}': {e}. Usando escena demo."),
        }
    }
    let mut demo = SceneWorld::new("TROMAR_Demo_Nativo");
    demo.populate_default_demo();
    println!("[TROMAR Native] Escena demo nativa ({} entidades)", demo.entity_count());
    (demo, None)
}

struct NativeApp {
    scene_json: Option<String>,
    scene: SceneWorld,
    physics: PhysicsWorld,
    window: Option<Arc<Window>>,
    surface: Option<wgpu::Surface<'static>>,
    surface_config: Option<wgpu::SurfaceConfiguration>,
    renderer: Option<Renderer>,
    last_frame: Instant,
    fps_timer: Instant,
    frames: u32,
    dragging: bool,
    last_cursor: Option<(f64, f64)>,
}

impl NativeApp {
    fn new(path: Option<&str>) -> Self {
        let (scene, scene_json) = load_scene(path);
        let mut physics = PhysicsWorld::default();
        physics.rebuild_from_world(&scene, true);
        Self {
            scene_json,
            scene,
            physics,
            window: None,
            surface: None,
            surface_config: None,
            renderer: None,
            last_frame: Instant::now(),
            fps_timer: Instant::now(),
            frames: 0,
            dragging: false,
            last_cursor: None,
        }
    }

    fn reset_scene(&mut self) {
        self.scene = if let Some(raw) = &self.scene_json {
            SceneWorld::load_from_tromar_json(raw).unwrap_or_else(|_| {
                let mut w = SceneWorld::new("TROMAR_Demo_Nativo");
                w.populate_default_demo();
                w
            })
        } else {
            let mut w = SceneWorld::new("TROMAR_Demo_Nativo");
            w.populate_default_demo();
            w
        };
        self.physics.rebuild_from_world(&self.scene, true);
    }
}

impl ApplicationHandler for NativeApp {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        let attrs = Window::default_attributes()
            .with_title(format!("TROMAR Native (Rust + wgpu + Rapier3D) — {}", self.scene.project_name))
            .with_inner_size(LogicalSize::new(1280.0, 720.0));
        let window = Arc::new(event_loop.create_window(attrs).expect("No se pudo crear la ventana"));
        let size = window.inner_size();

        let instance = wgpu::Instance::default();
        let surface = instance.create_surface(window.clone()).expect("No se pudo crear la superficie wgpu");
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: Some(&surface),
            force_fallback_adapter: false,
        }))
        .expect("No se encontró GPU compatible con Vulkan/DX12/Metal");

        let caps = surface.get_capabilities(&adapter);
        let format = caps
            .formats
            .iter()
            .copied()
            .find(|f| f.is_srgb())
            .unwrap_or(caps.formats[0]);

        let renderer = Renderer::new_with_surface(adapter, format, size.width.max(1), size.height.max(1))
            .expect("No se pudo inicializar el renderer wgpu");
        println!("[TROMAR Native] GPU: {} ({}) · cuerpos Rapier3D: {}", renderer.adapter_name, renderer.backend_name, self.physics.body_count());

        let config = wgpu::SurfaceConfiguration {
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            format,
            width: size.width.max(1),
            height: size.height.max(1),
            present_mode: wgpu::PresentMode::AutoVsync,
            alpha_mode: caps.alpha_modes[0],
            view_formats: vec![],
            desired_maximum_frame_latency: 2,
        };
        surface.configure(renderer.device(), &config);

        self.window = Some(window);
        self.surface = Some(surface);
        self.surface_config = Some(config);
        self.renderer = Some(renderer);
        self.last_frame = Instant::now();
        self.fps_timer = Instant::now();
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, _id: WindowId, event: WindowEvent) {
        match event {
            WindowEvent::CloseRequested => event_loop.exit(),
            WindowEvent::Resized(new_size) => {
                if let (Some(cfg), Some(surf), Some(r)) = (&mut self.surface_config, &self.surface, &mut self.renderer) {
                    cfg.width = new_size.width.max(1);
                    cfg.height = new_size.height.max(1);
                    surf.configure(r.device(), cfg);
                    r.resize(cfg.width, cfg.height);
                }
            }
            WindowEvent::KeyboardInput { event, .. } if event.state == ElementState::Pressed => {
                if let PhysicalKey::Code(code) = event.physical_key {
                    match code {
                        KeyCode::Escape => event_loop.exit(),
                        KeyCode::Space => self.physics.pulse_all_dynamic(12.0),
                        KeyCode::KeyR => self.reset_scene(),
                        KeyCode::ArrowLeft => if let Some(r) = &mut self.renderer { r.camera.yaw -= 0.1; },
                        KeyCode::ArrowRight => if let Some(r) = &mut self.renderer { r.camera.yaw += 0.1; },
                        KeyCode::ArrowUp => if let Some(r) = &mut self.renderer { r.camera.pitch = (r.camera.pitch + 0.08).min(1.45); },
                        KeyCode::ArrowDown => if let Some(r) = &mut self.renderer { r.camera.pitch = (r.camera.pitch - 0.08).max(0.05); },
                        _ => {}
                    }
                }
            }
            WindowEvent::MouseInput { state, button: MouseButton::Left, .. } => {
                self.dragging = state == ElementState::Pressed;
                if !self.dragging {
                    self.last_cursor = None;
                }
            }
            WindowEvent::CursorMoved { position, .. } => {
                if self.dragging {
                    if let (Some((lx, ly)), Some(r)) = (self.last_cursor, &mut self.renderer) {
                        let dx = (position.x - lx) as f32;
                        let dy = (position.y - ly) as f32;
                        r.camera.yaw -= dx * 0.008;
                        r.camera.pitch = (r.camera.pitch + dy * 0.006).clamp(0.05, 1.45);
                    }
                    self.last_cursor = Some((position.x, position.y));
                }
            }
            WindowEvent::MouseWheel { delta, .. } => {
                if let Some(r) = &mut self.renderer {
                    let scroll = match delta {
                        MouseScrollDelta::LineDelta(_, y) => y,
                        MouseScrollDelta::PixelDelta(p) => (p.y / 60.0) as f32,
                    };
                    r.camera.distance = (r.camera.distance - scroll * 1.4).clamp(4.0, 55.0);
                }
            }
            WindowEvent::RedrawRequested => {
                let now = Instant::now();
                let dt = (now - self.last_frame).as_secs_f32().clamp(0.0, 0.1);
                self.last_frame = now;
                self.physics.step(&mut self.scene, dt);

                if let (Some(surf), Some(cfg), Some(r), Some(win)) =
                    (&self.surface, &self.surface_config, &mut self.renderer, &self.window)
                {
                    match surf.get_current_texture() {
                        Ok(frame) => {
                            let view = frame.texture.create_view(&wgpu::TextureViewDescriptor::default());
                            r.render_to_view(&self.scene, &view);
                            frame.present();
                        }
                        Err(wgpu::SurfaceError::Lost | wgpu::SurfaceError::Outdated) => {
                            surf.configure(r.device(), cfg);
                        }
                        Err(_) => {}
                    }
                    self.frames += 1;
                    let elapsed = (now - self.fps_timer).as_secs_f32();
                    if elapsed >= 0.5 {
                        let fps = (self.frames as f32 / elapsed).round() as u32;
                        win.set_title(&format!(
                            "TROMAR Native ({}) — {} · {} FPS · {} cuerpos Rapier3D · Espacio impulso · R reiniciar",
                            r.backend_name, self.scene.project_name, fps, self.physics.body_count()
                        ));
                        self.frames = 0;
                        self.fps_timer = now;
                    }
                }
                if let Some(win) = &self.window {
                    win.request_redraw();
                }
            }
            _ => {}
        }
    }
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let headless = args.iter().any(|a| a == "--headless-test");
    let path = args.iter().find(|a| !a.starts_with("--")).map(|s| s.as_str());

    if headless {
        let (mut scene, _) = load_scene(path);
        let mut physics = PhysicsWorld::default();
        physics.rebuild_from_world(&scene, true);
        let bodies = physics.body_count();
        for _ in 0..120 {
            physics.step(&mut scene, FIXED_STEP);
        }
        println!("[TROMAR Native] Headless physics OK: {} entidades, {} cuerpos, 120 pasos @ 60 Hz completados.", scene.entity_count(), bodies);
        match Renderer::new_headless(320, 180) {
            Ok(mut r) => match r.render_offscreen_rgba(&scene) {
                Ok(px) => println!("[TROMAR Native] wgpu OK: {} ({}) · frame RGBA {} bytes.", r.adapter_name, r.backend_name, px.len()),
                Err(e) => println!("[TROMAR Native] wgpu offscreen aviso: {e}"),
            },
            Err(e) => println!("[TROMAR Native] wgpu sin GPU disponible: {e}"),
        }
        return;
    }

    let event_loop = EventLoop::new().expect("No se pudo crear el event loop");
    event_loop.set_control_flow(ControlFlow::Poll);
    let mut app = NativeApp::new(path);
    event_loop.run_app(&mut app).expect("Error ejecutando la ventana nativa");
}
