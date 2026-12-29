import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Fase 2: al empaquetar con Tauri, vite servirá el shell y Rust expondrá
// comandos IPC (ver ../apps/tauri-shell y src/bridge/nativeBridge.ts).
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@dimforge/rapier3d-compat')) return 'rapier';
          if (id.includes('node_modules/three/')) return 'three';
          if (id.includes('node_modules/fflate/')) return 'fflate';
          if (id.includes('node_modules/react') || id.includes('node_modules/lucide-react')) return 'vendor-ui';
        },
      },
    },
  },
});
