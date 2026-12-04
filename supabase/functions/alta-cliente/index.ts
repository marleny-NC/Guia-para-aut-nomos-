/*
 * Función «alta-cliente» (Supabase Edge Functions) · Negocios con Claridad
 * -----------------------------------------------------------------------
 * Solo la asesora (con sesión y doble factor) puede usarla, desde el CRM:
 *   - invitar:     crea el usuario del cliente y devuelve el enlace para que elija
 *                  su contraseña (y, si Brevo está configurado y se pide, se lo envía).
 *   - enlace:      enlace nuevo para un usuario que ya existe (contraseña olvidada
 *                  o invitación caducada).
 *   - bloquear / desbloquear: corta o devuelve el acceso sin borrar nada.
 *   - avisar:      correo al cliente «tienes documentación nueva en tu portal» con la
 *                  lista de lo subido (si Brevo no está configurado, lo dice y no falla).
 *
 * Crear usuarios exige la clave de servicio, que Supabase pone sola en esta función
 * (SUPABASE_SERVICE_ROLE_KEY): nunca sale del servidor ni se copia a mano.
 * Secreto opcional: PORTAL_URL (por defecto, la web de Netlify + /portal/).
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (cuerpo, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Comprueba la petición del CRM. Devuelve { error } o los datos limpios. */
export function validarPeticion(b) {
  const accion = b && b.accion;
  if (accion === 'invitar') {
    const email = String(b.email || '').trim().toLowerCase();
    if (!UUID.test(String(b.cliente_id || ''))) return { error: 'Falta el cliente.' };
    if (!EMAIL.test(email)) return { error: 'El email no parece válido.' };
    return { accion, cliente_id: b.cliente_id, email, nombre: String(b.nombre || '').trim().slice(0, 120) || null, enviar: b.enviar === true };
  }
  if (accion === 'avisar') {
    if (!UUID.test(String(b.cliente_id || ''))) return { error: 'Falta el cliente.' };
    const novedades = (Array.isArray(b.novedades) ? b.novedades : []).map((x) => String(x || '').trim().slice(0, 160)).filter(Boolean).slice(0, 20);
    if (!novedades.length) return { error: 'No hay novedades que avisar.' };
    return { accion, cliente_id: b.cliente_id, novedades };
  }
  if (['enlace', 'bloquear', 'desbloquear'].includes(accion)) {
    if (!UUID.test(String(b.usuario_id || ''))) return { error: 'Falta el usuario.' };
    return { accion, usuario_id: b.usuario_id, enviar: b.enviar === true };
  }
  return { error: 'Acción no reconocida.' };
}

const escHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Correo con el enlace de acceso, con la marca del despacho. */
export function correoAcceso(enlace, nombre, nuevo, remitente = 'Negocios con Claridad') {
  const saludo = nombre ? `Hola, ${nombre}:` : 'Hola:';
  const lineas = nuevo
    ? ['Te hemos preparado un acceso privado a tu portal de cliente. Allí verás tus números una vez revisados, las propuestas que te hagamos, el calendario de impuestos y un espacio para enviarnos documentos.',
       'Pulsa el botón para elegir tu contraseña. El enlace caduca en unas horas y solo sirve una vez; si caduca, pídenos otro.']
    : ['Aquí tienes un enlace nuevo para entrar en tu portal de cliente y elegir una contraseña.',
       'El enlace caduca en unas horas y solo sirve una vez.'];
  const asunto = nuevo ? 'Tu acceso al portal de Negocios con Claridad' : 'Nuevo enlace para tu portal de Negocios con Claridad';
  const texto = `${saludo}\n\n${lineas.join('\n\n')}\n\n${enlace}\n\nSi no esperabas este correo, ignóralo.\n\n${remitente}`;
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f4f6f9;font-family:Helvetica,Arial,sans-serif;color:#1e293b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#0b1a30;border-bottom:3px solid #d4af37;padding:20px 24px;color:#d4af37;font-family:Georgia,serif;font-size:20px;letter-spacing:.06em;text-transform:uppercase">${escHtml(remitente)}</td></tr>
<tr><td style="padding:26px 24px 6px;font-size:15px;line-height:1.6"><p style="margin:0 0 14px">${escHtml(saludo)}</p>${lineas.map((l) => `<p style="margin:0 0 14px">${escHtml(l)}</p>`).join('')}
<p style="margin:22px 0"><a href="${escHtml(enlace)}" style="background:#d4af37;color:#0b1a30;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;display:inline-block">Entrar y elegir contraseña</a></p></td></tr>
<tr><td style="padding:12px 24px 22px;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0">Si no esperabas este correo, ignóralo: sin pulsar el enlace no se crea ninguna contraseña.</td></tr>
</table></td></tr></table></body></html>`;
  return { asunto, texto, html };
}

/** Correo «tienes documentación nueva en tu portal». */
export function correoNovedades(portal, nombre, novedades, remitente = 'Negocios con Claridad') {
  const saludo = nombre ? `Hola, ${nombre}:` : 'Hola:';
  const intro = novedades.length === 1 ? 'Tienes un documento nuevo en tu portal de cliente:' : `Tienes ${novedades.length} documentos nuevos en tu portal de cliente:`;
  const cierre = 'Entra cuando quieras para verlos o descargarlos. Quedan guardados ahí, ordenados por trimestres, para que los tengas siempre a mano.';
  const asunto = 'Tienes documentación nueva en tu portal';
  const texto = `${saludo}\n\n${intro}\n${novedades.map((x) => '- ' + x).join('\n')}\n\n${cierre}\n\n${portal}\n\n${remitente}`;
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f4f6f9;font-family:Helvetica,Arial,sans-serif;color:#1e293b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#0b1a30;border-bottom:3px solid #d4af37;padding:20px 24px;color:#d4af37;font-family:Georgia,serif;font-size:20px;letter-spacing:.06em;text-transform:uppercase">${escHtml(remitente)}</td></tr>
<tr><td style="padding:26px 24px 6px;font-size:15px;line-height:1.6"><p style="margin:0 0 14px">${escHtml(saludo)}</p><p style="margin:0 0 8px">${escHtml(intro)}</p>
<ul style="margin:0 0 14px;padding-left:20px">${novedades.map((x) => `<li>${escHtml(x)}</li>`).join('')}</ul><p style="margin:0 0 14px">${escHtml(cierre)}</p>
<p style="margin:22px 0"><a href="${escHtml(portal)}" style="background:#d4af37;color:#0b1a30;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;display:inline-block">Entrar en mi portal</a></p></td></tr>
<tr><td style="padding:12px 24px 22px;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0">Te escribimos porque eres cliente de ${escHtml(remitente)}. Por seguridad, los documentos no van adjuntos: están en tu portal privado.</td></tr>
</table></td></tr></table></body></html>`;
  return { asunto, texto, html };
}

async function enviarConBrevo({ para, nombre, asunto, texto, html }) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': Deno.env.get('BREVO_API_KEY'), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: Deno.env.get('REMITENTE_EMAIL'), name: Deno.env.get('REMITENTE_NOMBRE') || 'Negocios con Claridad' },
      to: [{ email: para, name: nombre || undefined }], subject: asunto, textContent: texto, htmlContent: html, tags: ['acceso-portal']
    })
  });
  if (!r.ok) { const c = await r.json().catch(() => ({})); throw new Error(`Brevo respondió ${r.status}: ${c.message || 'error'}`); }
}

