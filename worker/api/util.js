/*
 * Utilidades del servidor: respuestas, cifrado, contraseñas y códigos de doble factor.
 * Todo usa WebCrypto (incluido en Cloudflare Workers): sin librerías externas.
 */

export const json = (cuerpo, estado = 200, extra = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }
  });

export const ahora = () => new Date().toISOString();
export const masSegundos = (s) => new Date(Date.now() + s * 1000).toISOString();

const enc = new TextEncoder();
const dec = new TextDecoder();

export function aBase64(bytes) {
  let s = '';
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function deBase64(texto) {
  const s = atob(texto);
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
const aBase64Url = (bytes) => aBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function aleatorio(n = 32) {
  return crypto.getRandomValues(new Uint8Array(n));
}
/** Token largo para cookies y enlaces (se guarda solo su huella SHA-256). */
export const nuevoToken = () => aBase64Url(aleatorio(32));

export async function sha256Hex(texto) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(texto));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Huella del NIF para buscar sin descifrar (igual que huella_nif() de Supabase). */
export async function huellaNif(nif) {
  const limpio = String(nif || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  return limpio ? sha256Hex(limpio) : null;
}

// ---------------------------------------------------------------------------
// Cifrado de campos sensibles (NIF, dirección, teléfono, notas, secreto TOTP)
// AES-GCM 256 con la clave DATA_KEY (secreto del Worker, 32 bytes en base64).
// ---------------------------------------------------------------------------
const claves = new Map();
async function claveDatos(env) {
  const k = env.DATA_KEY;
  if (!k) throw new Error('Falta el secreto DATA_KEY en el Worker.');
  if (!claves.has(k)) claves.set(k, await crypto.subtle.importKey('raw', deBase64(k), 'AES-GCM', false, ['encrypt', 'decrypt']));
  return claves.get(k);
}
export async function cifrar(env, texto) {
  if (texto == null || String(texto).trim() === '') return null;
  const iv = aleatorio(12);
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await claveDatos(env), enc.encode(String(texto).trim()));
  return 'v1:' + aBase64(iv) + ':' + aBase64(c);
}
export async function descifrar(env, dato) {
  if (dato == null || dato === '') return null;
  const [v, iv, c] = String(dato).split(':');
  if (v !== 'v1' || !iv || !c) return null;
  const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deBase64(iv) }, await claveDatos(env), deBase64(c));
  return dec.decode(p);
}

// ---------------------------------------------------------------------------
// Contraseñas: PBKDF2-SHA256, 100.000 vueltas (el máximo que admite Workers)
// ---------------------------------------------------------------------------
const VUELTAS = 100000;
async function derivar(clave, sal, vueltas) {
  const k = await crypto.subtle.importKey('raw', enc.encode(clave), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas }, k, 256));
}
export async function hashClave(clave) {
  const sal = aleatorio(16);
  return `pbkdf2$${VUELTAS}$${aBase64(sal)}$${aBase64(await derivar(clave, sal, VUELTAS))}`;
}
export async function comprobarClave(clave, guardado) {
  const [tipo, vueltas, sal, hash] = String(guardado || '').split('$');
  if (tipo !== 'pbkdf2' || !sal || !hash) return false;
  const calc = await derivar(clave, deBase64(sal), Number(vueltas));
  const esperado = deBase64(hash);
  if (calc.length !== esperado.length) return false;
  let d = 0;
  for (let i = 0; i < calc.length; i++) d |= calc[i] ^ esperado[i];
  return d === 0;
}

// ---------------------------------------------------------------------------
// Doble factor (TOTP, RFC 6238): códigos de 6 cifras cada 30 segundos
// ---------------------------------------------------------------------------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes) {
  let bits = 0, valor = 0, s = '';
  for (const b of bytes) {
    valor = (valor << 8) | b; bits += 8;
    while (bits >= 5) { s += B32[(valor >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) s += B32[(valor << (5 - bits)) & 31];
  return s;
}
export function deBase32(s) {
  const limpio = String(s).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, valor = 0;
  const out = [];
  for (const ch of limpio) {
    valor = (valor << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((valor >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}
export async function codigoTotp(secretoB32, paso) {
  const k = await crypto.subtle.importKey('raw', deBase32(secretoB32), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new Uint8Array(8);
  let p = paso;
  for (let i = 7; i >= 0; i--) { msg[i] = p & 255; p = Math.floor(p / 256); }
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg));
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, '0');
}
/** Devuelve el paso de tiempo válido (para no aceptar dos veces el mismo código) o null. */
export async function verificarTotp(secretoB32, codigo, ultimoPaso, cuando = Date.now()) {
  const c = String(codigo || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const actual = Math.floor(cuando / 30000);
  for (const d of [0, -1, 1]) {
    const paso = actual + d;
    if (ultimoPaso != null && paso <= ultimoPaso) continue;
    if ((await codigoTotp(secretoB32, paso)) === c) return paso;
  }
  return null;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
