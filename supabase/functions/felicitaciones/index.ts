/*
 * Función «felicitaciones» (Supabase Edge Functions) · Negocios con Claridad
 * ------------------------------------------------------------------------
 * Envía el correo de cumpleaños a los clientes que cumplen años hoy.
 *
 *  - modo "diario": la llama la propia base de datos cada mañana (db/fase4-programar-
 *    felicitaciones.sql) con una clave que solo ella conoce. No envía nada si la
 *    asesora no ha aprobado y activado la plantilla en el CRM.
 *  - modo "prueba": la asesora (con su sesión y doble factor) se envía a sí misma un
 *    ejemplo para ver cómo queda antes de aprobarlo.
 *
 * Secretos (Supabase → Edge Functions → Secrets): BREVO_API_KEY, REMITENTE_EMAIL y,
 * opcional, REMITENTE_NOMBRE. SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY
 * los pone Supabase automáticamente: nunca se copian a mano.
 * Al publicarla, desactiva «Verify JWT» (la protege la clave diaria o la sesión).
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (cuerpo, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

// ---------------------------------------------------------------------------
// Lógica pura (probada en tests/funciones.test.mjs)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Envío con Brevo (servicio europeo de correo transaccional)
// ---------------------------------------------------------------------------
async function enviarConBrevo({ para, nombre, asunto, texto, html, etiqueta }) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': Deno.env.get('BREVO_API_KEY'), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: Deno.env.get('REMITENTE_EMAIL'), name: Deno.env.get('REMITENTE_NOMBRE') || 'Negocios con Claridad' },
      to: [{ email: para, name: nombre || undefined }],
      subject: asunto, textContent: texto, htmlContent: html, tags: [etiqueta]
    })
  });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Brevo respondió ${r.status}: ${cuerpo.message || cuerpo.code || 'error'}`);
  return cuerpo.messageId || '';
}

// ---------------------------------------------------------------------------
// Petición
// ---------------------------------------------------------------------------
async function manejar(req) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const { createClient } = await import('npm:@supabase/supabase-js@2.45.4');
  const url = Deno.env.get('SUPABASE_URL');
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const body = await req.json().catch(() => ({}));
  const remitente = Deno.env.get('REMITENTE_NOMBRE') || 'Negocios con Claridad';
  const brevoListo = Boolean(Deno.env.get('BREVO_API_KEY') && Deno.env.get('REMITENTE_EMAIL'));

  const { data: plantilla, error: ep } = await admin.from('plantillas_correo').select('*').eq('tipo', 'cumpleanos').single();
  if (ep) return json({ error: 'No encuentro la plantilla de cumpleaños: ¿has ejecutado db/fase4.sql?' }, 500);

  // ---- Prueba: la asesora se lo envía a sí misma ----
  if (body.modo === 'prueba') {
    const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false } });
    const [{ data: esAsesora }, { data: yo }] = await Promise.all([comoUsuario.rpc('es_asesora'), comoUsuario.auth.getUser()]);
    if (esAsesora !== true || !yo || !yo.user) return json({ error: 'Solo la asesora, con su doble factor, puede enviar la prueba.' }, 403);
    if (!brevoListo) return json({ error: 'Falta configurar Brevo (BREVO_API_KEY y REMITENTE_EMAIL en los secretos de Supabase).' }, 503);
    const c = componerCorreo(plantilla, 'María José', remitente);
    try {
      await enviarConBrevo({ para: yo.user.email, nombre: 'Prueba', asunto: '[PRUEBA] ' + c.asunto, texto: c.texto, html: c.html, etiqueta: 'prueba' });
    } catch (e) { return json({ error: e.message }, 502); }
    return json({ ok: true, enviado_a: yo.user.email });
  }

  // ---- Diario: solo con la clave que guarda la base de datos ----
  const { data: claveOk } = await admin.rpc('clave_cron_valida', { p_clave: req.headers.get('x-clave-cron') || '' });
  if (claveOk !== true) return json({ error: 'No autorizado' }, 401);
  if (!plantilla.activa) return json({ ok: true, enviados: 0, motivo: 'La plantilla no está aprobada y activada en el CRM.' });
  if (!brevoListo) return json({ error: 'Falta configurar Brevo.' }, 503);

  const hoy = hoyEnEspana();
  const anio = Number(hoy.slice(0, 4));
  const { data: clientes, error: ec } = await admin.from('clientes')
    .select('id, razon_social, nombre_saludo, email, fecha_nacimiento')
    .eq('estado', 'activo').eq('recibe_felicitacion', true).not('email', 'is', null).not('fecha_nacimiento', 'is', null);
  if (ec) return json({ error: ec.message }, 500);
  const hoySi = (clientes || []).filter((c) => cumpleHoy(c.fecha_nacimiento, hoy));
  if (!hoySi.length) return json({ ok: true, enviados: 0, hoy });
  const { data: hechos } = await admin.from('correos_enviados').select('cliente_id')
    .eq('tipo', 'cumpleanos').eq('anio', anio).eq('estado', 'enviado').in('cliente_id', hoySi.map((c) => c.id));
  const ya = new Set((hechos || []).map((h) => h.cliente_id));
  const resultado = { ok: true, hoy, enviados: 0, errores: 0 };
  for (const c of hoySi.filter((x) => !ya.has(x.id))) {
    const nombre = nombreSaludo(c);
    const correo = componerCorreo(plantilla, nombre, remitente);
    try {
      const id = await enviarConBrevo({ para: c.email, nombre, asunto: correo.asunto, texto: correo.texto, html: correo.html, etiqueta: 'cumpleanos' });
      await admin.from('correos_enviados').insert({ cliente_id: c.id, tipo: 'cumpleanos', anio, estado: 'enviado', detalle: id });
      resultado.enviados++;
    } catch (e) {
      await admin.from('correos_enviados').insert({ cliente_id: c.id, tipo: 'cumpleanos', anio, estado: 'error', detalle: String(e.message).slice(0, 500) });
      resultado.errores++;
    }
  }
  return json(resultado);
}

if (typeof Deno !== 'undefined') Deno.serve(manejar);
