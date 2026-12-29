# TROMAR Engine — Motor Gráfico Tromar

Editor y motor gráfico 3D de próxima generación (**v0.2.0**: editor WebGL funcional en el navegador + base Rust/Tauri lista para Fase 2 nativa).

## Ejecutar el editor (`ui-shell`)

```powershell
cd "ui-shell"
npm install
npm run dev        # http://localhost:1420
```

Compilar producción: `npm run build` → verifica tipos TypeScript y genera `ui-shell/dist/` (con *code-splitting* para Three.js, Rapier y fflate).

También puedes usar `scripts/dev.ps1`.

## Qué funciona hoy (v0.2.0 — frontend local)

- **Viewport 3D WebGL (Three.js)**: proyección perspectiva/ortográfica, modos Sólido / Alámbrico / Renderizado (con sombras PCF e iluminación IBL `RoomEnvironment`), rejilla de 40 m, ejes, tríada de orientación sincronizada, `OrbitControls`, `TransformControls` (Local/Mundo), raycast picking, contorno de selección y captura PNG.
- **Escena y jerarquía**: 8 primitivas paramétricas (cubo, esfera, cilindro, cono, plano, toro, cápsula y terreno fBm determinista), cámaras, luces (direccional, puntual, foco), grupos, drag-and-drop para reparentar, visibilidad/bloqueo, renombrado inline, undo/redo (80 pasos) y portapapeles de subárboles.
- **Materiales PBR y recursos**: importación real de modelos (`.glb`, `.gltf`, `.obj`) y texturas (`.png`, `.jpg`, `.jpeg`, `.webp`), asignación de mapa base/normal y limpieza automática de caché en GPU/RAM al eliminar recursos.
- **Animación**: línea de tiempo de 10 s con zoom (1×–4×), scrubbing, reproducción en bucle, keyframes de posición/rotación/escala y editor de curvas SVG interactivo con tabla numérica.
- **Físicas reales (Rapier 3D)**: simulación a paso fijo `1/60 s` con cuerpos estáticos, dinámicos y cinemáticos, colisionadores caja/esfera/cápsula/trimesh y suelo opcional. Durante la simulación las poses se aplican directamente sobre Three.js sin re-renderizar todo React; al detener se consolidan en el documento o se restauran.
- **Proyectos y exportación real**: guardado/apertura de proyectos `.tromar` (JSON v1 con recursos embebidos en base64), validación previa, exportación real a `.tromar`, `.glb` (glTF 2.0), `.obj` + `.mtl` + texturas, descarga en ZIP (`fflate`) o escritura directa en carpeta local (File System Access API).

## Core nativo Rust (`core-engine-rust/`) — ECS + Rapier3D + wgpu

Ya incluye implementación real compilable (no solo stubs):

- `tromar-core`: ECS real (`hecs`), transformaciones (`glam`) y cargador `.tromar` JSON (`serde_json`).
- `tromar-physics`: simulación física nativa `rapier3d` (paso fijo `60 Hz`, interpolación, cuerpos dormidos e impulsos).
- `tromar-render`: pipeline `wgpu` (Vulkan / DX12 / Metal) con shader WGSL PBR Cook-Torrance (GGX), rebote hemisférico indirecto y tone mapping ACES.
- `tromar-bridge`: librería `cdylib`/`rlib` con C-ABI (`tromar_create`, `tromar_load_tromar_json`, `tromar_step_physics`, `tromar_apply_impulse`, `tromar_get_transform`, `tromar_render_rgba`).
- `tromar-native`: ejecutable nativo de escritorio (`winit` + `wgpu` + `Rapier3D`).

```powershell
.\scripts\run-native.ps1                                  # abre ventana nativa con Patio_de_Impactos.tromar
.\scripts\run-native.ps1 -HeadlessTest                    # prueba Rapier3D + wgpu sin ventana
```

## Pendiente para integración total

- Enlazar `apps/tauri-shell` con los comandos IPC sobre `tromar-bridge` (el navegador/Vercel siempre ejecuta WebGL2 + Rapier3D WASM).
- `ui-shell/src/data/mock.ts` permanece como resto legado de la Fase 1 y no se importa en el editor.
- Arquitectura completa: [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## Lenguajes (resumen)

- **React + TypeScript + Tailwind + Three.js + Rapier3D (WASM)** — editor web/Vercel/móvil actual.
- **Rust (`hecs` + `wgpu` + `rapier3d` + `winit`)** — core nativo real y ejecutable de escritorio en `core-engine-rust/`.
- **Tauri 2** — pendiente de enlazar UI React + `tromar-bridge` en un solo `.exe`.
- **C++ / Blood** — NO se usan actualmente (solo previstos como alternativa futura vía C-ABI, p. ej. Jolt).
