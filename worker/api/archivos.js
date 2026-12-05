/*
 * Archivos (PDF, justificantes, documentos de empresa) guardados en D1 en trozos de 1 MB.
 * Equivale al almacenamiento «documentos» de Supabase:
 *   · la asesora sube, descarga y borra cualquier archivo;
 *   · el cliente solo sube y descarga dentro de su carpeta (<cliente_id>/...).
 * Las descargas usan un enlace firmado de un minuto, como antes.
 */
import { json, ahora, masSegundos, nuevoToken, sha256Hex } from './util.js';

const TROZO = 1000000;                 // 1 MB por fila (D1 admite hasta 2 MB)
const MAX_ARCHIVO = 20 * 1024 * 1024;  // 20 MB por archivo, como el bucket de Supabase
const AVISO_TOTAL = 400 * 1024 * 1024; // a partir de aquí conviene pasar a R2
const MAX_TOTAL = 460 * 1024 * 1024;   // margen antes del límite de 500 MB de D1 gratis

const rutaValida = (r) => typeof r === 'string' && r.length > 3 && r.length < 400 && !r.includes('..') && !r.startsWith('/') && !/[\u0000-\u001f]/.test(r);
const esDeCliente = (ruta, c) => c.rol === 'cliente' && ruta.startsWith(c.clienteId + '/');
const puedeLeer = (ruta, c) => c && (c.rol === 'asesora' || esDeCliente(ruta, c));

