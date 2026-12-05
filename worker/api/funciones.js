/*
 * Funciones del servidor que el CRM llama con sb.functions.invoke(nombre, { body })
 * (antes Supabase Edge Functions).
 *
 *   alta-cliente    invitar / enlace / bloquear / desbloquear / avisar (solo la asesora)
 *   motor-noticias  «Buscar novedades ahora»: un paso del motor por llamada (el CRM repite hasta acabar)
 *   felicitaciones  «Enviarme una prueba» de la felicitación de cumpleaños
 * La vuelta diaria del motor y las felicitaciones las lanza Cloudflare solo (worker/index.js, scheduled).
 */
import { json, UUID, EMAIL } from './util.js';
import { crearEnlace, portalUrl } from './auth.js';
import { enviarCorreo, correoAcceso, correoNovedades, brevoListo } from './correo.js';
import { pasoMotor } from '../motor/motor.js';
import { pruebaFelicitacion } from '../motor/felicitaciones.js';

/** Comprueba la petición del CRM. Devuelve { error } o los datos limpios. (Igual que en Supabase.) */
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

export async function llamarFuncion(nombre, req, env, c) {
  if (nombre === 'alta-cliente') return altaCliente(req, env, c);
  if (nombre === 'motor-noticias' || nombre === 'felicitaciones') {
    if (!c || c.rol !== 'asesora') return json({ error: 'Solo la asesora, con su doble factor, puede usar esta función.' }, 403);
    if (nombre === 'motor-noticias') return json({ ok: true, modo: 'manual', ...(await pasoMotor(env, { modo: 'manual' })) });
    const b = await req.json().catch(() => ({}));
    if (b.modo !== 'prueba') return json({ error: 'Las felicitaciones diarias las envía Cloudflare solo, cada mañana.' }, 400);
    const r = await pruebaFelicitacion(env, c.email);
    return r.error ? json({ error: r.error }, r.estado || 500) : json(r);
  }
  return json({ error: 'Función no encontrada.' }, 404);
}

async function altaCliente(req, env, c) {
  if (!c || c.rol !== 'asesora') return json({ error: 'Solo la asesora, con su doble factor, puede gestionar accesos.' }, 403);
  const p = validarPeticion(await req.json().catch(() => ({})));
  if (p.error) return json({ error: p.error }, 400);
  const db = env.DB;
  const portal = portalUrl(env, req);
  const remitente = env.REMITENTE_NOMBRE || 'Negocios con Claridad';
  const registrar = (cliente_id, accion) =>
    db.prepare("INSERT INTO registro_accesos (usuario_id, accion, tabla, cliente_id) VALUES (?, ?, 'usuarios', ?)").bind(c.usuarioId, 'portal_' + accion, cliente_id).run();
  const entregar = async (enlace, email, nombre, nuevo) => {
    if (!p.enviar) return { enlace, enviado: false };
    if (!brevoListo(env)) return { enlace, enviado: false, aviso: 'Brevo aún no está configurado: copia el enlace y envíaselo tú.' };
    try { await enviarCorreo(env, { para: email, nombre, ...correoAcceso(enlace, nombre, nuevo, remitente) }); return { enlace, enviado: true }; }
    catch (e) { return { enlace, enviado: false, aviso: 'No se pudo enviar el correo (' + e.message + '). Copia el enlace y envíaselo tú.' }; }
  };

  if (p.accion === 'invitar') {
    const cli = await db.prepare('SELECT id FROM clientes WHERE id = ?').bind(p.cliente_id).first();
    if (!cli) return json({ error: 'No encuentro ese cliente.' }, 404);
    if (await db.prepare('SELECT 1 FROM cuentas WHERE email = ?').bind(p.email).first())
      return json({ error: 'Ese email ya tiene usuario. Si es de este cliente, usa «Nuevo enlace» en su fila.' }, 409);
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare('INSERT INTO cuentas (id, email) VALUES (?, ?)').bind(id, p.email),
      db.prepare("INSERT INTO usuarios (id, rol, cliente_id, nombre) VALUES (?, 'cliente', ?, ?)").bind(id, p.cliente_id, p.nombre)
    ]);
    await registrar(p.cliente_id, 'invitar');
    const enlace = await crearEnlace(env, id, 'invite', portal);
    return json({ ok: true, ...(await entregar(enlace, p.email, p.nombre, true)) });
  }

  if (p.accion === 'avisar') {
    const cli = await db.prepare('SELECT id, razon_social, nombre_saludo, email FROM clientes WHERE id = ?').bind(p.cliente_id).first();
    if (!cli) return json({ error: 'No encuentro ese cliente.' }, 404);
    if (!cli.email || !EMAIL.test(cli.email)) return json({ ok: true, enviado: false, aviso: 'su ficha no tiene email' });
    if (!brevoListo(env)) return json({ ok: true, enviado: false, aviso: 'Brevo aún no está configurado' });
    const correo = correoNovedades(portal, cli.nombre_saludo || null, p.novedades, remitente);
    try { await enviarCorreo(env, { para: cli.email, nombre: cli.nombre_saludo || cli.razon_social, ...correo, etiqueta: 'documentos-nuevos' }); }
    catch (e) { return json({ ok: true, enviado: false, aviso: 'no se pudo enviar (' + e.message + ')' }); }
    await registrar(p.cliente_id, 'aviso_documentos');
    return json({ ok: true, enviado: true });
  }

  // Resto de acciones: solo sobre usuarios con rol de cliente (nunca sobre la asesora).
  const u = await db.prepare('SELECT u.id, u.rol, u.cliente_id, u.nombre, k.email, k.clave_hash FROM usuarios u JOIN cuentas k ON k.id = u.id WHERE u.id = ?')
    .bind(p.usuario_id).first();
  if (!u || u.rol !== 'cliente') return json({ error: 'Ese usuario no es de un cliente.' }, 404);
  if (p.accion === 'enlace') {
    const enlace = await crearEnlace(env, u.id, u.clave_hash ? 'recovery' : 'invite', portal);
    await registrar(u.cliente_id, 'enlace');
    return json({ ok: true, ...(await entregar(enlace, u.email, u.nombre, false)) });
  }
  const bloquear = p.accion === 'bloquear';
  const s = [db.prepare('UPDATE cuentas SET bloqueada = ? WHERE id = ?').bind(bloquear ? 1 : 0, u.id)];
  if (bloquear) s.push(db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').bind(u.id));
  await db.batch(s);
  await registrar(u.cliente_id, p.accion);
  return json({ ok: true });
}
