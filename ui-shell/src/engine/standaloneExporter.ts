import type { ProjectDoc } from '../types';
import { sanitizeFileName, textToBytes } from './assets';
import { serializeProject } from './project';

/* ============================================================================
 * Exportador «Compilar Juego Jugable» (standalone HTML sin UI del editor):
 * Genera un único archivo `.html` jugable y autocontenido que ejecuta:
 * - Viewport 3D real (Three.js ES Module) con sombras, ACES y entorno PBR
 * - Todas las primitivas (box 4×4×4 deformable, sphere, icosphere, cylinder,
 *   cone, plane, torus, capsule, wedge, tube, torusknot, rock, terrain fBm,
 *   water, spawn, grass instanciado con viento)
 * - Texturas PBR procedurales con normalMap (cartón corrugado, metal cepillado,
 *   goma, madera, piedra, concreto, cerámica, estudio)
 * - Cielo procedural (sol, rayos, nubes, estrellas) + destello solar directo
 * - Físicas 60 Hz reales: gravedad, colisión contra suelo/plataformas/muros,
 *   rebote, rampas, agarre (clic der. mantenido), lanzar (doble clic) y empuje
 * - Golpe según material: chispas diminutas brillantes SOLO en metal + sonido
 *   procedural Web Audio por material + abolladuras en cartón/metal/madera
 * - Animación por keyframes, IA de NPC por waypoints, eventos visuales,
 *   coleccionables, inventario, puntuación, multi-escena y menú/pausa/victoria
 * - SIN barras de vida ni energía; respeta exactamente la configuración `hud`.
 * ========================================================================== */

