import type { AudioMixerSettings, ResourceItem, SceneNode, SurfaceType, Vec3 } from '../types';

/* ============================================================================
 * Motor de Audio 3D Espacial (Web Audio API):
 * - Buses: Master -> Música, SFX, Ambiente
 * - PannerNode 3D con atenuación por distancia real
 * - Reproduce clips importados (.mp3/.ogg/.wav) + SFX sintéticos ligeros
 *   para impactos (Atacar), tocar entorno, recoger objetos, daño y pasos.
 * ========================================================================== */

export const DEFAULT_AUDIO_MIXER: AudioMixerSettings = {
  master: 0.9,
  music: 0.65,
  sfx: 0.9,
  ambient: 0.55,
  muted: false,
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private activeNodes = new Map<string, { src: AudioBufferSourceNode; panner: PannerNode; gain: GainNode }>();
  private mixer: AudioMixerSettings = { ...DEFAULT_AUDIO_MIXER };

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      const master = ctx.createGain();
      const music = ctx.createGain();
      const sfx = ctx.createGain();
      const ambient = ctx.createGain();
      music.connect(master);
      sfx.connect(master);
      ambient.connect(master);
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      this.musicGain = music;
      this.sfxGain = sfx;
      this.ambientGain = ambient;
      this.applyMixer(this.mixer);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  applyMixer(settings?: AudioMixerSettings) {
    this.mixer = { ...DEFAULT_AUDIO_MIXER, ...(settings ?? {}) };
    if (!this.masterGain || !this.musicGain || !this.sfxGain || !this.ambientGain) return;
    this.masterGain.gain.value = this.mixer.muted ? 0 : Math.max(0, Math.min(1.5, this.mixer.master));
    this.musicGain.gain.value = Math.max(0, Math.min(1.5, this.mixer.music));
    this.sfxGain.gain.value = Math.max(0, Math.min(1.5, this.mixer.sfx));
    this.ambientGain.gain.value = Math.max(0, Math.min(1.5, this.mixer.ambient));
  }

  updateListener(pos: Vec3, yaw: number) {
    if (!this.ctx) return;
    const L = this.ctx.listener;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if ('positionX' in L && L.positionX) {
      L.positionX.value = pos.x; L.positionY.value = pos.y; L.positionZ.value = pos.z;
      L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz;
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else if (typeof L.setPosition === 'function') {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  async playResource3D(nodeId: string, res: ResourceItem, pos: Vec3, opts: { volume: number; pitch: number; loop: boolean; maxDistance: number; bus?: 'sfx' | 'music' | 'ambient' }) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.musicGain || !this.ambientGain) return;
    try {
      let buf = this.bufferCache.get(res.id);
      if (!buf) {
        const copy = res.data.slice().buffer;
        buf = await ctx.decodeAudioData(copy);
        this.bufferCache.set(res.id, buf);
      }
      this.stopNode(nodeId);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = opts.loop;
      src.playbackRate.value = Math.max(0.25, Math.min(3, opts.pitch));

      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(2, opts.volume));

      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2;
      panner.maxDistance = Math.max(4, opts.maxDistance);
      panner.positionX.value = pos.x;
      panner.positionY.value = pos.y;
      panner.positionZ.value = pos.z;

      const bus = opts.bus === 'music' ? this.musicGain : opts.bus === 'ambient' ? this.ambientGain : this.sfxGain;
      src.connect(gain);
      gain.connect(panner);
      panner.connect(bus);
      src.onended = () => { if (this.activeNodes.get(nodeId)?.src === src) this.activeNodes.delete(nodeId); };
      src.start();
      this.activeNodes.set(nodeId, { src, panner, gain });
    } catch { /* audio corrupto o bloqueado */ }
  }

  startSceneAudio(nodes: SceneNode[], resources: ResourceItem[]) {
    for (const n of nodes) {
      if (!n.audioSource?.enabled || !n.audioSource.autoplay || !n.audioSource.resourceId) continue;
      const res = resources.find((r) => r.id === n.audioSource!.resourceId);
      if (!res) continue;
      const bus = n.tag === 'Música' ? 'music' : n.audioSource.loop ? 'ambient' : 'sfx';
      void this.playResource3D(n.id, res, n.position, {
        volume: n.audioSource.volume,
        pitch: n.audioSource.pitch,
        loop: n.audioSource.loop,
        maxDistance: n.audioSource.maxDistance,
        bus,
      });
    }
  }

  stopNode(nodeId: string) {
    const entry = this.activeNodes.get(nodeId);
    if (!entry) return;
    try { entry.src.stop(); } catch { /* already stopped */ }
    entry.src.disconnect();
    entry.gain.disconnect();
    entry.panner.disconnect();
    this.activeNodes.delete(nodeId);
  }

  stopAll() {
    for (const id of [...this.activeNodes.keys()]) this.stopNode(id);
  }

  /* Sonido de impacto realista según el tipo de material */
  playImpactSound(surface: SurfaceType, intensity = 1) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const gainScale = Math.max(0.25, Math.min(1.4, intensity));

    if (surface === 'metal') {
      // Timbre metálico agudo con dos armónicos inarmónicos
      const freqs = [1180, 1790, 2630];
      for (let i = 0; i < freqs.length; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freqs[i] * (0.94 + Math.random() * 0.12), now);
        osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.86, now + 0.28);
        g.gain.setValueAtTime((0.14 / (i + 1)) * gainScale, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.22 + i * 0.06);
        osc.connect(g); g.connect(this.sfxGain);
        osc.start(now); osc.stop(now + 0.36);
      }
      return;
    }

    if (surface === 'cardboard') {
      // Golpe hueco y sordo de cartón corrugado
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.11);
      g.gain.setValueAtTime(0.28 * gainScale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.13);
      return;
    }

    if (surface === 'rubber') {
      // Rebote elástico suave de goma
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.05);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.16);
      g.gain.setValueAtTime(0.26 * gainScale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.19);
      return;
    }

    if (surface === 'wood') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
      g.gain.setValueAtTime(0.24 * gainScale, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(g); g.connect(this.sfxGain);
      osc.start(now); osc.stop(now + 0.11);
      return;
    }

    // Piedra o cerámica
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = surface === 'ceramic' ? 'sine' : 'square';
    osc.frequency.setValueAtTime(surface === 'ceramic' ? 920 : 420, now);
    osc.frequency.exponentialRampToValueAtTime(surface === 'ceramic' ? 540 : 140, now + 0.07);
    g.gain.setValueAtTime((surface === 'ceramic' ? 0.16 : 0.14) * gainScale, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g); g.connect(this.sfxGain);
    osc.start(now); osc.stop(now + 0.09);
  }

  /* SFX procedurales instantáneos (no requieren archivos externos) */
  playSynthSfx(kind: 'attack' | 'touch' | 'pickup' | 'hurt' | 'step' | 'jump') {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.connect(g);
    g.connect(this.sfxGain);

    if (kind === 'attack') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now); osc.stop(now + 0.19);
    } else if (kind === 'touch') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now); osc.stop(now + 0.11);
    } else if (kind === 'pickup') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(660, now + 0.07);
      osc.frequency.setValueAtTime(880, now + 0.14);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now); osc.stop(now + 0.26);
    } else if (kind === 'hurt') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.18);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now); osc.stop(now + 0.21);
    } else if (kind === 'jump') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.12);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now); osc.stop(now + 0.15);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(95, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.06);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.start(now); osc.stop(now + 0.08);
    }
  }

  dispose() {
    this.stopAll();
    this.bufferCache.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
