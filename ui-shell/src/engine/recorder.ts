import { downloadBlob, sanitizeFileName } from './assets';

export interface RecordingResult {
  filename: string;
  bytes: number;
  durationSec: number;
  mime: string;
  whatsappCompatible: boolean;
}

/**
 * Prioriza MP4 (H.264 / avc1), que es el formato aceptado por WhatsApp, Telegram y móviles.
 * Solo recurre a WebM si el navegador no soporta grabación MP4 nativa.
 */
function pickMimeType(): { mime: string; ext: 'mp4' | 'webm'; whatsappCompatible: boolean } {
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1.42001F',
    'video/mp4;codecs=avc1.4D401E',
    'video/mp4;codecs=avc1',
    'video/mp4',
  ];
  const webmCandidates = [
    'video/webm;codecs=h264',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  if (typeof MediaRecorder !== 'undefined') {
    for (const m of mp4Candidates) {
      if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext: 'mp4', whatsappCompatible: true };
    }
    for (const m of webmCandidates) {
      if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext: 'webm', whatsappCompatible: false };
    }
  }
  return { mime: '', ext: 'webm', whatsappCompatible: false };
}

export function getPreferredRecordingFormat(): { ext: 'mp4' | 'webm'; whatsappCompatible: boolean; mime: string } {
  return pickMimeType();
}

export function supportsRecording(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

/**
 * Grabador real de video del viewport WebGL mediante `canvas.captureStream` + `MediaRecorder`.
 * Prioriza MP4 (H.264) compatible con WhatsApp; al detener se guarda en Descargas.
 */
export class ViewportRecorder {
  private recorder: MediaRecorder;
  private stream: MediaStream;
  private chunks: Blob[] = [];
  private startedAt: number;
  private format: { mime: string; ext: 'mp4' | 'webm'; whatsappCompatible: boolean };
  private baseName: string;

  constructor(canvas: HTMLCanvasElement, projectName: string, fps = 30) {
    if (!supportsRecording()) {
      throw new Error('Este navegador no admite grabación directa del canvas (MediaRecorder / captureStream).');
    }
    this.format = pickMimeType();
    this.baseName = sanitizeFileName(projectName, 'Tromar');
    this.stream = canvas.captureStream(fps);
    const opts: MediaRecorderOptions = this.format.mime
      ? { mimeType: this.format.mime, videoBitsPerSecond: 6_000_000 }
      : { videoBitsPerSecond: 6_000_000 };
    this.recorder = new MediaRecorder(this.stream, opts);
    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
    };
    this.startedAt = performance.now();
    this.recorder.start(250);
  }

  get elapsedSec(): number {
    return (performance.now() - this.startedAt) / 1000;
  }

  get whatsappCompatible(): boolean {
    return this.format.whatsappCompatible;
  }

  get ext(): 'mp4' | 'webm' {
    return this.format.ext;
  }

  stop(): Promise<RecordingResult> {
    return new Promise((resolve, reject) => {
      this.recorder.onerror = () => reject(new Error('Error durante la grabación de video.'));
      this.recorder.onstop = () => {
        const mime = this.format.mime || (this.format.ext === 'mp4' ? 'video/mp4' : 'video/webm');
        const blob = new Blob(this.chunks, { type: mime });
        const durationSec = Math.max(0.1, (performance.now() - this.startedAt) / 1000);
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const filename = `${this.baseName}_${stamp}.${this.format.ext}`;
        this.stream.getTracks().forEach((t) => t.stop());
        downloadBlob(filename, blob);
        resolve({
          filename,
          bytes: blob.size,
          durationSec,
          mime,
          whatsappCompatible: this.format.whatsappCompatible,
        });
      };
      try {
        if (this.recorder.state !== 'inactive') this.recorder.stop();
        else {
          resolve({
            filename: '',
            bytes: 0,
            durationSec: 0,
            mime: this.format.mime,
            whatsappCompatible: this.format.whatsappCompatible,
          });
        }
      } catch (err) {
        this.stream.getTracks().forEach((t) => t.stop());
        reject(err);
      }
    });
  }
}