export async function rutasArchivos(sub, req, env, c, url) {
  if (sub === 'descargar' && req.method === 'GET') return descargar(url, env);
  if (!c || !c.rol) return json({ error: 'No tienes permiso para esta acción (permission denied).' }, 403);
  const db = env.DB;

  if (sub === 'subir' && req.method === 'PUT') {
    const ruta = url.searchParams.get('ruta');
    const reemplazar = url.searchParams.get('upsert') === '1';
    if (!rutaValida(ruta)) return json({ error: 'Nombre de archivo no válido.' }, 400);
    if (!(c.rol === 'asesora' || esDeCliente(ruta, c))) return json({ error: 'new row violates row-level security policy (permission denied)' }, 403);
    if (c.rol !== 'asesora' && reemplazar) return json({ error: 'permission denied' }, 403);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (!bytes.length) return json({ error: 'El archivo está vacío.' }, 400);
    if (bytes.length > MAX_ARCHIVO) return json({ error: 'The object exceeded the maximum allowed size (20 MB).' }, 413);
    const total = await db.prepare('SELECT COALESCE(SUM(tamano), 0) AS t FROM archivos').first();
    if (total.t + bytes.length > MAX_TOTAL) return json({ error: 'El espacio gratuito de documentos está casi lleno. Avisa a tu asesora.' }, 507);
    const existe = await db.prepare('SELECT 1 FROM archivos WHERE ruta = ?').bind(ruta).first();
    if (existe && !reemplazar) return json({ error: 'The resource already exists', statusCode: '409' }, 409);
    const n = Math.ceil(bytes.length / TROZO);
    const tipo = (req.headers.get('Content-Type') || 'application/octet-stream').slice(0, 120);
    const cliente = ruta.split('/')[0];
    const s = [
      db.prepare('DELETE FROM archivos WHERE ruta = ?').bind(ruta),
      db.prepare('INSERT INTO archivos (ruta, cliente_id, tipo_mime, tamano, trozos, subido_por) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(ruta, cliente, tipo, bytes.length, n, c.usuarioId)
    ];
    const ins = db.prepare('INSERT INTO archivos_trozos (ruta, n, datos) VALUES (?, ?, ?)');
    for (let i = 0; i < n; i++) s.push(ins.bind(ruta, i, bytes.subarray(i * TROZO, (i + 1) * TROZO)));
    await db.batch(s);
    const aviso = total.t + bytes.length > AVISO_TOTAL ? 'Los documentos ocupan más de 400 MB: conviene pasar a R2.' : undefined;
    return json({ path: ruta, fullPath: 'documentos/' + ruta, aviso });
  }

  if (sub === 'borrar' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const rutas = (Array.isArray(b.rutas) ? b.rutas : []).filter(rutaValida).slice(0, 100);
    const borradas = [];
    for (const ruta of rutas) {
      let ok = c.rol === 'asesora';
      if (!ok && esDeCliente(ruta, c)) {
        // El cliente solo puede retirar lo que acaba de subir él mismo (p. ej. si falló el registro)
        const a = await db.prepare('SELECT subido_por, subido_en FROM archivos WHERE ruta = ?').bind(ruta).first();
        ok = a && a.subido_por === c.usuarioId && Date.parse(a.subido_en) > Date.now() - 3600 * 1000;
      }
      if (ok) borradas.push(ruta);
    }
    if (borradas.length) await db.batch(borradas.map((r) => db.prepare('DELETE FROM archivos WHERE ruta = ?').bind(r)));
    return json({ data: borradas.map((name) => ({ name })) });
  }

  if (sub === 'firmar' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    if (!rutaValida(b.ruta) || !puedeLeer(b.ruta, c)) return json({ error: 'Object not found' }, 404);
    const a = await db.prepare('SELECT 1 FROM archivos WHERE ruta = ?').bind(b.ruta).first();
    if (!a) return json({ error: 'Object not found' }, 404);
    const token = nuevoToken();
    const segundos = Math.min(Math.max(Number(b.segundos) || 60, 10), 600);
    await db.batch([
      db.prepare('DELETE FROM descargas WHERE expira < ?').bind(ahora()),
      db.prepare('INSERT INTO descargas (token_hash, ruta, nombre, expira) VALUES (?, ?, ?, ?)')
        .bind(await sha256Hex(token), b.ruta, typeof b.descarga === 'string' ? b.descarga.slice(0, 150) : (b.descarga ? '' : null), masSegundos(segundos)),
      db.prepare("INSERT INTO registro_accesos (usuario_id, accion, tabla, registro_id, cliente_id) VALUES (?, 'descarga', 'archivos', ?, ?)")
        .bind(c.usuarioId, b.ruta, b.ruta.split('/')[0])
    ]);
    return json({ signedUrl: `${url.origin}/api/archivos/descargar?t=${token}` });
  }
  return json({ error: 'No existe' }, 404);
}

async function descargar(url, env) {
  const db = env.DB;
  const d = await db.prepare('SELECT ruta, nombre, expira FROM descargas WHERE token_hash = ?').bind(await sha256Hex(url.searchParams.get('t') || '')).first();
  if (!d || Date.parse(d.expira) < Date.now()) return new Response('El enlace ha caducado. Vuelve a pulsar el botón de descarga.', { status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const a = await db.prepare('SELECT tipo_mime, tamano, trozos FROM archivos WHERE ruta = ?').bind(d.ruta).first();
  if (!a) return new Response('Archivo no encontrado.', { status: 404 });
  const r = await db.prepare('SELECT datos FROM archivos_trozos WHERE ruta = ? ORDER BY n').bind(d.ruta).all();
  const partes = r.results.map((x) => new Uint8Array(x.datos));
  const cuerpo = new Uint8Array(a.tamano);
  let o = 0;
  for (const p of partes) { cuerpo.set(p, o); o += p.length; }
  const nombre = d.nombre === null ? null : (d.nombre || d.ruta.split('/').pop().replace(/^\d{13}-/, ''));
  const h = { 'Content-Type': a.tipo_mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" };
  h['Content-Disposition'] = nombre != null
    ? `attachment; filename*=UTF-8''${encodeURIComponent(nombre)}`
    : `inline; filename*=UTF-8''${encodeURIComponent(d.ruta.split('/').pop())}`;
  return new Response(cuerpo, { headers: h });
}