export function buildStandaloneGameHtml(doc: ProjectDoc): { filename: string; bytes: Uint8Array; mime: string } {
  const safeTitle = (doc.hud?.title || doc.projectName || 'Juego TROMAR').replace(/[<>&"]/g, '');
  const payload = serializeProject(doc, false)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<title>${safeTitle}</title>
<style>
  html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#0b0e16;color:#f1f5f9;font-family:system-ui,-apple-system,Segoe UI,sans-serif;touch-action:none;user-select:none}
  canvas{display:block;width:100%;height:100%}
  .hud-top{position:fixed;top:14px;right:14px;display:flex;align-items:center;gap:8px;z-index:15;pointer-events:none}
  .pill{padding:6px 12px;border-radius:12px;background:rgba(11,14,22,.78);border:1px solid rgba(255,255,255,.16);font-family:ui-monospace,Consolas,monospace;font-size:13px;font-weight:700;color:#fde68a;backdrop-filter:blur(8px)}
  .icon-btn{pointer-events:auto;width:34px;height:34px;border-radius:10px;background:rgba(11,14,22,.78);border:1px solid rgba(255,255,255,.16);color:#fff;font-size:14px;font-weight:700;cursor:pointer;backdrop-filter:blur(8px)}
  .icon-btn:hover{background:#7c3aed}
  .inv{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);display:none;flex-wrap:wrap;gap:6px;padding:6px 10px;border-radius:12px;background:rgba(11,14,22,.76);border:1px solid rgba(255,255,255,.15);backdrop-filter:blur(8px);z-index:15;pointer-events:none}
  .inv span{padding:2px 8px;border-radius:6px;background:rgba(255,255,255,.1);font-size:11px;font-weight:600;color:#e2e8f0}
  .hint{position:fixed;top:14px;left:50%;transform:translateX(-50%);padding:5px 12px;border-radius:99px;background:rgba(11,14,22,.72);border:1px solid rgba(255,255,255,.14);font-family:ui-monospace,Consolas,monospace;font-size:11px;color:#cbd5e1;backdrop-filter:blur(6px);z-index:14;pointer-events:none;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis}
  .cross{position:fixed;left:50%;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;pointer-events:none;z-index:12;opacity:.82}
  .cross i{position:absolute;background:#fff;border-radius:2px;box-shadow:0 0 3px rgba(0,0,0,.9)}
  .cross .t{left:6px;top:0;width:2px;height:5px}.cross .b{left:6px;bottom:0;width:2px;height:5px}
  .cross .l{left:0;top:6px;width:5px;height:2px}.cross .r{right:0;top:6px;width:5px;height:2px}
  .dlg{position:fixed;left:50%;bottom:64px;transform:translateX(-50%);max-width:min(460px,90vw);padding:10px 18px;border-radius:12px;background:rgba(11,14,22,.88);border:1px solid rgba(167,139,250,.55);font-size:13px;font-weight:500;color:#ede9fe;text-align:center;z-index:25;display:none;box-shadow:0 12px 32px rgba(0,0,0,.45)}
  .actions{position:fixed;right:16px;bottom:18px;display:none;gap:8px;z-index:20}
  .btn{height:44px;padding:0 16px;border-radius:12px;border:2px solid rgba(255,255,255,.32);color:#fff;font-weight:700;font-size:12px;cursor:pointer;backdrop-filter:blur(6px)}
  .touch-only .actions{display:flex}
  .touch-only .btn{width:62px;height:62px;padding:0;border-radius:50%;font-size:11px}
  .stick{position:fixed;left:16px;bottom:18px;width:108px;height:108px;border-radius:50%;background:rgba(11,14,22,.48);border:2px solid rgba(255,255,255,.25);z-index:20;display:none}
  .touch-only .stick{display:block}
  .knob{position:absolute;left:32px;top:32px;width:44px;height:44px;border-radius:50%;background:rgba(139,92,246,.72);border:2px solid #ddd6fe;pointer-events:none}
  .scene-tag{position:fixed;top:14px;left:14px;padding:5px 10px;border-radius:10px;background:rgba(11,14,22,.65);border:1px solid rgba(255,255,255,.12);font-size:11px;font-weight:600;color:#94a3b8;z-index:14;pointer-events:none}
  .overlay{position:fixed;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(7,9,15,.76);backdrop-filter:blur(10px);z-index:40;text-align:center;padding:24px}
  .overlay.show{display:flex}
  .card{width:min(380px,92vw);padding:26px 24px;border-radius:20px;background:rgba(18,23,36,.94);border:1px solid rgba(255,255,255,.16);box-shadow:0 24px 60px rgba(0,0,0,.6);display:flex;flex-direction:column;gap:12px;align-items:center}
  .card h1{margin:0;font-size:24px;letter-spacing:.02em;color:#fff}
  .card p{margin:0;color:#94a3b8;font-size:13px;line-height:1.5}
  .card button{width:100%;padding:12px 18px;border-radius:12px;border:0;background:#7c3aed;color:#fff;font-size:14px;font-weight:700;cursor:pointer;transition:transform .1s,background .15s}
  .card button:hover{background:#8b5cf6}
  .card button.sec{background:rgba(255,255,255,.08);color:#e2e8f0;border:1px solid rgba(255,255,255,.14)}
  .card button.sec:hover{background:rgba(255,255,255,.15)}
  .scene-row{display:flex;gap:8px;width:100%}
  .badge{padding:3px 10px;border-radius:99px;background:rgba(124,58,237,.22);border:1px solid rgba(167,139,250,.4);color:#ddd6fe;font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
  .err{position:fixed;inset:0;display:none;place-items:center;background:#0b0e16;color:#fca5a5;padding:24px;text-align:center;z-index:99;font-size:14px}
</style>
</head>
<body>
<div class="scene-tag" id="sceneTag"></div>
<div class="hint" id="hint" style="display:none"></div>
<div class="hud-top" id="hudTop">
  <div class="pill" id="scorePill" style="display:none"><span id="score">0</span><span id="goal"></span></div>
  <button class="icon-btn" id="pauseBtn" title="Pausa (Esc)">❚❚</button>
</div>
<div class="cross" id="cross"><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i></div>
<div class="dlg" id="dlg"></div>
<div class="inv" id="inv"></div>
<div class="stick" id="stick"><div class="knob" id="knob"></div></div>
<div class="actions" id="actions">
  <button class="btn" id="btnGrab" style="background:#0891b2">Agarrar</button>
  <button class="btn" id="btnAtk" style="background:#ea580c">Atacar</button>
  <button class="btn" id="btnJmp" style="background:#7c3aed">Saltar</button>
</div>
<div class="overlay" id="menuOverlay">
  <div class="card">
    <span class="badge">Hecho con TROMAR Engine</span>
    <h1 id="menuTitle">${safeTitle}</h1>
    <p>WASD mover · Clic izq. golpear (y fijar mira) · Mantener clic der. agarrar · Doble clic lanzar · Espacio saltar · G recoger</p>
    <button id="playBtn">Jugar</button>
    <button class="sec" id="sceneSelectBtn" style="display:none">Cambiar escena</button>
  </div>
</div>
<div class="overlay" id="pauseOverlay">
  <div class="card">
    <h1 id="pauseTitle">Pausa</h1>
    <p id="pauseDesc">Juego pausado.</p>
    <button id="resumeBtn">Continuar</button>
    <button class="sec" id="restartBtn">Reiniciar nivel</button>
    <div class="scene-row" id="sceneButtons"></div>
  </div>
</div>
<div class="err" id="errBox"></div>

<script type="module">
let THREE;
try {
  THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
} catch (e) {
  const box = document.getElementById('errBox');
  box.style.display = 'grid';
  box.textContent = 'No se pudo cargar Three.js desde el CDN. Conéctate a internet para ejecutar este HTML standalone o ábrelo desde el servidor local de TROMAR.';
  throw e;
}

const DOC = ${payload};
const hud = Object.assign({
  enabled: false, startMenuEnabled: false, showScore: false, showInventory: false,
  showActionButtons: false, showControlsHint: false, showCrosshair: true, victoryScore: 100,
  attackLabel: 'Atacar', grabLabel: 'Agarrar', attackColor: '#ea580c', grabColor: '#0891b2', buttonScale: 1,
}, DOC.hud || {});

const isTouch = matchMedia('(pointer: coarse)').matches || innerWidth < 860;
if (isTouch) document.body.classList.add('touch-only');

const scorePill = document.getElementById('scorePill');
const scoreEl = document.getElementById('score');
const goalEl = document.getElementById('goal');
const invEl = document.getElementById('inv');
const dlgEl = document.getElementById('dlg');
const hintEl = document.getElementById('hint');
const crossEl = document.getElementById('cross');
const actionsEl = document.getElementById('actions');
const btnAtk = document.getElementById('btnAtk');
const btnGrab = document.getElementById('btnGrab');
const btnJmp = document.getElementById('btnJmp');
const menuOverlay = document.getElementById('menuOverlay');
const pauseOverlay = document.getElementById('pauseOverlay');
const pauseTitle = document.getElementById('pauseTitle');
const pauseDesc = document.getElementById('pauseDesc');
const sceneTag = document.getElementById('sceneTag');
const sceneButtons = document.getElementById('sceneButtons');

if (hud.showScore) {
  scorePill.style.display = 'block';
  goalEl.textContent = hud.victoryScore > 0 ? ' / ' + hud.victoryScore : '';
}
if (hud.showCrosshair === false) crossEl.style.display = 'none';
if (hud.showControlsHint) {
  hintEl.style.display = 'block';
  hintEl.textContent = hud.controlsHintText || 'WASD mover · Clic izq. golpear · Clic der. agarrar · Doble clic lanzar · Espacio saltar';
}
if (hud.showActionButtons && !isTouch) {
  actionsEl.style.display = 'flex';
  actionsEl.style.transform = \`scale(\${hud.buttonScale || 1})\`;
  actionsEl.style.transformOrigin = 'bottom right';
}
btnAtk.textContent = hud.attackLabel || 'Atacar';
btnAtk.style.background = hud.attackColor || '#ea580c';
btnGrab.textContent = hud.grabLabel || 'Agarrar';
btnGrab.style.background = hud.grabColor || '#0891b2';

// Audio procedural por superficie (Web Audio API)
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}
function playImpact(surface, intensity = 1) {
  const ctx = ensureAudio(); if (!ctx) return;
  const now = ctx.currentTime, gs = Math.max(.25, Math.min(1.4, intensity));
  if (surface === 'metal') {
    [1180, 1790, 2630].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f * (0.95 + Math.random() * 0.1), now);
      o.frequency.exponentialRampToValueAtTime(f * 0.86, now + 0.28);
      g.gain.setValueAtTime((0.14 / (i + 1)) * gs, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.22 + i * 0.06);
      o.connect(g); g.connect(ctx.destination); o.start(now); o.stop(now + 0.36);
    });
    return;
  }
  const o = ctx.createOscillator(), g = ctx.createGain();
  if (surface === 'cardboard') {
    o.type = 'sine'; o.frequency.setValueAtTime(165, now); o.frequency.exponentialRampToValueAtTime(58, now + 0.11);
    g.gain.setValueAtTime(0.28 * gs, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  } else if (surface === 'rubber') {
    o.type = 'sine'; o.frequency.setValueAtTime(125, now); o.frequency.exponentialRampToValueAtTime(210, now + 0.05); o.frequency.exponentialRampToValueAtTime(95, now + 0.16);
    g.gain.setValueAtTime(0.26 * gs, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  } else if (surface === 'wood') {
    o.type = 'triangle'; o.frequency.setValueAtTime(290, now); o.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    g.gain.setValueAtTime(0.22 * gs, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  } else {
    o.type = 'square'; o.frequency.setValueAtTime(420, now); o.frequency.exponentialRampToValueAtTime(140, now + 0.07);
    g.gain.setValueAtTime(0.12 * gs, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  }
  o.connect(g); g.connect(ctx.destination); o.start(now); o.stop(now + 0.2);
}
function playChime(kind) {
  const ctx = ensureAudio(); if (!ctx) return;
  const now = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = kind === 'win' ? 'triangle' : 'sine';
  if (kind === 'pickup') { o.frequency.setValueAtTime(520, now); o.frequency.setValueAtTime(780, now + 0.07); o.frequency.setValueAtTime(1040, now + 0.14); g.gain.setValueAtTime(0.18, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.28); }
  else if (kind === 'win') { o.frequency.setValueAtTime(523, now); o.frequency.setValueAtTime(659, now + 0.1); o.frequency.setValueAtTime(784, now + 0.2); o.frequency.setValueAtTime(1047, now + 0.32); g.gain.setValueAtTime(0.22, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.65); }
  else { o.frequency.setValueAtTime(180, now); o.frequency.exponentialRampToValueAtTime(420, now + 0.12); g.gain.setValueAtTime(0.1, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.14); }
  o.connect(g); g.connect(ctx.destination); o.start(now); o.stop(now + 0.7);
}

// Texturas PBR procedurales con normalMap real
const procCache = new Map();
function makeRng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function inferTex(name) {
  const n = (name || '').toLowerCase();
  if (/carton|cartón|caja|box|crate|paquete|cardboard/.test(n)) return 'cardboard';
  if (/madera|wood|tabla|tronco|rampa/.test(n)) return 'wood';
  if (/cromo|oro|metal|acero|hierro|pesada|diana|gong|steel|gold/.test(n)) return 'metal';
  if (/rebote|goma|caucho|rubber|pelota|bola/.test(n)) return 'rubber';
  if (/piedra|roca|stone|granito/.test(n)) return 'stone';
  if (/concreto|hormigon|cemento|asfalto|concrete|patio/.test(n)) return 'concrete';
  if (/ceramica|cerámica|cabeza|robot|nucleo|reliquia/.test(n)) return 'ceramic';
  if (/suelo|piso|plataforma|escenario|floor/.test(n)) return 'plaster';
  return 'none';
}
function inferSurface(md) {
  if (!md) return 'stone';
  if (md.surfaceType) return md.surfaceType;
  const t = md.proceduralTex && md.proceduralTex !== 'none' ? md.proceduralTex : inferTex(md.name);
  if (t === 'cardboard' || t === 'metal' || t === 'wood' || t === 'rubber' || t === 'ceramic') return t;
  if ((md.metalness || 0) >= 0.55) return 'metal';
  return 'stone';
}
function heightToNormal(hc, strength) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const oc = document.createElement('canvas'); oc.width = w; oc.height = h;
  const ctx = oc.getContext('2d'), dst = ctx.createImageData(w, h);
  const s = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (s(x + 1, y) - s(x - 1, y)) * strength, dy = (s(x, y + 1) - s(x, y - 1)) * strength;
    const len = Math.hypot(-dx, -dy, 1) || 1, i = (y * w + x) * 4;
    dst.data[i] = ((-dx / len) * .5 + .5) * 255; dst.data[i + 1] = ((-dy / len) * .5 + .5) * 255; dst.data[i + 2] = ((1 / len) * .5 + .5) * 255; dst.data[i + 3] = 255;
  }
  ctx.putImageData(dst, 0, 0); return oc;
}
function getProcTex(kind) {
  if (kind === 'none') return null;
  if (procCache.has(kind)) return procCache.get(kind);
  const S = 256, cc = document.createElement('canvas'), bc = document.createElement('canvas');
  cc.width = bc.width = S; cc.height = bc.height = S;
  const c = cc.getContext('2d'), b = bc.getContext('2d'), rng = makeRng(kind.length * 9176 + 1337);
  let ns = 2.0, rep = 1;
  if (kind === 'cardboard') {
    ns = 3.2;
    c.fillStyle = '#c99f6e'; c.fillRect(0, 0, S, S); b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y++) { const fl = Math.sin(y * 1.15) * 6; c.fillStyle = \`rgb(\${201+fl|0},\${159+fl*.85|0},\${110+fl*.65|0})\`; c.fillRect(0, y, S, 1); const bv = 128 + fl * 3.5 | 0; b.fillStyle = \`rgb(\${bv},\${bv},\${bv})\`; b.fillRect(0, y, S, 1); }
    for (let i = 0; i < 2800; i++) { const x = rng()*S, y = rng()*S, l = 1+rng()*5; c.fillStyle = rng() > .45 ? 'rgba(92,58,28,.14)' : 'rgba(242,216,178,.16)'; c.fillRect(x, y, l, 1); }
    c.fillStyle = 'rgba(72,42,18,.68)'; c.fillRect(0, S/2-2, S, 3); b.fillStyle = '#242424'; b.fillRect(0, S/2-2, S, 4);
    c.fillStyle = 'rgba(218,186,128,.64)'; c.fillRect(0, S/2-18, S, 36); b.fillStyle = '#9e9e9e'; b.fillRect(0, S/2-18, S, 36);
    c.fillStyle = 'rgba(214,180,122,.45)'; c.fillRect(S/2-16, 0, 32, S/2-18); c.fillRect(S/2-16, S/2+18, 32, S/2-18);
    c.strokeStyle = 'rgba(65,38,16,.55)'; c.lineWidth = 1.5; c.strokeRect(20, 22, 42, 22);
    c.fillStyle = 'rgba(65,38,16,.55)'; c.font = 'bold 9px monospace'; c.fillText('FRAGIL', 24, 36);
    c.strokeStyle = 'rgba(245,222,184,.35)'; c.lineWidth = 2; c.strokeRect(3, 3, S-6, S-6);
  } else if (kind === 'metal') {
    ns = 1.4; rep = 2;
    for (let y = 0; y < S; y++) { const v = 218 + (rng() - .5) * 26 | 0; c.fillStyle = \`rgb(\${v},\${v},\${Math.min(255,v+4)})\`; c.fillRect(0, y, S, 1); const bv = 128 + (rng() - .5) * 32 | 0; b.fillStyle = \`rgb(\${bv},\${bv},\${bv})\`; b.fillRect(0, y, S, 1); }
  } else if (kind === 'rubber') {
    ns = 2.6; rep = 2; c.fillStyle = '#f8f8f8'; c.fillRect(0, 0, S, S); b.fillStyle = '#787878'; b.fillRect(0, 0, S, S);
    for (let y = 8; y < S; y += 16) for (let x = 8; x < S; x += 16) { const ox = (Math.floor(y/16)%2)*8; c.fillStyle = 'rgba(0,0,0,.1)'; c.beginPath(); c.arc((x+ox)%S, y, 4, 0, 6.283); c.fill(); b.fillStyle = '#c4c4c4'; b.beginPath(); b.arc((x+ox)%S, y, 4, 0, 6.283); b.fill(); }
  } else if (kind === 'wood') {
    for (let y = 0; y < S; y++) { const sh = (Math.sin((y + Math.sin(y*.14)*14)*.35)*.5+.5)*38 | 0; c.fillStyle = \`rgb(\${172-sh},\${114-(sh*.7|0)},\${62-(sh*.45|0)})\`; c.fillRect(0, y, S, 1); const bv = 112+sh; b.fillStyle = \`rgb(\${bv},\${bv},\${bv})\`; b.fillRect(0, y, S, 1); }
    c.strokeStyle = 'rgba(60,32,12,.5)'; c.lineWidth = 3; for (let p = 0; p < 4; p++) { c.beginPath(); c.moveTo(0, p*64); c.lineTo(S, p*64); c.stroke(); }
  } else if (kind === 'concrete' || kind === 'stone') {
    ns = kind === 'stone' ? 3.2 : 2.2; rep = 4; const base = kind === 'stone' ? 148 : 190;
    c.fillStyle = \`rgb(\${base},\${base+2},\${base+5})\`; c.fillRect(0, 0, S, S); b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
    for (let i = 0; i < 3600; i++) { const x = rng()*S, y = rng()*S, sz = 1+rng()*4, v = base - 28 + rng()*56 | 0; c.fillStyle = \`rgba(\${v},\${v+1},\${v+3},.35)\`; c.fillRect(x, y, sz, sz); const bv = 80+rng()*100 | 0; b.fillStyle = \`rgb(\${bv},\${bv},\${bv})\`; b.fillRect(x, y, sz, sz); }
    if (kind === 'concrete') { c.strokeStyle = 'rgba(70,80,96,.2)'; c.lineWidth = 2; c.strokeRect(0, 0, S/2, S/2); c.strokeRect(S/2, S/2, S/2, S/2); }
  } else {
    ns = .9; rep = 4; c.fillStyle = '#eef2f6'; c.fillRect(0, 0, S, S); b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
    c.strokeStyle = 'rgba(148,163,184,.2)'; for (let g = 0; g <= S; g += 64) { c.beginPath(); c.moveTo(g,0); c.lineTo(g,S); c.stroke(); c.beginPath(); c.moveTo(0,g); c.lineTo(S,g); c.stroke(); }
  }
  const map = new THREE.CanvasTexture(cc); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(rep, rep); map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(heightToNormal(bc, ns)); normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.repeat.set(rep, rep);
  const out = { map, normalMap }; procCache.set(kind, out); return out;
}

// Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.08, 900);

// Sistema de chispas metálicas (SOLO metal, 8-20 líneas aditivas con gravedad y rebote)
const sparkBursts = [];
function emitMetalSparks(pt, normal, intensity = 1) {
  const count = Math.max(8, Math.min(20, Math.round(10 + intensity * 8)));
  const n = normal.clone().normalize();
  const t = (Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).cross(n).normalize();
  const bt = n.clone().cross(t).normalize();
  const ps = [], pos = new Float32Array(count * 6), col = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const az = Math.random() * 6.283, sp = .25 + Math.random() * .95;
    const d = n.clone().addScaledVector(t, Math.cos(az)*sp).addScaledVector(bt, Math.sin(az)*sp).normalize();
    const v = (2.8 + Math.random() * 5.2) * (.7 + intensity * .45);
    ps.push({ x: pt.x + n.x*.02, y: pt.y + n.y*.02, z: pt.z + n.z*.02, vx: d.x*v, vy: d.y*v+.5, vz: d.z*v, l: 0, m: .2 + Math.random()*.3 });
  }
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3), ca = new THREE.BufferAttribute(col, 3);
  geo.setAttribute('position', pa); geo.setAttribute('color', ca);
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; scene.add(lines);
  sparkBursts.push({ lines, ps, pa, ca });
}
function stepSparks(dt) {
  for (let b = sparkBursts.length - 1; b >= 0; b--) {
    const br = sparkBursts[b]; let alive = 0;
    const p = br.pa.array, c = br.ca.array;
    for (let i = 0; i < br.ps.length; i++) {
      const s = br.ps[i]; s.l += dt; const k = i * 6;
      if (s.l >= s.m) { p[k]=p[k+1]=p[k+2]=p[k+3]=p[k+4]=p[k+5]=0; c[k]=c[k+1]=c[k+2]=c[k+3]=c[k+4]=c[k+5]=0; continue; }
      alive++;
      const damp = Math.max(0, 1 - 1.6 * dt);
      s.vx *= damp; s.vy = s.vy * damp - 14.5 * dt; s.vz *= damp;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.y < 0.02) { s.y = 0.02; if (s.vy < 0) s.vy = -s.vy * .45; s.vx *= .72; s.vz *= .72; }
      const u = s.l / s.m, fade = Math.max(0, 1 - u * u), st = .022 + .014 * (1 - u);
      p[k]=s.x; p[k+1]=s.y; p[k+2]=s.z; p[k+3]=s.x-s.vx*st; p[k+4]=s.y-s.vy*st; p[k+5]=s.z-s.vz*st;
      c[k]=fade; c[k+1]=(.95-u*.35)*fade; c[k+2]=(.72-u*.65)*fade;
      c[k+3]=fade*.7; c[k+4]=.42*fade*.6; c[k+5]=.05*fade*.4;
    }
    br.pa.needsUpdate = true; br.ca.needsUpdate = true;
    if (!alive) { scene.remove(br.lines); br.lines.geometry.dispose(); br.lines.material.dispose(); sparkBursts.splice(b, 1); }
  }
}

// Estado global de partida y escenas
const SCENES = (DOC.scenes && DOC.scenes.length) ? DOC.scenes : [{ id: 'main', name: DOC.projectName || 'Nivel 1', nodes: DOC.nodes || [], keyframes: DOC.keyframes || [], world: DOC.world, render: DOC.render }];
let activeSceneIdx = Math.max(0, SCENES.findIndex(s => s.id === DOC.activeSceneId));
let status = hud.startMenuEnabled ? 'menu' : 'playing';
let score = 0, inventory = [], dlgTimer = null;
const player = { x: 0, y: 1.7, z: 6, yaw: 0, pitch: 0, vy: 0, grounded: true };
let activeNodes = [], activeKeyframes = [], bodies = [], meshes = [], staticPlatforms = [], grassUniforms = null;
let skyDome = null, sunFlare = null, sunDirVec = new THREE.Vector3(0.4, 0.7, 0.5), worldTime = 0;
let collected = new Set(), firedEnter = new Set(), npcStates = new Map(), held = null, holdDist = 3.2;
let lastMousePos = new THREE.Vector3(), throwVel = new THREE.Vector3();

function showDlg(txt, ms = 3600) {
  dlgEl.textContent = txt; dlgEl.style.display = 'block';
  if (dlgTimer) clearTimeout(dlgTimer);
  dlgTimer = setTimeout(() => { dlgEl.style.display = 'none'; }, ms);
}
function addScore(pts) {
  score += pts; scoreEl.textContent = String(score);
  if (hud.victoryScore > 0 && score >= hud.victoryScore && status === 'playing') {
    status = 'victory'; playChime('win');
    if (document.pointerLockElement) document.exitPointerLock();
    pauseTitle.textContent = '¡Victoria!';
    pauseDesc.textContent = \`Completaste el objetivo con \${score} puntos.\`;
    document.getElementById('resumeBtn').style.display = 'none';
    pauseOverlay.classList.add('show');
  }
}
function addItem(label) {
  inventory.push(label);
  if (hud.showInventory) {
    invEl.style.display = 'flex';
    invEl.innerHTML = inventory.slice(-8).map(it => \`<span>\${it.replace(/[<>&]/g,'')}</span>\`).join('');
  }
}

function sunDirOf(w) {
  const az = ((w?.sunAzimuth ?? 35) * Math.PI) / 180, el = ((w?.sunElevation ?? 28) * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
}

function buildSunFlare() {
  const sz = 256, c = document.createElement('canvas'); c.width = c.height = sz;
  const ctx = c.getContext('2d'), h = sz / 2;
  const g = ctx.createRadialGradient(h, h, 2, h, h, h);
  g.addColorStop(0, 'rgba(255,255,245,1)'); g.addColorStop(.16, 'rgba(255,238,195,.8)'); g.addColorStop(.45, 'rgba(255,198,120,.2)'); g.addColorStop(1, 'rgba(255,180,90,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, sz, sz);
  ctx.save(); ctx.translate(h, h);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    const rg = ctx.createLinearGradient(0, 0, h, 0);
    rg.addColorStop(0, 'rgba(255,250,230,.52)'); rg.addColorStop(.55, 'rgba(255,220,160,.12)'); rg.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, i%2===0?-2:-1, h, i%2===0?4:2);
  }
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, rr = 22 + (i%7)*14, mx = Math.cos(a)*rr, my = Math.sin(a)*rr, mr = 1.6+(i%3)*1.4;
    const mg = ctx.createRadialGradient(mx,my,0,mx,my,mr*2); mg.addColorStop(0,'rgba(255,248,220,.7)'); mg.addColorStop(1,'rgba(255,210,140,0)');
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx,my,mr*2,0,6.283); ctx.fill();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
}

function buildSky(world) {
  if (!world || world.skyPreset === 'studio') return null;
  const sd = sunDirOf(world); sunDirVec.copy(sd);
  const u = {
    uTop: { value: new THREE.Color(world.skyTop || '#2563eb') },
    uHorizon: { value: new THREE.Color(world.skyHorizon || '#ffb26b') },
    uBottom: { value: new THREE.Color(world.skyBottom || '#1e293b') },
    uSunDir: { value: sd.clone() },
    uSunColor: { value: new THREE.Color(world.sunColor || '#fff2d6') },
    uStars: { value: world.stars || 0 },
    uClouds: { value: world.cloudsEnabled ? 1 : 0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: \`
      uniform vec3 uTop,uHorizon,uBottom,uSunDir,uSunColor;uniform float uStars,uClouds,uTime;varying vec3 vD;
      float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
      void main(){vec3 d=normalize(vD);float y=d.y;vec3 col=y>=0.?mix(uHorizon,uTop,pow(clamp(y,0.,1.),.55)):mix(uHorizon,uBottom,pow(clamp(-y,0.,1.),.5));
      if(uStars>.01&&y>.02){vec3 c=floor(d*140.);float st=pow(h21(c.xz+c.y*17.),34.)*8.;col+=vec3(.85,.9,1.)*st*uStars*smoothstep(.02,.2,y);}
      float sd=max(dot(d,normalize(uSunDir)),0.);col+=uSunColor*(smoothstep(.9985,.9995,sd)*2.4+pow(sd,24.)*.35+pow(sd,5.)*.18);
      if(uClouds>.01&&y>.02){vec2 uv=d.xz/(y+.15)*1.1+vec2(uTime*.03,uTime*.012);float n=vn(uv)*.7+vn(uv*2.3+5.1)*.3;float cl=smoothstep(.52,.78,n)*smoothstep(0.,.15,y);col=mix(col,mix(vec3(.75,.8,1.),uSunColor,.35),cl*.75);}
      gl_FragColor=vec4(col,1.);}\`
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), mat); m.frustumCulled = false; m.renderOrder = -20; return m;
}

function makeGeo(n) {
  const p = n.params || {};
  switch (n.primitive) {
    case 'sphere': return new THREE.SphereGeometry(p.radius || 0.5, 24, 16);
    case 'icosphere': return new THREE.IcosahedronGeometry(p.radius || 0.5, Math.round(p.detail || 1));
    case 'cylinder': return new THREE.CylinderGeometry(p.radiusTop || 0.5, p.radiusBottom || 0.5, p.height || 1, 20);
    case 'cone': return new THREE.ConeGeometry(p.radius || 0.5, p.height || 1, 20);
    case 'plane': case 'water': return new THREE.PlaneGeometry(p.width || 24, p.depth || p.height || 24, 1, 1).rotateX(-Math.PI/2);
    case 'terrain': return new THREE.PlaneGeometry(p.size || 32, p.size || 32, 16, 16).rotateX(-Math.PI/2);
    case 'torus': return new THREE.TorusGeometry(p.radius || 0.5, p.tube || 0.16, 16, 40).rotateX(Math.PI/2);
    case 'capsule': return new THREE.CapsuleGeometry(p.radius || 0.35, p.length || 0.9, 8, 16);
    case 'torusknot': return new THREE.TorusKnotGeometry(p.radius || 0.5, p.tube || 0.14, 64, 10);
    case 'wedge': {
      const w = p.width || 3, h = p.height || 1.5, d = p.depth || 2.5;
      const sh = new THREE.Shape(); sh.moveTo(-d/2, 0); sh.lineTo(d/2, 0); sh.lineTo(d/2, h); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w/2); g.rotateY(Math.PI/2); return g;
    }
    case 'rock': {
      const g = new THREE.IcosahedronGeometry(p.radius || 0.7, 1), pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) { const f = .8 + .28 * Math.sin(i * 3.1 + (p.seed || 1)); pa.setXYZ(i, pa.getX(i)*f*1.1, pa.getY(i)*f*.7, pa.getZ(i)*f*.95); }
      g.computeVertexNormals(); return g;
    }
    case 'spawn': return new THREE.CylinderGeometry(p.radius || 0.85, (p.radius || 0.85)*1.05, 0.12, 24);
    default: return new THREE.BoxGeometry(p.width || 1, p.height || 1, p.depth || 1, 4, 4, 4);
  }
}

function loadScene(idx) {
  activeSceneIdx = Math.max(0, Math.min(SCENES.length - 1, idx));
  const sc = SCENES[activeSceneIdx];
  while (scene.children.length) scene.remove(scene.children[0]);
  sparkBursts.length = 0; bodies = []; meshes = []; staticPlatforms = []; grassUniforms = null;
  collected.clear(); firedEnter.clear(); npcStates.clear(); held = null;
  activeNodes = sc.nodes || []; activeKeyframes = sc.keyframes || [];
  const world = sc.world || DOC.world || {};
  const rs = sc.render || DOC.render || {};
  renderer.toneMappingExposure = rs.exposure ?? 1.0;
  scene.background = new THREE.Color(world.skyPreset && world.skyPreset !== 'studio' ? (world.skyBottom || '#1e293b') : (rs.background || '#0b0e16'));
  scene.fog = rs.fogEnabled ? new THREE.Fog(rs.fogColor || world.skyHorizon || '#1e293b', rs.fogNear || 18, rs.fogFar || 120) : null;
  sceneTag.textContent = sc.name || 'Escena';

  skyDome = buildSky(world);
  if (skyDome) {
    scene.add(skyDome);
    sunFlare = buildSunFlare();
    scene.add(sunFlare);
  }

  const hemi = new THREE.HemisphereLight(rs.hemiSkyColor || '#dbe8ff', rs.hemiGroundColor || '#6e6255', rs.hemiIntensity ?? 0.65);
  scene.add(hemi);

  if (world.skyPreset && world.skyPreset !== 'studio' && world.sunEnabled !== false) {
    const sd = sunDirOf(world);
    const sun = new THREE.DirectionalLight(world.sunColor || '#fff2d6', world.sunIntensity ?? 2.2);
    sun.position.set(sd.x * 45, Math.max(4, sd.y * 45), sd.z * 45);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.04;
    const oc = sun.shadow.camera; oc.left = oc.bottom = -26; oc.right = oc.top = 26; oc.near = 1; oc.far = 110;
    scene.add(sun);
  }

  const matMap = new Map((DOC.materials || []).map(m => [m.id, m]));
  let hasUserLight = false;
  for (const n of activeNodes) {
    if (!n.visible) continue;
    if (n.kind === 'light') {
      hasUserLight = true;
      const col = new THREE.Color(n.color || '#fff');
      let l;
      if (n.lightType === 'directional') {
        l = new THREE.DirectionalLight(col, n.intensity ?? 2.0);
        l.position.set(n.position.x, n.position.y, n.position.z);
        l.castShadow = n.castShadow !== false; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0012; l.shadow.normalBias = 0.04;
        const oc = l.shadow.camera; oc.left = oc.bottom = -24; oc.right = oc.top = 24;
      } else if (n.lightType === 'spot') {
        l = new THREE.SpotLight(col, n.intensity ?? 18, n.distance ?? 25, n.angle ?? 0.5, n.penumbra ?? 0.35);
        l.position.set(n.position.x, n.position.y, n.position.z);
      } else {
        l = new THREE.PointLight(col, n.intensity ?? 12, n.distance ?? 20);
        l.position.set(n.position.x, n.position.y, n.position.z);
      }
      scene.add(l);
      continue;
    }
    if (n.kind !== 'mesh') continue;
    if (n.primitive === 'grass') {
      const p = n.params || {}, cnt = Math.min(700, p.count || 320), rad = p.radius || 8, h = p.bladeHeight || 0.45;
      const bg = new THREE.ConeGeometry(0.045, h, 3); bg.translate(0, h / 2, 0);
      const bm = new THREE.MeshStandardMaterial({ color: matMap.get(n.materialId)?.color || '#5da83a', roughness: 0.9 });
      const im = new THREE.InstancedMesh(bg, bm, cnt);
      const d = new THREE.Object3D(), r = makeRng((p.seed || 1) * 48271);
      for (let i = 0; i < cnt; i++) {
        const a = r() * 6.283, rr = Math.sqrt(r()) * rad;
        d.position.set(Math.cos(a)*rr, 0, Math.sin(a)*rr);
        d.rotation.set((r()-.5)*.2, r()*6.283, (r()-.5)*.2);
        d.scale.setScalar(.7 + r()*.65); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
      }
      im.position.set(n.position.x, n.position.y, n.position.z);
      im.instanceMatrix.needsUpdate = true;
      scene.add(im);
      continue;
    }
    const md = matMap.get(n.materialId) || {};
    const texKind = md.proceduralTex || inferTex(md.name || n.name);
    const proc = texKind !== 'none' ? getProcTex(texKind) : null;
    const surface = inferSurface(Object.assign({}, md, { name: md.name || n.name }));
    const mat = new THREE.MeshStandardMaterial({
      color: md.color || '#94a3b8',
      roughness: md.roughness ?? 0.65,
      metalness: md.metalness ?? 0.08,
      emissive: md.emissive || '#000000',
      emissiveIntensity: md.emissiveIntensity || 0,
      transparent: (md.opacity ?? 1) < 1 || n.primitive === 'water',
      opacity: n.primitive === 'water' ? 0.72 : (md.opacity ?? 1),
      map: proc ? proc.map : null,
      normalMap: proc ? proc.normalMap : null,
    });
    const m = new THREE.Mesh(makeGeo(n), mat);
    m.position.set(n.position.x, n.position.y, n.position.z);
    m.rotation.set(n.rotation.x * Math.PI/180, n.rotation.y * Math.PI/180, n.rotation.z * Math.PI/180);
    m.scale.set(n.scale.x || 1, n.scale.y || 1, n.scale.z || 1);
    m.castShadow = n.primitive !== 'plane' && n.primitive !== 'terrain' && n.primitive !== 'water' && n.primitive !== 'spawn';
    m.receiveShadow = true;
    m.userData = { node: n, surface, basePos: m.position.clone() };
    scene.add(m);
    if (n.primitive !== 'spawn' && n.primitive !== 'water') {
      meshes.push(m);
      const box = new THREE.Box3().setFromObject(m);
      const size = box.getSize(new THREE.Vector3());
      const isStatic = n.physicsType === 'Estática' || n.primitive === 'plane' || n.primitive === 'terrain';
      if (isStatic && n.physicsEnabled !== false) staticPlatforms.push({ min: box.min, max: box.max, isPlane: n.primitive === 'plane' || n.primitive === 'terrain' });
      bodies.push({
        id: n.id, mesh: m, node: n, surface,
        dynamic: n.physicsEnabled && n.physicsType === 'Dinámica',
        vel: new THREE.Vector3(),
        half: size.multiplyScalar(0.5),
        restitution: Math.max(0.05, Math.min(0.95, n.restitution ?? 0.25)),
        friction: n.friction ?? 0.7,
        mass: Math.max(0.2, n.mass ?? 1),
      });
    }
  }
  if (!hasUserLight && (!world.skyPreset || world.skyPreset === 'studio')) {
    const k = new THREE.DirectionalLight(0xfff4e6, 2.0); k.position.set(7, 13, 8); k.castShadow = true; scene.add(k);
  }
  const spawn = activeNodes.find(n => n.primitive === 'spawn' && n.visible);
  player.x = spawn ? spawn.position.x : 0;
  player.y = spawn ? spawn.position.y + 1.7 : 1.7;
  player.z = spawn ? spawn.position.z : 7;
  player.yaw = spawn ? spawn.rotation.y * Math.PI/180 : 0;
  player.pitch = -0.06; player.vy = 0;
  camera.position.set(player.x, player.y, player.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(player.pitch, player.yaw, 0);
  updateSceneButtons();
}

function updateSceneButtons() {
  sceneButtons.innerHTML = '';
  if (SCENES.length < 2) return;
  document.getElementById('sceneSelectBtn').style.display = 'block';
  SCENES.forEach((s, i) => {
    const b = document.createElement('button');
    b.className = i === activeSceneIdx ? '' : 'sec';
    b.textContent = s.name || ('Nivel ' + (i+1));
    b.onclick = () => { loadScene(i); pauseOverlay.classList.remove('show'); document.getElementById('resumeBtn').style.display = 'block'; status = 'playing'; };
    sceneButtons.appendChild(b);
  });
}

function runEvents(trigger, sourceNodeId, worldPt) {
  for (const ev of (DOC.events || [])) {
    if (!ev.enabled || ev.trigger !== trigger) continue;
    if (ev.sourceNodeId && ev.sourceNodeId !== sourceNodeId) continue;
    const k = ev.id + ':' + (sourceNodeId || '');
    if (trigger === 'enter' && firedEnter.has(k)) continue;
    if (trigger === 'enter') firedEnter.add(k);
    if (ev.action === 'score') addScore(ev.amount ?? 10);
    else if (ev.action === 'dialogue') showDlg(ev.value || ev.name);
    else if (ev.action === 'sound') playChime('pickup');
    else if (ev.action === 'spawn' && worldPt) emitMetalSparks(worldPt, new THREE.Vector3(0,1,0), 1.0);
    else if (ev.action === 'scene' && ev.value) {
      const idx = SCENES.findIndex(s => s.id === ev.value || s.name === ev.value);
      if (idx >= 0) loadScene(idx);
    }
  }
}

const ray = new THREE.Raycaster();
function doAttack() {
  if (status !== 'playing') return;
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = ray.intersectObjects(meshes, false);
  if (!hits.length || hits[0].distance > 16) { playImpact('wood', 0.35); return; }
  const h = hits[0], mesh = h.object, ud = mesh.userData, node = ud.node, surface = ud.surface;
  const falloff = Math.max(0.2, Math.min(1, 1.15 - h.distance / 16));
  playImpact(surface, falloff);

  // Chispas diminutas brillantes SOLO al golpear METAL
  const wn = h.face ? h.face.normal.clone().transformDirection(mesh.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
  if (surface === 'metal') emitMetalSparks(h.point, wn, falloff);

  // Abolladura real según material y fuerza
  const dent = surface === 'cardboard' ? 0.24 * falloff : surface === 'metal' ? 0.12 * falloff : surface === 'wood' ? 0.08 * falloff : 0;
  if (dent > 0 && node.primitive !== 'plane' && node.primitive !== 'terrain') {
    const pos = mesh.geometry.attributes.position;
    const lp = mesh.worldToLocal(h.point.clone());
    const ld = mesh.worldToLocal(h.point.clone().add(ray.ray.direction)).sub(lp).normalize();
    const r = (mesh.geometry.boundingSphere?.radius || 1) * (surface === 'cardboard' ? 0.48 : 0.32);
    const r2 = r * r;
    let moved = false;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const d2 = (vx-lp.x)**2 + (vy-lp.y)**2 + (vz-lp.z)**2;
      if (d2 <= r2) { const w = 1 - Math.sqrt(d2)/r; pos.setXYZ(i, vx+ld.x*w*w*dent, vy+ld.y*w*w*dent, vz+ld.z*w*w*dent); moved = true; }
    }
    if (moved) { pos.needsUpdate = true; mesh.geometry.computeVertexNormals(); }
  }

  // Impulso físico real
  const b = bodies.find(x => x.id === node.id);
  if (b && b.dynamic) {
    const mul = surface === 'rubber' ? 1.65 : surface === 'cardboard' ? 1.35 : surface === 'metal' ? 0.9 : 1.0;
    b.vel.addScaledVector(ray.ray.direction, (6 + falloff * 10) * mul / Math.sqrt(b.mass));
    b.vel.y = Math.max(b.vel.y, 2.2 + falloff * 3.5);
  }
  if (node.combat?.scoreValue && !node.combat.collectible) addScore(node.combat.scoreValue);
  runEvents('attack', node.id, h.point);
}

function tryGrabOrCollect() {
  if (status !== 'playing') return false;
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = ray.intersectObjects(meshes, false);
  if (!hits.length || hits[0].distance > 12) return false;
  const h = hits[0], node = h.object.userData.node;
  if (node.combat?.collectible && !collected.has(node.id)) {
    collected.add(node.id);
    h.object.visible = false;
    addItem(node.combat.itemName || node.name);
    addScore(node.combat.scoreValue ?? 20);
    playChime('pickup');
    showDlg('Recogiste: ' + (node.combat.itemName || node.name), 2200);
    runEvents('touch', node.id, h.point);
    return false;
  }
  const b = bodies.find(x => x.id === node.id);
  if (b && b.dynamic) {
    held = b; holdDist = Math.max(2.0, Math.min(5.2, h.distance));
    lastMousePos.copy(b.mesh.position); throwVel.set(0, 0, 0);
    btnGrab.textContent = 'Soltar';
    return true;
  }
  runEvents('touch', node.id, h.point);
  return false;
}
function releaseHeld(fling = 1.0) {
  if (!held) return;
  held.vel.copy(throwVel).multiplyScalar(fling);
  held = null;
  btnGrab.textContent = hud.grabLabel || 'Agarrar';
}

// Controles PC (Pointer Lock + clic izq atacar + clic der mantener agarrar + doble clic lanzar)
const keys = new Set();
const stick = { x: 0, y: 0 };
let lastClickAt = 0, touchLooking = false, lx = 0, ly = 0;
function togglePause() {
  if (status === 'menu' || status === 'victory') return;
  if (status === 'playing') {
    status = 'paused'; if (document.pointerLockElement) document.exitPointerLock();
    pauseTitle.textContent = 'Pausa'; pauseDesc.textContent = 'Pulsa Continuar o Esc para volver.';
    document.getElementById('resumeBtn').style.display = 'block'; pauseOverlay.classList.add('show');
  } else {
    status = 'playing'; pauseOverlay.classList.remove('show');
  }
}
document.getElementById('playBtn').onclick = () => { ensureAudio(); menuOverlay.classList.remove('show'); status = 'playing'; if (!isTouch) renderer.domElement.requestPointerLock?.(); };
document.getElementById('sceneSelectBtn').onclick = () => { menuOverlay.classList.remove('show'); pauseTitle.textContent = 'Escenas'; pauseDesc.textContent = 'Elige un nivel:'; pauseOverlay.classList.add('show'); };
document.getElementById('resumeBtn').onclick = togglePause;
document.getElementById('pauseBtn').onclick = togglePause;
document.getElementById('restartBtn').onclick = () => { score = 0; scoreEl.textContent = '0'; inventory = []; invEl.style.display = 'none'; loadScene(activeSceneIdx); status = 'playing'; document.getElementById('resumeBtn').style.display = 'block'; pauseOverlay.classList.remove('show'); };
if (hud.startMenuEnabled) menuOverlay.classList.add('show');

window.addEventListener('keydown', e => {
  if (e.code === 'Escape') { togglePause(); return; }
  keys.add(e.code);
  if (e.code === 'KeyF') doAttack();
  if (e.code === 'KeyG') { if (held) releaseHeld(1.2); else tryGrabOrCollect(); }
  if (e.code === 'Space' && status === 'playing' && player.grounded) { player.vy = 6.6; player.grounded = false; playChime('jump'); }
});
window.addEventListener('keyup', e => keys.delete(e.code));
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
renderer.domElement.addEventListener('pointerdown', e => {
  if (status !== 'playing') return;
  ensureAudio();
  if (e.pointerType === 'touch') { touchLooking = true; lx = e.clientX; ly = e.clientY; return; }
  if (e.button === 2) { if (!held) tryGrabOrCollect(); return; }
  if (e.button === 0) {
    const now = performance.now();
    if (now - lastClickAt < 280) { if (held) releaseHeld(1.65); else tryGrabOrCollect(); }
    else {
      if (document.pointerLockElement === renderer.domElement) doAttack();
      else { renderer.domElement.requestPointerLock?.(); doAttack(); }
    }
    lastClickAt = now;
  }
});
window.addEventListener('pointerup', e => {
  touchLooking = false;
  if (e.button === 2 && held) releaseHeld(1.25);
});
window.addEventListener('mousemove', e => {
  if (status !== 'playing') return;
  if (document.pointerLockElement === renderer.domElement) {
    player.yaw -= e.movementX * 0.0022;
    player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - e.movementY * 0.0022));
  }
});
window.addEventListener('pointermove', e => {
  if (!touchLooking || status !== 'playing') return;
  player.yaw -= (e.clientX - lx) * 0.0045;
  player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - (e.clientY - ly) * 0.0045));
  lx = e.clientX; ly = e.clientY;
});

btnAtk.onclick = doAttack;
btnGrab.onclick = () => { if (held) releaseHeld(1.2); else tryGrabOrCollect(); };
btnJmp.onclick = () => { if (player.grounded) { player.vy = 6.6; player.grounded = false; playChime('jump'); } };
const stickEl = document.getElementById('stick'), knob = document.getElementById('knob');
let sId = null;
stickEl.addEventListener('pointerdown', e => { sId = e.pointerId; e.stopPropagation(); });
stickEl.addEventListener('pointermove', e => {
  if (e.pointerId !== sId) return;
  const r = stickEl.getBoundingClientRect();
  const dx = Math.max(-34, Math.min(34, e.clientX - (r.left + r.width/2)));
  const dy = Math.max(-34, Math.min(34, e.clientY - (r.top + r.height/2)));
  knob.style.transform = \`translate(\${dx}px,\${dy}px)\`; stick.x = dx/34; stick.y = -dy/34;
});
window.addEventListener('pointerup', e => { if (e.pointerId === sId) { sId = null; stick.x = stick.y = 0; knob.style.transform = 'none'; } });
window.addEventListener('resize', () => { camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

function sampleKeyframes(nodeId, t) {
  const list = activeKeyframes.filter(k => k.nodeId === nodeId).sort((a, b) => a.time - b.time);
  if (list.length < 2) return null;
  const dur = list[list.length - 1].time || 10, u = t % dur;
  let a = list[0], b = list[list.length - 1];
  for (let i = 0; i < list.length - 1; i++) if (u >= list[i].time && u <= list[i+1].time) { a = list[i]; b = list[i+1]; break; }
  const k = b.time > a.time ? (u - a.time) / (b.time - a.time) : 0;
  const lp = (x, y) => x + (y - x) * k;
  return {
    px: lp(a.transform.position.x, b.transform.position.x), py: lp(a.transform.position.y, b.transform.position.y), pz: lp(a.transform.position.z, b.transform.position.z),
    rx: lp(a.transform.rotation.x, b.transform.rotation.x), ry: lp(a.transform.rotation.y, b.transform.rotation.y), rz: lp(a.transform.rotation.z, b.transform.rotation.z),
  };
}

function floorHeightAt(x, z, curY) {
  let maxY = 0;
  for (const pl of staticPlatforms) {
    if (x >= pl.min.x - 0.1 && x <= pl.max.x + 0.1 && z >= pl.min.z - 0.1 && z <= pl.max.z + 0.1) {
      if (pl.max.y <= curY + 0.75 && pl.max.y > maxY) maxY = pl.max.y;
    }
  }
  return maxY;
}

loadScene(activeSceneIdx);
let last = performance.now(), elapsed = 0, acc = 0;
const STEP = 1 / 60;
const fwdV = new THREE.Vector3(), rightV = new THREE.Vector3(), camDir = new THREE.Vector3();

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000)); last = now;
  if (status === 'playing') {
    elapsed += dt; acc += dt;
    // Movimiento jugador
    let fwd = stick.y, right = stick.x;
    if (keys.has('KeyW') || keys.has('ArrowUp')) fwd += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) fwd -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;
    const len = Math.hypot(fwd, right);
    const spd = (keys.has('ShiftLeft') ? 9.5 : 5.8) * dt;
    if (len > 0) {
      fwd /= len; right /= len;
      player.x += (-Math.sin(player.yaw)*fwd + Math.cos(player.yaw)*right) * spd;
      player.z += (-Math.cos(player.yaw)*fwd - Math.sin(player.yaw)*right) * spd;
    }
    const groundY = floorHeightAt(player.x, player.z, player.y - 1.7);
    player.vy -= 17.5 * dt;
    player.y += player.vy * dt;
    if (player.y <= groundY + 1.7) { player.y = groundY + 1.7; player.vy = 0; player.grounded = true; }
    // Límites del patio para evitar caer al vacío
    player.x = Math.max(-18, Math.min(18, player.x));
    player.z = Math.max(-18, Math.min(18, player.z));

    camera.position.set(player.x, player.y, player.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(player.pitch, player.yaw, 0);

    // Llevar objeto agarrado + calcular velocidad de lanzamiento
    if (held) {
      camera.getWorldDirection(camDir);
      const tgt = camera.position.clone().addScaledVector(camDir, holdDist);
      tgt.y = Math.max(held.half.y + 0.05, tgt.y);
      throwVel.copy(tgt).sub(lastMousePos).divideScalar(Math.max(0.012, dt)).clampLength(0, 18);
      lastMousePos.copy(tgt);
      held.mesh.position.copy(tgt);
      held.vel.set(0, 0, 0);
    }

    // Físicas de paso fijo 60 Hz
    while (acc >= STEP) {
      acc -= STEP;
      for (const b of bodies) {
        if (!b.dynamic || b === held) continue;
        b.vel.y -= 15.5 * STEP;
        b.mesh.position.addScaledVector(b.vel, STEP);
        const fY = floorHeightAt(b.mesh.position.x, b.mesh.position.z, b.mesh.position.y - b.half.y + 0.35);
        if (b.mesh.position.y - b.half.y < fY) {
          b.mesh.position.y = fY + b.half.y;
          if (Math.abs(b.vel.y) > 2.2) {
            if (b.surface === 'metal') emitMetalSparks(new THREE.Vector3(b.mesh.position.x, fY, b.mesh.position.z), new THREE.Vector3(0,1,0), 0.35);
            playImpact(b.surface, Math.min(0.8, Math.abs(b.vel.y) / 10));
          }
          if (b.vel.y < 0) b.vel.y = -b.vel.y * b.restitution;
          const damp = Math.max(0.5, 1 - b.friction * 0.14);
          b.vel.x *= damp; b.vel.z *= damp;
          if (Math.abs(b.vel.y) < 0.25) b.vel.y = 0;
        }
        // Mantener cuerpos dentro del patio
        if (Math.abs(b.mesh.position.x) > 13) { b.mesh.position.x = Math.sign(b.mesh.position.x) * 13; b.vel.x = -b.vel.x * 0.55; }
        if (Math.abs(b.mesh.position.z) > 13) { b.mesh.position.z = Math.sign(b.mesh.position.z) * 13; b.vel.z = -b.vel.z * 0.55; }
      }
      // Colisiones simples esfera/caja entre cuerpos dinámicos
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i]; if (!a.dynamic || a === held) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j]; if (!b.dynamic || b === held) continue;
          const dx = b.mesh.position.x - a.mesh.position.x, dy = b.mesh.position.y - a.mesh.position.y, dz = b.mesh.position.z - a.mesh.position.z;
          const minD = Math.min(a.half.x, a.half.y) + Math.min(b.half.x, b.half.y);
          const dist = Math.hypot(dx, dy, dz);
          if (dist > 0.001 && dist < minD) {
            const nx = dx / dist, ny = dy / dist, nz = dz / dist, overlap = (minD - dist) * 0.5;
            a.mesh.position.x -= nx * overlap; a.mesh.position.y -= ny * overlap; a.mesh.position.z -= nz * overlap;
            b.mesh.position.x += nx * overlap; b.mesh.position.y += ny * overlap; b.mesh.position.z += nz * overlap;
            const rvx = b.vel.x - a.vel.x, rvy = b.vel.y - a.vel.y, rvz = b.vel.z - a.vel.z;
            const sep = rvx * nx + rvy * ny + rvz * nz;
            if (sep < 0) {
              const e = Math.min(a.restitution, b.restitution);
              const jImp = -(1 + e) * sep / (1 / a.mass + 1 / b.mass);
              a.vel.x -= (jImp / a.mass) * nx; a.vel.y -= (jImp / a.mass) * ny; a.vel.z -= (jImp / a.mass) * nz;
              b.vel.x += (jImp / b.mass) * nx; b.vel.y += (jImp / b.mass) * ny; b.vel.z += (jImp / b.mass) * nz;
            }
          }
        }
      }
    }

    // Keyframes + IA de NPC + eventos por proximidad (enter) + auto-recoger reliquias cercanas
    for (const m of meshes) {
      const n = m.userData.node;
      if (n.combat?.collectible && !collected.has(n.id)) {
        const d = Math.hypot(player.x - m.position.x, player.y - 0.8 - m.position.y, player.z - m.position.z);
        if (d < 1.65) {
          collected.add(n.id); m.visible = false;
          addItem(n.combat.itemName || n.name); addScore(n.combat.scoreValue ?? 20);
          playChime('pickup'); showDlg('Recogiste: ' + (n.combat.itemName || n.name), 2200);
          runEvents('touch', n.id, m.position);
        }
      }
      const kf = sampleKeyframes(n.id, elapsed);
      if (kf) {
        m.position.set(kf.px, kf.py, kf.pz);
        m.rotation.set(kf.rx * Math.PI/180, kf.ry * Math.PI/180, kf.rz * Math.PI/180);
      } else if (n.tag === 'NPC') {
        let st = npcStates.get(n.id); if (!st) { st = { wi: 0 }; npcStates.set(n.id, st); }
        const wps = n.waypoints && n.waypoints.length >= 2 ? n.waypoints : [{ x: n.position.x - 4, z: n.position.z }, { x: n.position.x + 4, z: n.position.z }];
        const wp = wps[st.wi % wps.length], dx = wp.x - m.position.x, dz = wp.z - m.position.z, dist = Math.hypot(dx, dz);
        if (dist < 0.6) st.wi = (st.wi + 1) % wps.length;
        else { m.position.x += (dx/dist) * 2.8 * dt; m.position.z += (dz/dist) * 2.8 * dt; m.rotation.y = Math.atan2(dx, dz); }
      }
      for (const ev of (DOC.events || [])) {
        if (ev.enabled && ev.trigger === 'enter' && ev.sourceNodeId === n.id) {
          const d = Math.hypot(player.x - m.position.x, player.z - m.position.z);
          if (d <= (ev.radius || 3.5)) runEvents('enter', n.id, m.position);
        }
      }
    }
  }
  if (skyDome) {
    skyDome.position.copy(camera.position);
    worldTime += dt * 4;
    skyDome.material.uniforms.uTime.value = worldTime;
    if (sunFlare) {
      camera.getWorldDirection(camDir);
      const look = Math.max(0, camDir.dot(sunDirVec));
      const gl = Math.pow(Math.max(0, (look - 0.55) / 0.45), 2.2);
      sunFlare.visible = gl > 0.01;
      if (sunFlare.visible) {
        sunFlare.position.copy(camera.position).addScaledVector(sunDirVec, 200);
        const s = 54 + gl * 90; sunFlare.scale.set(s, s, 1); sunFlare.material.opacity = Math.min(0.85, gl * 0.8);
      }
    }
  }
  stepSparks(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
</script>
</body>
</html>`;

  const filename = `${sanitizeFileName(doc.projectName, 'Juego_Tromar')}_jugable.html`;
  return { filename, bytes: textToBytes(html), mime: 'text/html' };
}
