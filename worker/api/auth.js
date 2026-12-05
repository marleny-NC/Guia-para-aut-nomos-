/*
 * Acceso: usuario y contraseña, doble factor (TOTP), enlaces de invitación y de
 * contraseña olvidada, y sesiones (antes Supabase Auth).
 *
 * La sesión va en una cookie HttpOnly (el navegador no deja leerla a ningún script)
 * que se borra al cerrar el navegador. En la base de datos solo se guarda su huella.
 */
import {
  json, ahora, masSegundos, nuevoToken, sha256Hex, hashClave, comprobarClave, cifrar, descifrar,
  base32, aleatorio, verificarTotp, EMAIL
} from './util.js';
import { enviarCorreo, correoAcceso, brevoListo } from './correo.js';
import qrcode from '../vendor/qrcode.cjs';

export const COOKIE = '__Host-ncc_sesion';
const DURACION_MAX = 12 * 3600;      // una sesión dura como mucho 12 horas
const INACTIVIDAD = 60 * 60;         // y caduca tras 1 hora sin usarse
const ENLACE_VALIDEZ = 24 * 3600;    // los enlaces de acceso caducan en 24 horas
const FALLOS_MAX = 5, BLOQUEO = 15 * 60;

const leerCookie = (req) => {
  const c = req.headers.get('Cookie') || '';
  const m = c.match(new RegExp('(?:^|;\\s*)' + COOKIE.replace(/[-_]/g, '\\$&') + '=([^;]+)'));
  return m ? m[1] : null;
};
const cookieSesion = (token) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict`;
const cookieBorrar = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

/** Lee la sesión de la petición. Devuelve null o { token, usuarioId, email, aal, cuenta, usuario }. */
export async function leerSesion(req, env) {
  const token = leerCookie(req);
  if (!token) return null;
  const huella = await sha256Hex(token);
  const s = await env.DB.prepare(
    `SELECT s.token_hash, s.usuario_id, s.aal, s.origen, s.ultimo_uso, s.expira, c.email, c.bloqueada, c.totp_estado,
            u.rol, u.cliente_id, u.nombre
     FROM sesiones s JOIN cuentas c ON c.id = s.usuario_id LEFT JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash = ?`
  ).bind(huella).first();
  if (!s) return null;
  const t = Date.now();
  if (Date.parse(s.expira) < t || Date.parse(s.ultimo_uso) + INACTIVIDAD * 1000 < t || s.bloqueada) {
    await env.DB.prepare('DELETE FROM sesiones WHERE token_hash = ?').bind(huella).run();
    return null;
  }
  if (Date.parse(s.ultimo_uso) + 5 * 60 * 1000 < t) {
    await env.DB.prepare('UPDATE sesiones SET ultimo_uso = ? WHERE token_hash = ?').bind(ahora(), huella).run();
  }
  return { huella, usuarioId: s.usuario_id, email: s.email, aal: s.aal, origen: s.origen, totpEstado: s.totp_estado, rol: s.rol, clienteId: s.cliente_id, nombre: s.nombre };
}

/**
 * Contexto de permisos para las consultas. La asesora solo cuenta como asesora con
 * el doble factor hecho en esta sesión (igual que es_asesora() en Supabase).
 */
export function contexto(sesion, env, req) {
  if (!sesion) return null;
  let rol = sesion.rol || null;
  if (rol === 'asesora' && sesion.aal !== 'aal2') rol = null;
  if (rol === 'cliente' && !sesion.clienteId) rol = null;
  return { usuarioId: sesion.usuarioId, email: sesion.email, rol, clienteId: rol === 'cliente' ? sesion.clienteId : null, env,
    ip: req.headers.get('CF-Connecting-IP') || null };
}

async function crearSesion(env, usuarioId, origen = 'clave') {
  const token = nuevoToken();
  await env.DB.prepare('INSERT INTO sesiones (token_hash, usuario_id, origen, ultimo_uso, expira) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256Hex(token), usuarioId, origen, ahora(), masSegundos(DURACION_MAX)).run();
  return token;
}

const usuarioPublico = (s) => ({ id: s.usuarioId, email: s.email, aud: 'authenticated', role: 'authenticated' });
const errorAuth = (mensaje, estado = 400, extra = {}) => json({ error: mensaje }, estado, extra);

async function factores(env, usuarioId) {
  const c = await env.DB.prepare('SELECT totp_id, totp_estado FROM cuentas WHERE id = ?').bind(usuarioId).first();
  if (!c || !c.totp_id || c.totp_estado === 'sin') return [];
  return [{ id: c.totp_id, factor_type: 'totp', friendly_name: 'Doble factor', status: c.totp_estado === 'verificado' ? 'verified' : 'unverified' }];
}

/** Rutas /api/auth/... */
export async function rutasAuth(ruta, req, env, ctx) {
  const b = await req.json().catch(() => ({}));
  const sesion = ruta === 'entrar' || ruta === 'enlace' || ruta === 'olvido' ? null : await leerSesion(req, env);

  if (ruta === 'entrar') {
    const email = String(b.email || '').trim().toLowerCase();
    const clave = String(b.password || '');
    const c = await env.DB.prepare('SELECT id, clave_hash, fallos, bloqueo_hasta, bloqueada FROM cuentas WHERE email = ?').bind(email).first();
    if (!c || !c.clave_hash) return errorAuth('Invalid login credentials', 400);
    if (c.bloqueo_hasta && Date.parse(c.bloqueo_hasta) > Date.now())
      return errorAuth('Demasiados intentos fallidos. Espera 15 minutos y vuelve a probar.', 429);
    if (!(await comprobarClave(clave, c.clave_hash))) {
      const fallos = (c.fallos || 0) + 1;
      await env.DB.prepare('UPDATE cuentas SET fallos = ?, bloqueo_hasta = ? WHERE id = ?')
        .bind(fallos >= FALLOS_MAX ? 0 : fallos, fallos >= FALLOS_MAX ? masSegundos(BLOQUEO) : null, c.id).run();
      return errorAuth('Invalid login credentials', 400);
    }
    if (c.bloqueada) return errorAuth('Tu acceso está desactivado. Habla con tu asesora.', 403);
    const token = await crearSesion(env, c.id);
    await env.DB.batch([
      env.DB.prepare('UPDATE cuentas SET fallos = 0, bloqueo_hasta = NULL, ultimo_acceso = ? WHERE id = ?').bind(ahora(), c.id),
      env.DB.prepare("INSERT INTO registro_accesos (usuario_id, accion, tabla, ip) VALUES (?, 'login', 'cuentas', ?)")
        .bind(c.id, req.headers.get('CF-Connecting-IP') || null)
    ]);
    return json({ ok: true }, 200, { 'Set-Cookie': cookieSesion(token) });
  }

  if (ruta === 'enlace') {
    // Invitación o contraseña olvidada: el enlace abre una sesión para elegir contraseña.
    const huella = await sha256Hex(String(b.token || ''));
    const e = await env.DB.prepare('SELECT e.usuario_id, e.tipo, e.expira, e.usado_en, c.bloqueada FROM enlaces_acceso e JOIN cuentas c ON c.id = e.usuario_id WHERE e.token_hash = ?')
      .bind(huella).first();
    if (!e || e.usado_en || Date.parse(e.expira) < Date.now() || e.bloqueada)
      return errorAuth('Email link is invalid or has expired', 400);
    const token = await crearSesion(env, e.usuario_id, 'enlace');
    await env.DB.prepare('UPDATE enlaces_acceso SET usado_en = ? WHERE token_hash = ?').bind(ahora(), huella).run();
    return json({ ok: true, tipo: e.tipo }, 200, { 'Set-Cookie': cookieSesion(token) });
  }

  if (ruta === 'olvido') {
    // Mismo resultado exista o no el email, para no revelar quién es cliente.
    const email = String(b.email || '').trim().toLowerCase();
    if (EMAIL.test(email) && brevoListo(env)) {
      const c = await env.DB.prepare(
        "SELECT c.id, u.nombre FROM cuentas c JOIN usuarios u ON u.id = c.id WHERE c.email = ? AND c.bloqueada = 0 AND u.rol = 'cliente'"
      ).bind(email).first();
      if (c) {
        const enlace = await crearEnlace(env, c.id, 'recovery', portalUrl(env, req));
        ctx.waitUntil(enviarCorreo(env, { para: email, nombre: c.nombre, ...correoAcceso(enlace, c.nombre, false, env.REMITENTE_NOMBRE) }).catch((x) => console.error('olvido', x.message)));
      }
    }
    return json({ ok: true });
  }

  if (!sesion) return errorAuth('Auth session missing!', 401);

  if (ruta === 'sesion') {
    const f = await factores(env, sesion.usuarioId);
    const verificado = f.some((x) => x.status === 'verified');
    return json({
      session: { user: usuarioPublico(sesion), access_token: 'cookie', token_type: 'cookie' },
      aal: { currentLevel: sesion.aal, nextLevel: verificado ? 'aal2' : 'aal1' },
      factores: f
    });
  }
  if (ruta === 'salir') {
    await env.DB.prepare('DELETE FROM sesiones WHERE token_hash = ?').bind(sesion.huella).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookieBorrar() });
  }
  if (ruta === 'clave') {
    const clave = String(b.password || '');
    if (clave.length < 10) return errorAuth('Password should be at least 10 characters.', 422);
    if (sesion.totpEstado === 'verificado' && sesion.aal !== 'aal2' && sesion.origen !== 'enlace')
      return errorAuth('Para cambiar la contraseña, entra primero con tu código de doble factor.', 403);
    await env.DB.batch([
      env.DB.prepare('UPDATE cuentas SET clave_hash = ?, fallos = 0, bloqueo_hasta = NULL WHERE id = ?').bind(await hashClave(clave), sesion.usuarioId),
      // Cierra el resto de sesiones abiertas de esa persona
      env.DB.prepare('DELETE FROM sesiones WHERE usuario_id = ? AND token_hash <> ?').bind(sesion.usuarioId, sesion.huella),
      env.DB.prepare("INSERT INTO registro_accesos (usuario_id, accion, tabla) VALUES (?, 'cambio_clave', 'cuentas')").bind(sesion.usuarioId)
    ]);
    return json({ user: usuarioPublico(sesion) });
  }
  if (ruta === 'mfa/alta') {
    const c = await env.DB.prepare('SELECT totp_estado FROM cuentas WHERE id = ?').bind(sesion.usuarioId).first();
    if (c && c.totp_estado === 'verificado' && sesion.aal !== 'aal2') return errorAuth('Ya tienes el doble factor activado.', 400);
    const secreto = base32(aleatorio(20));
    const id = crypto.randomUUID();
    await env.DB.prepare("UPDATE cuentas SET totp_id = ?, totp_secreto = ?, totp_estado = 'pendiente', totp_ultimo_paso = NULL WHERE id = ? AND totp_estado <> 'verificado'")
      .bind(id, await cifrar(env, secreto), sesion.usuarioId).run();
    const emisor = 'Negocios con Claridad (nueva)';
    const uri = `otpauth://totp/${encodeURIComponent(emisor)}:${encodeURIComponent(sesion.email)}?secret=${secreto}&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=6&period=30`;
    const qr = qrcode(0, 'M');
    qr.addData(uri);
    qr.make();
    const svg = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
    return json({ id, type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf-8,' + encodeURIComponent(svg), secret: secreto, uri } });
  }
  if (ruta === 'mfa/verificar') {
    const c = await env.DB.prepare('SELECT totp_id, totp_secreto, totp_estado, totp_ultimo_paso FROM cuentas WHERE id = ?').bind(sesion.usuarioId).first();
    if (!c || !c.totp_secreto || c.totp_id !== b.factorId) return errorAuth('Factor no encontrado.', 404);
    const paso = await verificarTotp(await descifrar(env, c.totp_secreto), b.code, c.totp_ultimo_paso);
    if (paso == null) return errorAuth('Invalid TOTP code entered', 422);
    await env.DB.batch([
      env.DB.prepare("UPDATE cuentas SET totp_estado = 'verificado', totp_ultimo_paso = ? WHERE id = ?").bind(paso, sesion.usuarioId),
      env.DB.prepare("UPDATE sesiones SET aal = 'aal2' WHERE token_hash = ?").bind(sesion.huella)
    ]);
    return json({ ok: true });
  }
  if (ruta === 'mfa/quitar') {
    // Solo se quitan factores sin terminar de activar (como hace el portal).
    await env.DB.prepare("UPDATE cuentas SET totp_id = NULL, totp_secreto = NULL, totp_estado = 'sin' WHERE id = ? AND totp_id = ? AND totp_estado = 'pendiente'")
      .bind(sesion.usuarioId, String(b.factorId || '')).run();
    return json({ ok: true });
  }
  return errorAuth('No existe', 404);
}

export function portalUrl(env, req) {
  if (env.PORTAL_URL) return env.PORTAL_URL;
  const u = new URL(req.url);
  return `${u.origin}/portal/`;
}

/** Enlace de un solo uso: <portal>#type=invite|recovery&token=... */
export async function crearEnlace(env, usuarioId, tipo, portal) {
  const token = nuevoToken();
  await env.DB.prepare('INSERT INTO enlaces_acceso (token_hash, usuario_id, tipo, expira) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), usuarioId, tipo, masSegundos(ENLACE_VALIDEZ)).run();
  return `${portal}#type=${tipo}&token=${token}`;
}
