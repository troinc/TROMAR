import { deflateSync, inflateSync } from 'fflate';

/* ============================================================================
 * Empaquetado binario compacto (fflate deflate) + cifrado opcional AES-256-GCM
 * (Web Crypto API) para borradores rápidos y proyectos .tromar protegidos.
 * Formato TRMB v1:
 *   [0..3]  Magic: "TRMB" (0x54 0x52 0x4D 0x42)
 *   [4]     Versión: 1
 *   [5]     Flags: bit 0 = deflate, bit 1 = AES-256-GCM
 *   Si cifrado: [6..21] salt (16B), [22..33] iv (12B), [34..] ciphertext
 *   Si solo comprimido: [6..] payload
 * ========================================================================== */

const MAGIC = new Uint8Array([0x54, 0x52, 0x4d, 0x42]); // "TRMB"
const VERSION = 1;
const FLAG_DEFLATE = 1 << 0;
const FLAG_ENCRYPT = 1 << 1;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function hasTrmbHeader(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 6
    && bytes[0] === MAGIC[0]
    && bytes[1] === MAGIC[1]
    && bytes[2] === MAGIC[2]
    && bytes[3] === MAGIC[3];
}

export function isTrmbEncrypted(bytes: Uint8Array): boolean {
  return hasTrmbHeader(bytes) && (bytes[5] & FLAG_ENCRYPT) !== 0;
}

export function compressBytes(raw: Uint8Array, level: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 = 5): Uint8Array {
  return deflateSync(raw, { level });
}

export function decompressBytes(data: Uint8Array): Uint8Array {
  return inflateSync(data);
}

export function compressText(text: string): Uint8Array {
  return compressBytes(enc.encode(text), 5);
}

export function decompressText(data: Uint8Array): string {
  return dec.decode(decompressBytes(data));
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API no disponible en este contexto (requiere HTTPS o localhost).');
  }
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function packTrmb(raw: Uint8Array, password?: string): Promise<Uint8Array> {
  const deflated = compressBytes(raw, 6);
  let flags = FLAG_DEFLATE;
  if (!password || !password.trim()) {
    const out = new Uint8Array(6 + deflated.byteLength);
    out.set(MAGIC, 0);
    out[4] = VERSION;
    out[5] = flags;
    out.set(deflated, 6);
    return out;
  }
  flags |= FLAG_ENCRYPT;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, deflated as BufferSource);
  const cipher = new Uint8Array(cipherBuf);
  const out = new Uint8Array(6 + 16 + 12 + cipher.byteLength);
  out.set(MAGIC, 0);
  out[4] = VERSION;
  out[5] = flags;
  out.set(salt, 6);
  out.set(iv, 22);
  out.set(cipher, 34);
  return out;
}

export async function unpackTrmb(bytes: Uint8Array, password?: string): Promise<Uint8Array> {
  if (!hasTrmbHeader(bytes)) throw new Error('Cabecera TRMB inválida.');
  const version = bytes[4];
  if (version !== VERSION) throw new Error(`Versión TRMB no soportada: ${version}.`);
  const flags = bytes[5];
  let payload: Uint8Array;
  if ((flags & FLAG_ENCRYPT) !== 0) {
    if (bytes.byteLength < 34) throw new Error('Archivo cifrado truncado.');
    if (!password) throw new Error('PASSWORD_REQUIRED');
    const salt = bytes.subarray(6, 22);
    const iv = bytes.subarray(22, 34);
    const cipher = bytes.subarray(34);
    const key = await deriveKey(password, salt);
    try {
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, cipher as BufferSource);
      payload = new Uint8Array(plainBuf);
    } catch {
      throw new Error('Contraseña incorrecta o archivo dañado.');
    }
  } else {
    payload = bytes.subarray(6);
  }
  return (flags & FLAG_DEFLATE) !== 0 ? decompressBytes(payload) : payload;
}

/**
 * Empaqueta metadata JSON + recursos binarios crudos (SIN base64) en un solo buffer.
 * Layout: [4B metaLen LE][metaUtf8][4B resCount LE] × ( [4B hdrLen][hdrJson][4B dataLen][rawBytes] )
 */
export function encodeBinaryBundle(
  metaJson: string,
  resources: Array<{ meta: Record<string, unknown>; data: Uint8Array }>,
): Uint8Array {
  const metaBytes = enc.encode(metaJson);
  const resEntries = resources.map((r) => ({
    hdr: enc.encode(JSON.stringify(r.meta)),
    data: r.data,
  }));
  let total = 4 + metaBytes.byteLength + 4;
  for (const e of resEntries) total += 4 + e.hdr.byteLength + 4 + e.data.byteLength;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let off = 0;
  view.setUint32(off, metaBytes.byteLength, true); off += 4;
  out.set(metaBytes, off); off += metaBytes.byteLength;
  view.setUint32(off, resEntries.length, true); off += 4;
  for (const e of resEntries) {
    view.setUint32(off, e.hdr.byteLength, true); off += 4;
    out.set(e.hdr, off); off += e.hdr.byteLength;
    view.setUint32(off, e.data.byteLength, true); off += 4;
    out.set(e.data, off); off += e.data.byteLength;
  }
  return out;
}

export function decodeBinaryBundle(bytes: Uint8Array): {
  metaJson: string;
  resources: Array<{ meta: Record<string, unknown>; data: Uint8Array }>;
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 0;
  if (bytes.byteLength < 8) throw new Error('Paquete binario corrupto.');
  const metaLen = view.getUint32(off, true); off += 4;
  if (off + metaLen + 4 > bytes.byteLength) throw new Error('Paquete binario truncado (meta).');
  const metaJson = dec.decode(bytes.subarray(off, off + metaLen)); off += metaLen;
  const count = view.getUint32(off, true); off += 4;
  const resources: Array<{ meta: Record<string, unknown>; data: Uint8Array }> = [];
  for (let i = 0; i < count; i++) {
    if (off + 8 > bytes.byteLength) throw new Error('Paquete binario truncado (recurso).');
    const hdrLen = view.getUint32(off, true); off += 4;
    if (off + hdrLen + 4 > bytes.byteLength) throw new Error('Paquete binario truncado (cabecera recurso).');
    const hdr = JSON.parse(dec.decode(bytes.subarray(off, off + hdrLen))) as Record<string, unknown>;
    off += hdrLen;
    const dataLen = view.getUint32(off, true); off += 4;
    if (off + dataLen > bytes.byteLength) throw new Error('Paquete binario truncado (datos recurso).');
    const data = bytes.slice(off, off + dataLen);
    off += dataLen;
    resources.push({ meta: hdr, data });
  }
  return { metaJson, resources };
}
