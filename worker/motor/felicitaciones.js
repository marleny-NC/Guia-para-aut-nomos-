/*
 * Felicitaciones de cumpleaños (antes función de Supabase «felicitaciones»).
 *  - Cada día, en la vuelta de las 9:00 (hora de Valencia), se envía con Brevo la plantilla
 *    aprobada en el CRM a los clientes activos que cumplen años y la aceptan.
 *  - «Enviarme una prueba» (CRM): la asesora se la manda a su propio correo.
 * Nunca se envía dos veces el mismo año al mismo cliente (índice único en correos_enviados).
 */
import { brevoListo, enviarCorreo } from '../api/correo.js';

/** Fecha de hoy en Valencia (Europe/Madrid) como 'AAAA-MM-DD'. */
export function hoyEnEspana(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
}

const esBisiesto = (a) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;

/** ¿Cumple años hoy? Quien nació un 29 de febrero lo celebra el 28 en años no bisiestos. */
export function cumpleHoy(fechaNacimiento, hoy) {
  if (!fechaNacimiento || !hoy) return false;
  const [, m, d] = String(fechaNacimiento).slice(0, 10).split('-').map(Number);
  const [a, hm, hd] = hoy.split('-').map(Number);
  if (m === 2 && d === 29 && !esBisiesto(a)) return hm === 2 && hd === 28;
  return m === hm && d === hd;
}

const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'i', 'da', 'di']);
const capitalizar = (t) => t.toLowerCase().split(/(\s+|-)/).map((p, i) =>
  (i > 0 && MINUSCULAS.has(p)) || !p.trim() || p === '-' ? p : p.charAt(0).toUpperCase() + p.slice(1)).join('');

/**
 * Nombre con el que se saluda. Usa nombre_saludo si la asesora lo ha escrito; si no,
 * lo deduce de la razón social («GARCÍA LÓPEZ, MARÍA JOSÉ» → «María José»;
 * «Laura Pérez Gil» → «Laura»).
 */
export function nombreSaludo(cliente) {
  const propio = (cliente.nombre_saludo || '').trim();
  if (propio) return propio;
  const rs = (cliente.razon_social || '').trim();
  if (!rs) return '';
  if (rs.includes(',')) return capitalizar(rs.split(',').slice(1).join(',').trim());
  return capitalizar(rs.split(/\s+/)[0]);
}

const escHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Sustituye {{nombre}} y prepara las versiones de texto y HTML con la marca del despacho. */
export function componerCorreo(plantilla, nombre, remitente = 'Negocios con Claridad') {
  const poner = (t) => String(t || '').replace(/\{\{\s*nombre\s*\}\}/gi, nombre || '');
  const asunto = poner(plantilla.asunto).replace(/,\s*!/, '!').trim();
  const texto = poner(plantilla.cuerpo).replace(/Hola,\s*:/, 'Hola:');
  const pie = `Recibes este correo porque eres cliente de ${remitente}. Si prefieres no recibir felicitaciones, responde a este correo y lo anotamos.`;
  const parrafos = texto.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${escHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f4f6f9;font-family:Helvetica,Arial,sans-serif;color:#1e293b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#0b1a30;border-bottom:3px solid #d4af37;padding:20px 24px;color:#d4af37;font-family:Georgia,serif;font-size:20px;letter-spacing:.06em;text-transform:uppercase">${escHtml(remitente)}</td></tr>
<tr><td style="padding:28px 24px 8px;font-size:15px;line-height:1.6">${parrafos}</td></tr>
<tr><td style="padding:12px 24px 22px;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0">${escHtml(pie)}</td></tr>
</table></td></tr></table></body></html>`;
  return { asunto, texto: texto + '\n\n--\n' + pie, html };
}


/** Envía las felicitaciones de hoy. Devuelve un resumen; nunca lanza por un correo fallido. */
export async function enviarFelicitaciones(env, ahora = new Date()) {
  const db = env.DB;
  const plantilla = await db.prepare("SELECT * FROM plantillas_correo WHERE tipo = 'cumpleanos'").first();
  if (!plantilla || !plantilla.activa) return { enviados: 0, motivo: 'La plantilla no está aprobada y activada en el CRM.' };
  if (!brevoListo(env)) return { enviados: 0, motivo: 'Falta configurar el correo (Brevo) en Cloudflare.' };
  const remitente = env.REMITENTE_NOMBRE || 'Negocios con Claridad';
  const hoy = hoyEnEspana(ahora);
  const anio = Number(hoy.slice(0, 4));
  const { results: clientes } = await db.prepare(
    `SELECT c.id, c.razon_social, c.nombre_saludo, c.email, c.fecha_nacimiento FROM clientes c
     WHERE c.estado = 'activo' AND c.recibe_felicitacion = 1 AND c.email IS NOT NULL AND c.fecha_nacimiento IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM correos_enviados e WHERE e.cliente_id = c.id AND e.tipo = 'cumpleanos' AND e.anio = ? AND e.estado = 'enviado')`
  ).bind(anio).all();
  const resultado = { hoy, enviados: 0, errores: 0 };
  for (const c of (clientes || []).filter((x) => cumpleHoy(x.fecha_nacimiento, hoy))) {
    const nombre = nombreSaludo(c);
    const correo = componerCorreo(plantilla, nombre, remitente);
    try {
      await enviarCorreo(env, { para: c.email, nombre, asunto: correo.asunto, texto: correo.texto, html: correo.html, etiqueta: 'cumpleanos' });
      await db.prepare("INSERT INTO correos_enviados (cliente_id, tipo, anio, estado) VALUES (?, 'cumpleanos', ?, 'enviado')").bind(c.id, anio).run();
      resultado.enviados++;
    } catch (e) {
      await db.prepare("INSERT INTO correos_enviados (cliente_id, tipo, anio, estado, detalle) VALUES (?, 'cumpleanos', ?, 'error', ?)")
        .bind(c.id, anio, String(e.message || e).slice(0, 500)).run();
      resultado.errores++;
    }
  }
  return resultado;
}

/** «Enviarme una prueba» desde el CRM: solo la asesora, a su propio correo. */
export async function pruebaFelicitacion(env, emailAsesora) {
  const plantilla = await env.DB.prepare("SELECT * FROM plantillas_correo WHERE tipo = 'cumpleanos'").first();
  if (!plantilla) return { error: 'No encuentro la plantilla de cumpleaños.', estado: 500 };
  if (!brevoListo(env)) return { error: 'Falta configurar el correo (Brevo) en Cloudflare: BREVO_API_KEY y REMITENTE_EMAIL.', estado: 503 };
  const c = componerCorreo(plantilla, 'María José', env.REMITENTE_NOMBRE || 'Negocios con Claridad');
  try { await enviarCorreo(env, { para: emailAsesora, nombre: 'Prueba', asunto: '[PRUEBA] ' + c.asunto, texto: c.texto, html: c.html, etiqueta: 'prueba' }); }
  catch (e) { return { error: e.message, estado: 502 }; }
  return { ok: true, enviado_a: emailAsesora };
}
