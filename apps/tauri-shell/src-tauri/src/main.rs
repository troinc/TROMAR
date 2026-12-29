// TROMAR — punto de entrada Tauri (Fase 2).
// Fase 1: semilla sin dependencias compilables todavía (requiere `cargo tauri`).
// TODO [FASE 2 - RUST/C++ BRIDGE]: registrar comandos IPC que llamará
// ui-shell/src/bridge/nativeBridge.ts (load_scene, save_scene, set_transform…).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // El arranque real (Tauri Builder + comandos) se conecta en Fase 2.
    println!("TROMAR Engine — shell Tauri en preparación (Fase 1).");
}
