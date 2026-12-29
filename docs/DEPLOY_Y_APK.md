# TROMAR Engine — Publicación Web (PWA) y APK Android

## Opción 1: Web / PWA (funciona en celular y PC, instalable como app)

- **URL de producción (Vercel):** https://tromar-engine.vercel.app
- El proyecto incluye `manifest.webmanifest`, `sw.js`, `icon.svg` y `vercel.json` en `ui-shell/`.

Para volver a desplegar cambios:

```powershell
cd "ui-shell"
npm run build
vercel --prod --yes
```

> **Nota sobre Vercel Deployment Protection:** si al abrir la URL desde el celular te pide iniciar sesión en Vercel, desactiva *Deployment Protection* en el panel de Vercel → Proyecto `tromar-engine` → Settings → Deployment Protection.

Desde Android (Chrome) o iOS (Safari):
1. Abre la URL HTTPS publicada.
2. Pulsa el menú del navegador → **«Instalar app» / «Añadir a pantalla de inicio»**.
3. En **Play Mode (`Jugar`)**, en celular aparecen automáticamente:
   - Joystick virtual izquierdo (mover)
   - Deslizar en la pantalla (mirar)
   - Botones **Saltar**, **Correr** y **Salir**

## Opción 2: APK nativo de Android (Capacitor)

El proyecto Android ya está creado en `ui-shell/android/` con Capacitor (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`).

Para recompilar el `.apk`:

```powershell
cd "ui-shell"
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

El archivo compilado queda en `ui-shell/android/app/build/outputs/apk/debug/app-debug.apk`.
