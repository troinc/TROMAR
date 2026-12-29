# TROMAR — Arquitectura (visión 2027)

## Decisión de lenguajes (qué es "lo más rápido" y por qué)

| Capa | Tecnología | Motivo |
|---|---|---|
| Core / ECS / memoria | **Rust** | Seguridad sin GC, concurrencia sin data-races, binarios pequeños. Ideal para ECS ultrarrápido (`bevy_ecs`/`hecs`). |
| Render | **WebGPU + WGSL** sobre **wgpu (Rust)** → Vulkan/Metal/DX12 | Un solo backend portable, multithreading real, cargas instantáneas. C++23/26 queda como alternativa intercambiable vía C-ABI. |
| Físicas | **Rapier3D** (Rust) o **Jolt** (C++) vía FFI | Rapier: cero FFI extra. Jolt: máximo rendimiento AAA si se necesita. |
| UI Shell | **React + TypeScript + Tailwind** | Componentes rápidos de iterar; no consume recursos del motor. Angular añadiría peso sin ventaja para un editor. |
| Escritorio | **Tauri 2 (Rust)** | Empaqueta la UI con el core nativo en un solo `.exe`; IPC tipado UI↔Rust. |
| Scripting (Fase 2+) | **C# / .NET** opcional (estilo Unity/Godot .NET) | Cómodo para gameplay; se conecta al core vía `tromar-bridge`, nunca al revés. |
| Subsistemas críticos | **Zig/Carbon** opcionales vía C-ABI | Solo si un benchmark concreto lo justifica (build times / tamaño). |

Regla: **una sola UI** (React) + **un solo core** (Rust). Angular y C# no se
duplican como shells: C# entra después solo como capa de scripting opcional.

## Árbol del proyecto

```
Motor grafico Tromar/
├─ ui-shell/                  # Editor 3D local v0.2.0: React+TS+Tailwind+Vite+Three.js+Rapier
│  ├─ index.html  vite.config.ts  tailwind.config.js  tsconfig.json
│  └─ src/
│     ├─ main.tsx  App.tsx  index.css  types.ts
│     ├─ bridge/nativeBridge.ts   # ← TODOs [FASE 2] UI↔Rust (stub aún sin conectar)
│     ├─ data/
│     │  ├─ options.ts            # listas activas (tags, capas, físicas, luces)
│     │  └─ mock.ts               # legado Fase 1 (sin imports activos)
│     ├─ engine/                  # motor WebGL / lógica real del editor v0.2.0
│     │  ├─ SceneEngine.ts        # renderer Three.js, gizmos, picking, IBL, caché, poses live
│     │  ├─ geometry.ts           # 8 primitivas paramétricas + terreno fBm
│     │  ├─ materials.ts          # materiales PBR MeshStandardMaterial + RGB lineal MTL
│     │  ├─ assets.ts             # importación GLB/GLTF/OBJ y texturas
│     │  ├─ project.ts            # formato .tromar v1, jerarquía y portapapeles
│     │  ├─ animation.ts          # timeline 10 s + interpolación lineal de canales
│     │  ├─ physics.ts            # simulación Rapier3D (paso fijo 1/60 s)
│     │  ├─ exporters.ts          # validación + exportación .tromar/GLB/OBJ+MTL/ZIP
│     │  └─ fs.ts                 # File System Access API con fallback
│     └─ components/
│        ├─ TopBar.tsx            # barra única: menús, Paneles, workspace, FPS reales
│        ├─ LeftPanel.tsx         # contenedor con pestañas
│        ├─ Outliner.tsx          # Jerarquía + buscador + "+ Añadir" + drag-and-drop
│        ├─ Resources.tsx         # Modelos, Texturas y Materiales
│        ├─ Viewport.tsx          # canvas WebGL Three.js + gizmos + Vista + estadísticas
│        ├─ Inspector.tsx         # propiedades del nodo seleccionado
│        ├─ MaterialsPanel.tsx    # workspace Materiales PBR
│        ├─ MaterialFields.tsx    # controles PBR reutilizables
│        ├─ PhysicsPanel.tsx      # workspace Físicas (Rapier)
│        ├─ BottomPanel.tsx       # Timeline (con zoom)/Consola/Curvas SVG/Archivos
│        ├─ ExportPanel.tsx       # workspace y modal Exportar (.tromar/GLB/OBJ/ZIP/carpeta)
│        └─ ui.tsx                # primitivas compartidas (Panel, Button, Section…)
├─ core-engine-rust/          # Core nativo Rust real (compilable en Windows GNU sin MSVC)
│  ├─ Cargo.toml  Cargo.lock
│  └─ crates/
│     ├─ tromar-core/         # ECS real (hecs), transformaciones (glam) y parser .tromar (serde_json)
│     ├─ tromar-render/       # Pipeline real wgpu (Vulkan/DX12/Metal) + shader WGSL PBR/ACES
│     ├─ tromar-physics/      # Rapier3D nativo (paso fijo 60 Hz, interpolación, cuerpos dormidos)
│     ├─ tromar-bridge/       # C-ABI extern "C" real (cdylib/rlib) lista para Tauri / C++
│     └─ tromar-native/       # Ejecutable de escritorio nativo (winit + wgpu + Rapier3D)
├─ apps/tauri-shell/          # empaquetado de escritorio (config lista)
├─ docs/ARQUITECTURA.md       # este archivo
└─ scripts/                   # utilidades (dev)
```

## Flujo de datos (Fase 2)

```
React UI ──invoke/IPC──▶ Tauri (Rust) ──▶ tromar-bridge ──▶ tromar-core (ECS)
                                                              ├─▶ tromar-render (wgpu)
                                                              └─▶ tromar-physics (rapier)
Viewport: superficie wgpu dentro de la ventana Tauri (sin canvas 2D).
```

## Hoja de ruta Fase 2 (orden sugerido)

1. Instalar Rust (`rustup`) y compilar los crates stub (`cargo build` en `core-engine-rust/`).
2. `wgpu` + `winit`: ventana con la escena básica dibujada en el viewport.
3. ECS real (`bevy_ecs` o `hecs`): la jerarquía y el inspector dejan de ser mock.
4. `rapier3d`: cuerpos, colisiones y el panel de Físicas funcional.
5. glTF (`gltf` crate) para importar/exportar GLB; FBX/OBJ/MCADDON después.
6. Animación: clips glTF + timeline real; curvas Bézier.
7. Scripting C# opcional (.NET + bridge) para lógica de gameplay.
8. Empaquetado con Tauri 2 y streaming de la carpeta de proyecto.
