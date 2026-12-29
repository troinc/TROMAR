//! TROMAR Render — pipeline nativo real sobre `wgpu` (Vulkan / DX12 / Metal / WebGPU).
//! Incluye shader WGSL PBR Cook-Torrance (GGX), rebote hemisférico indirecto y tone mapping ACES.

pub mod mesh;

use bytemuck::{Pod, Zeroable};
use glam::{Mat4, Vec3};
use mesh::{build_unit_box, build_unit_cylinder, build_unit_sphere, MeshBuffers, Vertex};
use tromar_core::{MaterialRef, MeshPrimitive, NodeMeta, SceneWorld, Transform};
use wgpu::util::DeviceExt;

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
struct CameraUniform {
    view_proj: [[f32; 4]; 4],
    camera_pos: [f32; 4],
}

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
struct LightUniform {
    sun_dir: [f32; 4],
    sun_color: [f32; 4],
    sky_color: [f32; 4],
    ground_color: [f32; 4],
}

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
struct ObjectUniform {
    model: [[f32; 4]; 4],
    color_rough: [f32; 4],
    emissive_metal: [f32; 4],
}

struct GpuMesh {
    vbuf: wgpu::Buffer,
    ibuf: wgpu::Buffer,
    index_count: u32,
}

impl GpuMesh {
    fn upload(device: &wgpu::Device, data: &MeshBuffers) -> Self {
        let vbuf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("tromar_vbuf"),
            contents: bytemuck::cast_slice(&data.vertices),
            usage: wgpu::BufferUsages::VERTEX,
        });
        let ibuf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("tromar_ibuf"),
            contents: bytemuck::cast_slice(&data.indices),
            usage: wgpu::BufferUsages::INDEX,
        });
        Self { vbuf, ibuf, index_count: data.indices.len() as u32 }
    }
}

/// Cámara orbital sencilla para el visor/runtime nativo.
#[derive(Debug, Clone, Copy)]
pub struct Camera {
    pub target: Vec3,
    pub yaw: f32,
    pub pitch: f32,
    pub distance: f32,
    pub fov_deg: f32,
}

impl Default for Camera {
    fn default() -> Self {
        Self {
            target: Vec3::new(0.0, 1.0, 0.0),
            yaw: 0.42,
            pitch: 0.36,
            distance: 15.0,
            fov_deg: 50.0,
        }
    }
}

impl Camera {
    pub fn eye(&self) -> Vec3 {
        let cp = self.pitch.cos();
        let x = self.target.x + self.distance * cp * self.yaw.sin();
        let y = self.target.y + self.distance * self.pitch.sin();
        let z = self.target.z + self.distance * cp * self.yaw.cos();
        Vec3::new(x, y, z)
    }

    pub fn view_proj(&self, aspect: f32) -> Mat4 {
        let view = Mat4::look_at_rh(self.eye(), self.target, Vec3::Y);
        let proj = Mat4::perspective_rh(self.fov_deg.to_radians(), aspect.max(0.1), 0.1, 400.0);
        proj * view
    }
}

/// Renderer GPU nativo (soporta render en ventana `wgpu::Surface` y render offscreen RGBA).
pub struct Renderer {
    pub width: u32,
    pub height: u32,
    pub camera: Camera,
    pub adapter_name: String,
    pub backend_name: String,
    device: wgpu::Device,
    queue: wgpu::Queue,
    pipeline: wgpu::RenderPipeline,
    format: wgpu::TextureFormat,
    depth_view: wgpu::TextureView,
    cam_buf: wgpu::Buffer,
    light_buf: wgpu::Buffer,
    global_bg: wgpu::BindGroup,
    obj_bgl: wgpu::BindGroupLayout,
    box_mesh: GpuMesh,
    sphere_mesh: GpuMesh,
    cyl_mesh: GpuMesh,
    obj_pool: Vec<(wgpu::Buffer, wgpu::BindGroup)>,
}

