# Tauri Shell (Fase 2)

Empaqueta `../../ui-shell` (React + TS + Tailwind) como app de escritorio con
Rust. En Fase 1 solo quedan la configuración y el `main.rs` semilla: para
compilarlo necesitas Rust instalado (`rustup`) y luego:

```powershell
cd ../../ui-shell; npm install; npm run build
cargo tauri init   # o copiar src-tauri/ aquí y ajustar rutas
```

Los comandos IPC de Fase 2 se registrarán en `src-tauri/src/main.rs` y la UI
los llamará desde `ui-shell/src/bridge/nativeBridge.ts` (ya preparado).
