/*
 * API de la plataforma en Cloudflare (sustituye a Supabase):
 *
 *   /api/auth/...      acceso, doble factor, enlaces y sesión
 *   /api/db            consultas a la base de datos D1 (con las reglas de reglas.js)
 *   /api/rpc/<nombre>  funciones de la base de datos (guardar_cliente, ...)
 *   /api/archivos/...  subir, firmar descarga, descargar y borrar documentos
 *   /api/fn/<nombre>   funciones del servidor (alta-cliente, ...)
 *   /api/importar/...  copia única de los datos de Supabase (M4, solo asesora)
 *
 * Protección CSRF: toda petición que cambia algo debe llevar la cabecera X-NCC: 1 (un
 * formulario de otra web no puede ponerla) y la cookie es SameSite=Strict.
 */
import { json } from './util.js';
import { rutasAuth, leerSesion, contexto } from './auth.js';
import { ejecutar, ErrorDatos } from './datos.js';
import { llamarRpc } from './rpc.js';
import { rutasArchivos } from './archivos.js';
import { llamarFuncion } from './funciones.js';
import { rutasImportar } from './importar.js';
import { sha256Hex } from './util.js';

export const RUTAS_PROPIAS = /^\/api\/(auth|db|rpc|archivos|fn|importar|importar-directo)(\/|$)/;

export async function manejarApi(req, env, ctx) {
  const url = new URL(req.url);
  const partes = url.pathname.replace(/^\/api\//, '').split('/');
  const zona = partes[0];
  if (!env.DB) return json({ error: 'La base de datos de Cloudflare no está conectada.' }, 503);
  if (zona === 'importar-directo') return await importarDirecto(req, env, partes[1]);
  const esDescarga = zona === 'archivos' && partes[1] === 'descargar' && req.method === 'GET';
  if (!esDescarga && req.headers.get('X-NCC') !== '1') return json({ error: 'Petición no permitida.' }, 403);

  try {
    if (zona === 'auth') return await rutasAuth(partes.slice(1).join('/'), req, env, ctx);
    const sesion = esDescarga ? null : await leerSesion(req, env);
    const c = contexto(sesion, env, req);
    if (zona === 'archivos') return await rutasArchivos(partes[1], req, env, c, url);
    if (!c) return json({ error: { message: 'Auth session missing! Vuelve a entrar.', code: 'PGRST301' } }, 401);
    if (zona === 'db' && req.method === 'POST') {
      const p = await req.json();
      const r = await ejecutar(env.DB, c, p);
      return json({ data: r.data, count: r.count });
    }
    if (zona === 'rpc' && req.method === 'POST') {
      const a = await req.json().catch(() => ({}));
      return json({ data: await llamarRpc(partes[1], a || {}, c) });
    }
    if (zona === 'fn' && req.method === 'POST') return await llamarFuncion(partes[1], req, env, c);
    if (zona === 'importar') return await rutasImportar(partes[1], req, env, c);
    return json({ error: 'No existe' }, 404);
  } catch (e) {
    if (e instanceof ErrorDatos) return json({ error: { message: e.message, code: e.codigo || null } }, e.estado);
    const m = String(e && e.message || e);
    // Errores de la base de datos con mensaje comprensible
    if (/UNIQUE constraint failed/i.test(m)) return json({ error: { message: 'duplicate key value violates unique constraint (' + m.replace(/^.*UNIQUE constraint failed: /i, '') + ')', code: '23505' } }, 409);
    if (/CHECK constraint failed|NOT NULL constraint failed|FOREIGN KEY constraint failed/i.test(m)) return json({ error: { message: 'Dato no válido: ' + m.replace(/^.*?: /, ''), code: '23514' } }, 400);
    if (/permission denied/i.test(m)) return json({ error: { message: m, code: '42501' } }, 403);
    console.error('api', url.pathname, e && (e.stack || m));
    return json({ error: { message: 'Algo ha fallado en el servidor. Inténtalo de nuevo en un momento.' } }, 500);
  }
}

/*
 * Copia directa desde el panel de Supabase (M4), solo mientras exista el secreto IMPORT_TOKEN.
 * La llama el propio panel de Supabase (otro origen), por eso lleva CORS solo para supabase.com.
 * Se desactiva borrando el secreto IMPORT_TOKEN.
 */
const ORIGEN_SUPABASE = 'https://supabase.com';
async function importarDirecto(req, env, sub) {
  const cors = { 'Access-Control-Allow-Origin': ORIGEN_SUPABASE, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' };
  // El token vale si coincide con IMPORT_TOKEN o con una huella vigente de la tabla interna token_importacion.
  const vigente = await env.DB.prepare("SELECT hash FROM token_importacion WHERE expira > strftime('%Y-%m-%dT%H:%M:%fZ','now')").all()
    .then((r) => r.results.map((x) => x.hash)).catch(() => []);
  if (!env.IMPORT_TOKEN && !vigente.length) return json({ error: 'No existe' }, 404);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const dado = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const huella = dado ? await sha256Hex(dado) : '';
  const valido = dado && (vigente.includes(huella) || (env.IMPORT_TOKEN && huella === (await sha256Hex(env.IMPORT_TOKEN))));
  if (!valido) return json({ error: 'No autorizado' }, 401, cors);
  try {
    const a = await env.DB.prepare("SELECT id FROM usuarios WHERE rol = 'asesora' ORDER BY id LIMIT 1").first();
    if (!a) return json({ error: 'Falta la cuenta de la asesora' }, 409, cors);
    const c = { usuarioId: a.id, rol: 'asesora', env, ip: req.headers.get('CF-Connecting-IP') || null };
    const r = await rutasImportar(sub, req, env, c);
    const h = new Headers(r.headers); for (const [k, v] of Object.entries(cors)) h.set(k, v);
    return new Response(r.body, { status: r.status, headers: h });
  } catch (e) {
    return json({ error: String(e && e.message || e) }, e instanceof ErrorDatos ? e.estado : 500, cors);
  }
}
