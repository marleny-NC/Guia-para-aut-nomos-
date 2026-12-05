/*
 * Correos con Brevo (plan gratuito) y sus plantillas con la marca del despacho.
 * Secretos del Worker: BREVO_API_KEY y REMITENTE_EMAIL (y opcional REMITENTE_NOMBRE).
 */
export const brevoListo = (env) => Boolean(env.BREVO_API_KEY && env.REMITENTE_EMAIL);

export async function enviarCorreo(env, { para, nombre, asunto, texto, html, etiqueta = 'acceso-portal' }) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: env.REMITENTE_EMAIL, name: env.REMITENTE_NOMBRE || 'Negocios con Claridad' },
      to: [{ email: para, name: nombre || undefined }], subject: asunto, textContent: texto, htmlContent: html, tags: [etiqueta]
    })
  });
  if (!r.ok) { const c = await r.json().catch(() => ({})); throw new Error(`Brevo respondió ${r.status}: ${c.message || 'error'}`); }
}

const escHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Correo con el enlace de acceso, con la marca del despacho. */
export function correoAcceso(enlace, nombre, nuevo, remitente) {
  remitente = remitente || 'Negocios con Claridad';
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
export function correoNovedades(portal, nombre, novedades, remitente) {
  remitente = remitente || 'Negocios con Claridad';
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

