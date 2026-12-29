//! Geometrías procedurales con normales y UV para el pipeline wgpu.

use bytemuck::{Pod, Zeroable};
use std::f32::consts::PI;

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
pub struct Vertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
    pub uv: [f32; 2],
}

impl Vertex {
    pub const LAYOUT: wgpu::VertexBufferLayout<'static> = wgpu::VertexBufferLayout {
        array_stride: std::mem::size_of::<Vertex>() as wgpu::BufferAddress,
        step_mode: wgpu::VertexStepMode::Vertex,
        attributes: &[
            wgpu::VertexAttribute { offset: 0, shader_location: 0, format: wgpu::VertexFormat::Float32x3 },
            wgpu::VertexAttribute { offset: 12, shader_location: 1, format: wgpu::VertexFormat::Float32x3 },
            wgpu::VertexAttribute { offset: 24, shader_location: 2, format: wgpu::VertexFormat::Float32x2 },
        ],
    };
}

pub struct MeshBuffers {
    pub vertices: Vec<Vertex>,
    pub indices: Vec<u32>,
}

pub fn build_unit_box() -> MeshBuffers {
    let faces: [([f32; 3], [[f32; 3]; 4]); 6] = [
        ([0.0, 0.0, 1.0], [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]]),
        ([0.0, 0.0, -1.0], [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]]),
        ([1.0, 0.0, 0.0], [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]]),
        ([-1.0, 0.0, 0.0], [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]]),
        ([0.0, 1.0, 0.0], [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]]),
        ([0.0, -1.0, 0.0], [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]]),
    ];
    let uvs = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
    let mut vertices = Vec::with_capacity(24);
    let mut indices = Vec::with_capacity(36);
    for (n, corners) in faces {
        let base = vertices.len() as u32;
        for (i, pos) in corners.iter().enumerate() {
            vertices.push(Vertex { position: *pos, normal: n, uv: uvs[i] });
        }
        indices.extend_from_slice(&[base, base + 1, base + 2, base, base + 2, base + 3]);
    }
    MeshBuffers { vertices, indices }
}

pub fn build_unit_sphere(stacks: u32, slices: u32) -> MeshBuffers {
    let mut vertices = Vec::new();
    let mut indices = Vec::new();
    for i in 0..=stacks {
        let v = i as f32 / stacks as f32;
        let phi = v * PI;
        for j in 0..=slices {
            let u = j as f32 / slices as f32;
            let theta = u * PI * 2.0;
            let x = phi.sin() * theta.cos();
            let y = phi.cos();
            let z = phi.sin() * theta.sin();
            vertices.push(Vertex { position: [x, y, z], normal: [x, y, z], uv: [u, v] });
        }
    }
    let stride = slices + 1;
    for i in 0..stacks {
        for j in 0..slices {
            let a = i * stride + j;
            let b = a + stride;
            indices.extend_from_slice(&[a, a + 1, b, a + 1, b + 1, b]);
        }
    }
    MeshBuffers { vertices, indices }
}

pub fn build_unit_cylinder(segs: u32) -> MeshBuffers {
    let mut vertices = Vec::new();
    let mut indices = Vec::new();
    for i in 0..=segs {
        let u = i as f32 / segs as f32;
        let a = u * PI * 2.0;
        let (x, z) = (a.cos(), a.sin());
        vertices.push(Vertex { position: [x, -0.5, z], normal: [x, 0.0, z], uv: [u, 0.0] });
        vertices.push(Vertex { position: [x, 0.5, z], normal: [x, 0.0, z], uv: [u, 1.0] });
    }
    for i in 0..segs {
        let b = i * 2;
        indices.extend_from_slice(&[b, b + 1, b + 2, b + 1, b + 3, b + 2]);
    }
    // Tapas superior e inferior
    let top_center = vertices.len() as u32;
    vertices.push(Vertex { position: [0.0, 0.5, 0.0], normal: [0.0, 1.0, 0.0], uv: [0.5, 0.5] });
    let bot_center = vertices.len() as u32;
    vertices.push(Vertex { position: [0.0, -0.5, 0.0], normal: [0.0, -1.0, 0.0], uv: [0.5, 0.5] });
    for i in 0..segs {
        let a0 = (i as f32 / segs as f32) * PI * 2.0;
        let a1 = ((i + 1) as f32 / segs as f32) * PI * 2.0;
        let t0 = vertices.len() as u32;
        vertices.push(Vertex { position: [a0.cos(), 0.5, a0.sin()], normal: [0.0, 1.0, 0.0], uv: [0.5, 0.5] });
        vertices.push(Vertex { position: [a1.cos(), 0.5, a1.sin()], normal: [0.0, 1.0, 0.0], uv: [0.5, 0.5] });
        indices.extend_from_slice(&[top_center, t0 + 1, t0]);
        let b0 = vertices.len() as u32;
        vertices.push(Vertex { position: [a0.cos(), -0.5, a0.sin()], normal: [0.0, -1.0, 0.0], uv: [0.5, 0.5] });
        vertices.push(Vertex { position: [a1.cos(), -0.5, a1.sin()], normal: [0.0, -1.0, 0.0], uv: [0.5, 0.5] });
        indices.extend_from_slice(&[bot_center, b0, b0 + 1]);
    }
    MeshBuffers { vertices, indices }
}
