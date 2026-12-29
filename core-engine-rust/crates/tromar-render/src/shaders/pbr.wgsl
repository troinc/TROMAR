// TROMAR Native WGSL PBR Shader: Cook-Torrance (GGX) + Hemisphere Bounce + ACES Filmic.

struct CameraUniform {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
};

struct LightUniform {
    sun_dir: vec4<f32>,      // xyz normalized direction TO the sun, w = intensity
    sun_color: vec4<f32>,    // rgb linear
    sky_color: vec4<f32>,    // rgb zenith/hemi sky
    ground_color: vec4<f32>, // rgb bounce tint from floor
};

struct ObjectUniform {
    model: mat4x4<f32>,
    color_rough: vec4<f32>,    // rgb linear base color, a = roughness
    emissive_metal: vec4<f32>, // rgb emissive * intensity, a = metalness
};

@group(0) @binding(0) var<uniform> camera: CameraUniform;
@group(0) @binding(1) var<uniform> light: LightUniform;
@group(1) @binding(0) var<uniform> obj: ObjectUniform;

struct VertexIn {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
};

struct VertexOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) world_normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
};

@vertex
fn vs_main(in: VertexIn) -> VertexOut {
    var out: VertexOut;
    let wp = obj.model * vec4<f32>(in.position, 1.0);
    out.world_pos = wp.xyz;
    out.world_normal = normalize((obj.model * vec4<f32>(in.normal, 0.0)).xyz);
    out.uv = in.uv;
    out.clip_pos = camera.view_proj * wp;
    return out;
}

fn distribution_ggx(n: vec3<f32>, h: vec3<f32>, rough: f32) -> f32 {
    let a = rough * rough;
    let a2 = a * a;
    let ndh = max(dot(n, h), 0.0);
    let ndh2 = ndh * ndh;
    let denom = ndh2 * (a2 - 1.0) + 1.0;
    return a2 / max(3.14159265 * denom * denom, 0.0001);
}

fn geometry_schlick_ggx(ndv: f32, rough: f32) -> f32 {
    let r = rough + 1.0;
    let k = (r * r) / 8.0;
    return ndv / max(ndv * (1.0 - k) + k, 0.0001);
}

fn fresnel_schlick(cos_theta: f32, f0: vec3<f32>) -> vec3<f32> {
    return f0 + (vec3<f32>(1.0) - f0) * pow(clamp(1.0 - cos_theta, 0.0, 1.0), 5.0);
}

fn aces_filmic(x: vec3<f32>) -> vec3<f32> {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let n = normalize(in.world_normal);
    let v = normalize(camera.camera_pos.xyz - in.world_pos);
    let l = normalize(light.sun_dir.xyz);
    let h = normalize(v + l);

    // Sutil micro-variación UV para lectura espacial limpia sin coste de texturas externas
    let grid = abs(fract(in.uv * 4.0) - 0.5);
    let seam = smoothstep(0.47, 0.5, max(grid.x, grid.y)) * 0.06;
    let albedo = max(obj.color_rough.rgb * (1.0 - seam), vec3<f32>(0.01));
    let rough = clamp(obj.color_rough.a, 0.05, 1.0);
    let metal = clamp(obj.emissive_metal.a, 0.0, 1.0);

    let f0 = mix(vec3<f32>(0.04), albedo, metal);
    let ndl = max(dot(n, l), 0.0);
    let ndv = max(dot(n, v), 0.001);

    let ndf = distribution_ggx(n, h, rough);
    let g = geometry_schlick_ggx(ndv, rough) * geometry_schlick_ggx(ndl, rough);
    let f = fresnel_schlick(max(dot(h, v), 0.0), f0);

    let spec = (ndf * g * f) / max(4.0 * ndv * ndl, 0.001);
    let kd = (vec3<f32>(1.0) - f) * (1.0 - metal);
    let radiance = light.sun_color.rgb * light.sun_dir.w;
    let direct = (kd * albedo / 3.14159265 + spec) * radiance * ndl;

    // Luz indirecta hemisférica (cielo + rebote cálido/gris desde el suelo)
    let hemi_mix = n.y * 0.5 + 0.5;
    let ambient_light = mix(light.ground_color.rgb, light.sky_color.rgb, hemi_mix);
    let ref_dir = reflect(-v, n);
    let env_spec = mix(light.ground_color.rgb, light.sky_color.rgb, ref_dir.y * 0.5 + 0.5)
        * fresnel_schlick(ndv, f0) * (1.0 - rough * 0.72);
    let ambient = albedo * ambient_light * (0.48 * (1.0 - metal * 0.6)) + env_spec * 0.65;

    let color_hdr = direct + ambient + obj.emissive_metal.rgb;
    let mapped = aces_filmic(color_hdr);
    return vec4<f32>(mapped, 1.0);
}