impl Renderer {
    /// Inicializa un dispositivo `wgpu` headless (offscreen) sin ventana.
    pub fn new_headless(width: u32, height: u32) -> Result<Self, String> {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: None,
            force_fallback_adapter: false,
        }))
        .ok_or_else(|| "No se encontró adaptador GPU compatible con wgpu".to_string())?;
        let format = wgpu::TextureFormat::Rgba8UnormSrgb;
        Self::from_adapter(adapter, format, width.max(1), height.max(1))
    }

    /// Inicializa el renderer acoplado a un `wgpu::Surface` de ventana nativa (`winit`).
    pub fn new_with_surface(
        adapter: wgpu::Adapter,
        format: wgpu::TextureFormat,
        width: u32,
        height: u32,
    ) -> Result<Self, String> {
        Self::from_adapter(adapter, format, width.max(1), height.max(1))
    }

    pub fn device(&self) -> &wgpu::Device {
        &self.device
    }

    pub fn queue(&self) -> &wgpu::Queue {
        &self.queue
    }

    pub fn format(&self) -> wgpu::TextureFormat {
        self.format
    }

    fn from_adapter(adapter: wgpu::Adapter, format: wgpu::TextureFormat, width: u32, height: u32) -> Result<Self, String> {
        let info = adapter.get_info();
        let (device, queue) = pollster::block_on(adapter.request_device(
            &wgpu::DeviceDescriptor {
                label: Some("tromar_device"),
                required_features: wgpu::Features::empty(),
                required_limits: wgpu::Limits::downlevel_defaults().using_resolution(adapter.limits()),
                memory_hints: wgpu::MemoryHints::Performance,
            },
            None,
        ))
        .map_err(|e| format!("No se pudo abrir dispositivo GPU: {e}"))?;

        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("tromar_pbr_shader"),
            source: wgpu::ShaderSource::Wgsl(include_str!("shaders/pbr.wgsl").into()),
        });

        let global_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("tromar_global_bgl"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
            ],
        });

        let obj_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("tromar_obj_bgl"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });

        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("tromar_pipeline_layout"),
            bind_group_layouts: &[&global_bgl, &obj_bgl],
            push_constant_ranges: &[],
        });

        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("tromar_pbr_pipeline"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                buffers: &[Vertex::LAYOUT],
                compilation_options: wgpu::PipelineCompilationOptions::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: Some(wgpu::BlendState::REPLACE),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: wgpu::PipelineCompilationOptions::default(),
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleList,
                cull_mode: Some(wgpu::Face::Back),
                front_face: wgpu::FrontFace::Ccw,
                ..Default::default()
            },
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: true,
                depth_compare: wgpu::CompareFunction::Less,
                stencil: wgpu::StencilState::default(),
                bias: wgpu::DepthBiasState::default(),
            }),
            multisample: wgpu::MultisampleState::default(),
            multiview: None,
            cache: None,
        });

        let cam_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("tromar_cam_buf"),
            contents: bytemuck::bytes_of(&CameraUniform {
                view_proj: Mat4::IDENTITY.to_cols_array_2d(),
                camera_pos: [0.0, 2.0, 10.0, 1.0],
            }),
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        });

        let light_buf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("tromar_light_buf"),
            contents: bytemuck::bytes_of(&LightUniform {
                sun_dir: [0.4, 0.8, 0.4, 2.2],
                sun_color: [1.0, 0.92, 0.8, 1.0],
                sky_color: [0.22, 0.30, 0.45, 1.0],
                ground_color: [0.16, 0.17, 0.20, 1.0],
            }),
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        });

        let global_bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("tromar_global_bg"),
            layout: &global_bgl,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: cam_buf.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: light_buf.as_entire_binding() },
            ],
        });

        let depth_view = Self::make_depth(&device, width, height);

        Ok(Self {
            width,
            height,
            camera: Camera::default(),
            adapter_name: info.name,
            backend_name: format!("{:?}", info.backend),
            box_mesh: GpuMesh::upload(&device, &build_unit_box()),
            sphere_mesh: GpuMesh::upload(&device, &build_unit_sphere(14, 22)),
            cyl_mesh: GpuMesh::upload(&device, &build_unit_cylinder(20)),
            device,
            queue,
            pipeline,
            format,
            depth_view,
            cam_buf,
            light_buf,
            global_bg,
            obj_bgl,
            obj_pool: Vec::new(),
        })
    }

    fn make_depth(device: &wgpu::Device, width: u32, height: u32) -> wgpu::TextureView {
        let tex = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("tromar_depth"),
            size: wgpu::Extent3d { width: width.max(1), height: height.max(1), depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Depth32Float,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        tex.create_view(&wgpu::TextureViewDescriptor::default())
    }

    pub fn resize(&mut self, width: u32, height: u32) {
        self.width = width.max(1);
        self.height = height.max(1);
        self.depth_view = Self::make_depth(&self.device, self.width, self.height);
    }

    fn ensure_pool(&mut self, count: usize) {
        while self.obj_pool.len() < count {
            let buf = self.device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("tromar_obj_buf"),
                size: std::mem::size_of::<ObjectUniform>() as u64,
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            let bg = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("tromar_obj_bg"),
                layout: &self.obj_bgl,
                entries: &[wgpu::BindGroupEntry { binding: 0, resource: buf.as_entire_binding() }],
            });
            self.obj_pool.push((buf, bg));
        }
    }

    /// Renderiza el ECS `SceneWorld` sobre cualquier `TextureView` (ventana o offscreen).
    pub fn render_to_view(&mut self, scene: &SceneWorld, target_view: &wgpu::TextureView) {
        let aspect = self.width as f32 / self.height.max(1) as f32;
        let eye = self.camera.eye();
        let cam_u = CameraUniform {
            view_proj: self.camera.view_proj(aspect).to_cols_array_2d(),
            camera_pos: [eye.x, eye.y, eye.z, 1.0],
        };
        self.queue.write_buffer(&self.cam_buf, 0, bytemuck::bytes_of(&cam_u));

        let light_u = LightUniform {
            sun_dir: [scene.sun_dir.x, scene.sun_dir.y, scene.sun_dir.z, scene.sun_intensity],
            sun_color: [scene.sun_color[0], scene.sun_color[1], scene.sun_color[2], 1.0],
            sky_color: [scene.sky_horizon[0] + 0.14, scene.sky_horizon[1] + 0.18, scene.sky_horizon[2] + 0.25, 1.0],
            ground_color: [scene.sky_bottom[0] + 0.10, scene.sky_bottom[1] + 0.11, scene.sky_bottom[2] + 0.13, 1.0],
        };
        self.queue.write_buffer(&self.light_buf, 0, bytemuck::bytes_of(&light_u));

        let mut draw_items: Vec<(u8, ObjectUniform)> = Vec::new();
        for (_e, (meta, tr, prim, mref)) in scene
            .ecs
            .query::<(&NodeMeta, &Transform, &MeshPrimitive, &MaterialRef)>()
            .iter()
        {
            if !meta.visible {
                continue;
            }
            let mat = scene.material_for(mref.material_id.as_deref());
            let (mesh_kind, mesh_scale) = match *prim {
                MeshPrimitive::Box { width, height, depth } => (0u8, Vec3::new(width, height, depth)),
                MeshPrimitive::Plane { width, depth } => (0u8, Vec3::new(width, 0.08, depth)),
                MeshPrimitive::Sphere { radius } | MeshPrimitive::Torus { radius, .. } => {
                    (1u8, Vec3::splat(radius))
                }
                MeshPrimitive::Cylinder { radius, height }
                | MeshPrimitive::Cone { radius, height }
                | MeshPrimitive::Capsule { radius, height } => (2u8, Vec3::new(radius, height, radius)),
            };
            let model = Mat4::from_scale_rotation_translation(
                (tr.scale * mesh_scale).max(Vec3::splat(0.01)),
                tr.quat(),
                tr.position,
            );
            draw_items.push((
                mesh_kind,
                ObjectUniform {
                    model: model.to_cols_array_2d(),
                    color_rough: [mat.color[0], mat.color[1], mat.color[2], mat.roughness],
                    emissive_metal: [
                        mat.emissive[0] * mat.emissive_intensity,
                        mat.emissive[1] * mat.emissive_intensity,
                        mat.emissive[2] * mat.emissive_intensity,
                        mat.metalness,
                    ],
                },
            ));
        }

        self.ensure_pool(draw_items.len());
        for (idx, (_kind, u)) in draw_items.iter().enumerate() {
            self.queue.write_buffer(&self.obj_pool[idx].0, 0, bytemuck::bytes_of(u));
        }

        let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("tromar_encoder"),
        });
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("tromar_main_pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target_view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color {
                            r: scene.sky_top[0] as f64,
                            g: scene.sky_top[1] as f64,
                            b: scene.sky_top[2] as f64,
                            a: 1.0,
                        }),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.depth_view,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.global_bg, &[]);
            for (idx, (mesh_kind, _u)) in draw_items.iter().enumerate() {
                let mesh = match mesh_kind {
                    1 => &self.sphere_mesh,
                    2 => &self.cyl_mesh,
                    _ => &self.box_mesh,
                };
                pass.set_bind_group(1, &self.obj_pool[idx].1, &[]);
                pass.set_vertex_buffer(0, mesh.vbuf.slice(..));
                pass.set_index_buffer(mesh.ibuf.slice(..), wgpu::IndexFormat::Uint32);
                pass.draw_indexed(0..mesh.index_count, 0, 0..1);
            }
        }
        self.queue.submit(Some(encoder.finish()));
    }

    /// Renderiza un frame offscreen y devuelve los bytes RGBA8 (útil para pruebas/C-ABI).
    pub fn render_offscreen_rgba(&mut self, scene: &SceneWorld) -> Result<Vec<u8>, String> {
        let tex = self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("tromar_offscreen_color"),
            size: wgpu::Extent3d { width: self.width, height: self.height, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: self.format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let view = tex.create_view(&wgpu::TextureViewDescriptor::default());
        self.render_to_view(scene, &view);

        let bpp = 4u32;
        let unpadded = self.width * bpp;
        let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
        let padded = unpadded.div_ceil(align) * align;

        let read_buf = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("tromar_readback"),
            size: (padded * self.height) as u64,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        let mut enc = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: None });
        enc.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo { texture: &tex, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            wgpu::TexelCopyBufferInfo {
                buffer: &read_buf,
                layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(padded), rows_per_image: Some(self.height) },
            },
            wgpu::Extent3d { width: self.width, height: self.height, depth_or_array_layers: 1 },
        );
        self.queue.submit(Some(enc.finish()));

        let slice = read_buf.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |res| {
            let _ = tx.send(res);
        });
        self.device.poll(wgpu::Maintain::Wait);
        rx.recv()
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;

        let data = slice.get_mapped_range();
        let mut out = vec![0u8; (unpadded * self.height) as usize];
        for row in 0..self.height as usize {
            let src = &data[row * padded as usize..row * padded as usize + unpadded as usize];
            let dst = &mut out[row * unpadded as usize..(row + 1) * unpadded as usize];
            dst.copy_from_slice(src);
        }
        drop(data);
        read_buf.unmap();
        Ok(out)
    }
}