async function manejar(req) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const { createClient } = await import('npm:@supabase/supabase-js@2.45.4');
  const url = Deno.env.get('SUPABASE_URL');
  const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false } });
  const [{ data: esAsesora }, { data: yo }] = await Promise.all([comoUsuario.rpc('es_asesora'), comoUsuario.auth.getUser()]);
  if (esAsesora !== true || !yo || !yo.user) return json({ error: 'Solo la asesora, con su doble factor, puede gestionar accesos.' }, 403);

  const p = validarPeticion(await req.json().catch(() => ({})));
  if (p.error) return json({ error: p.error }, 400);
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const portal = Deno.env.get('PORTAL_URL') || 'https://portal-negociosconclaridad.netlify.app/portal/';
  const brevoListo = Boolean(Deno.env.get('BREVO_API_KEY') && Deno.env.get('REMITENTE_EMAIL'));
  const registrar = (cliente_id, accion) =>
    admin.from('registro_accesos').insert({ usuario_id: yo.user.id, accion: 'portal_' + accion, tabla: 'usuarios', cliente_id });
  const entregar = async (enlace, email, nombre, nuevo) => {
    if (!p.enviar) return { enlace, enviado: false };
    if (!brevoListo) return { enlace, enviado: false, aviso: 'Brevo aún no está configurado: copia el enlace y envíaselo tú.' };
    const c = correoAcceso(enlace, nombre, nuevo, Deno.env.get('REMITENTE_NOMBRE') || 'Negocios con Claridad');
    try { await enviarConBrevo({ para: email, nombre, ...c }); return { enlace, enviado: true }; }
    catch (e) { return { enlace, enviado: false, aviso: 'No se pudo enviar el correo (' + e.message + '). Copia el enlace y envíaselo tú.' }; }
  };

  if (p.accion === 'invitar') {
    // La asesora ve el cliente gracias a sus propias reglas (si no existe, no sigue).
    const { data: cli } = await comoUsuario.from('clientes').select('id, razon_social').eq('id', p.cliente_id).maybeSingle();
    if (!cli) return json({ error: 'No encuentro ese cliente.' }, 404);
    const { data, error } = await admin.auth.admin.generateLink({ type: 'invite', email: p.email, options: { redirectTo: portal, data: { nombre: p.nombre } } });
    if (error) {
      const yaExiste = /already|registered|exists/i.test(error.message || '');
      return json({ error: yaExiste ? 'Ese email ya tiene usuario. Si es de este cliente, usa «Nuevo enlace» en su fila.' : error.message }, yaExiste ? 409 : 500);
    }
    const { error: eu } = await admin.from('usuarios').insert({ id: data.user.id, rol: 'cliente', cliente_id: p.cliente_id, nombre: p.nombre });
    if (eu) { await admin.auth.admin.deleteUser(data.user.id); return json({ error: 'No se pudo vincular el usuario: ' + eu.message }, 500); }
    await registrar(p.cliente_id, 'invitar');
    return json({ ok: true, ...(await entregar(data.properties.action_link, p.email, p.nombre, true)) });
  }

  if (p.accion === 'avisar') {
    const { data: cli } = await comoUsuario.from('clientes').select('id, razon_social, nombre_saludo, email').eq('id', p.cliente_id).maybeSingle();
    if (!cli) return json({ error: 'No encuentro ese cliente.' }, 404);
    if (!cli.email || !EMAIL.test(cli.email)) return json({ ok: true, enviado: false, aviso: 'su ficha no tiene email' });
    if (!brevoListo) return json({ ok: true, enviado: false, aviso: 'Brevo aún no está configurado' });
    const c = correoNovedades(portal, cli.nombre_saludo || null, p.novedades, Deno.env.get('REMITENTE_NOMBRE') || 'Negocios con Claridad');
    try { await enviarConBrevo({ para: cli.email, nombre: cli.nombre_saludo || cli.razon_social, ...c }); }
    catch (e) { return json({ ok: true, enviado: false, aviso: 'no se pudo enviar (' + e.message + ')' }); }
    await registrar(p.cliente_id, 'aviso_documentos');
    return json({ ok: true, enviado: true });
  }

  // Resto de acciones: solo sobre usuarios con rol de cliente (nunca sobre la asesora).
  const { data: u } = await admin.from('usuarios').select('id, rol, cliente_id, nombre').eq('id', p.usuario_id).maybeSingle();
  if (!u || u.rol !== 'cliente') return json({ error: 'Ese usuario no es de un cliente.' }, 404);
  const { data: au, error: ea } = await admin.auth.admin.getUserById(u.id);
  if (ea || !au || !au.user) return json({ error: 'No encuentro ese usuario.' }, 404);

  if (p.accion === 'enlace') {
    const tipo = au.user.last_sign_in_at || au.user.email_confirmed_at ? 'recovery' : 'invite';
    let r = await admin.auth.admin.generateLink({ type: tipo, email: au.user.email, options: { redirectTo: portal } });
    if (r.error && tipo === 'invite') r = await admin.auth.admin.generateLink({ type: 'recovery', email: au.user.email, options: { redirectTo: portal } });
    if (r.error) return json({ error: r.error.message }, 500);
    await registrar(u.cliente_id, 'enlace');
    return json({ ok: true, ...(await entregar(r.data.properties.action_link, au.user.email, u.nombre, false)) });
  }
  const { error: eb } = await admin.auth.admin.updateUserById(u.id, { ban_duration: p.accion === 'bloquear' ? '876000h' : 'none' });
  if (eb) return json({ error: eb.message }, 500);
  await registrar(u.cliente_id, p.accion);
  return json({ ok: true });
}

if (typeof Deno !== 'undefined') Deno.serve(manejar);
