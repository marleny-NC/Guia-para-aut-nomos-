/*
 * Servidor de la web (Cloudflare Worker) · Negocios con Claridad
 * -------------------------------------------------------------
 * La web (CRM y portal) sigue siendo de archivos estáticos. Este archivo solo atiende dos
 * direcciones nuevas; todo lo demás lo sirve Cloudflare tal cual:
 *
 *   POST /api/asistente    El cliente pregunta a la IA sobre sus números, escenarios,
 *                          una noticia o las subvenciones. IA gratuita de Cloudflare
 *                          (Workers AI, plan Free: se corta sola al llegar al límite del
 *                          día y nunca cobra). Solo para clientes con sesión iniciada.
 *   POST /api/traducir     Traduce al inglés noticias, estrategias, subvenciones y notas
 *                          cuando alguien elige inglés (Workers AI gratis, con caché en D1).
 *   GET  /api/subvenciones Ayudas estatales y de la comunidad del cliente para empresas
 *                          y autónomos, leídas de la Base de Datos Nacional de Subvenciones.
 *
 * Seguridad y RGPD: los datos del cliente se leen CON SU PROPIA SESIÓN, así que las reglas de
 * la base de datos solo dejan ver lo suyo y lo que la asesora ha aprobado. A la IA nunca se
 * le envían el NIF, la dirección, el teléfono ni las notas privadas.
 */
import {
  MODELO, INSTRUCCIONES, AVISO_FINAL, AVISO_FINAL_EN, INSTRUCCION_INGLES, construirContexto, prepararMensajes, validarPregunta,
  inicioDelDiaEnEspana, topes, comprobarTopes, bloqueNoticia, bloqueActualidad, bloqueSubvenciones, textoRespuesta, limpiarRespuesta
} from './asistente.js';
import { urlBdns, convocatorias, filtrar, PALABRAS_BUSQUEDA } from './subvenciones.js';
import { validarTextos, traducir } from './traducir.js';
import { manejarApi, RUTAS_PROPIAS } from './api/index.js';
import { leerSesion, contexto } from './api/auth.js';
import { ejecutar } from './api/datos.js';
import { llamarRpc } from './api/rpc.js';
import { pasoMotor, esHoraDelMotor } from './motor/motor.js';
import { enviarFelicitaciones, hoyEnEspana } from './motor/felicitaciones.js';

const json = (cuerpo, estado = 200, extra = {}) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (url.pathname === '/api/asistente') return req.method === 'POST' ? await asistente(req, env, ctx) : json({ error: 'Método no permitido' }, 405);
      if (url.pathname === '/api/traducir') return req.method === 'POST' ? await apiTraducir(req, env) : json({ error: 'Método no permitido' }, 405);
      if (url.pathname === '/api/subvenciones') return req.method === 'GET' ? await subvenciones(url, env, ctx) : json({ error: 'Método no permitido' }, 405);
      if (RUTAS_PROPIAS.test(url.pathname)) return await manejarApi(req, env, ctx);
      if (url.pathname.startsWith('/api/')) return json({ error: 'No existe' }, 404);
    } catch (e) {
      console.error('api', url.pathname, e && (e.stack || e.message));
      return json({ error: 'Algo ha fallado. Inténtalo de nuevo en un momento.' }, 500);
    }
    return env.ASSETS.fetch(req);
  },

  /*
   * Tarea diaria (Cron de Cloudflare, cada 5 minutos de 7:00 a 9:55 UTC; solo actúa entre las
   * 9:00 y las 10:59 de Valencia, así cuadra con el horario de verano y de invierno):
   *  1. La primera vez del día, felicitaciones de cumpleaños.
   *  2. Un paso del motor de noticias por llamada hasta terminar la vuelta del día.
   */
  async scheduled(evento, env, ctx) {
    const ahora = new Date(evento.scheduledTime || Date.now());
    if (!esHoraDelMotor(ahora)) return;
    await tareaDiaria(env, ahora);
  }
};

export async function tareaDiaria(env, ahora = new Date(), fetchFn = fetch) {
  const ultima = await env.DB.prepare("SELECT iniciada_en FROM ejecuciones_motor WHERE modo = 'programado' ORDER BY iniciada_en DESC LIMIT 1").first();
  const primeraDeHoy = !ultima || hoyEnEspana(new Date(ultima.iniciada_en)) !== hoyEnEspana(ahora);
  if (primeraDeHoy) {
    try { console.log('felicitaciones', JSON.stringify(await enviarFelicitaciones(env, ahora))); }
    catch (e) { console.error('felicitaciones', e && (e.stack || e.message)); }
  }
  const r = await pasoMotor(env, { modo: 'programado', ahora, fetchFn });
  console.log('motor', r.paso, JSON.stringify({ nuevas: r.nuevas, revisadas: r.revisadas, noticias: r.noticias, errores: r.errores.length }));
  return r;
}

// ---------------------------------------------------------------------------
// Supabase con la sesión del cliente (mientras los datos sigan en Supabase)
// ---------------------------------------------------------------------------
function supabase(env, token) {
  const base = env.SUPABASE_URL;
  const h = { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` };
  return {
    async usuario() {
      const r = await fetch(`${base}/auth/v1/user`, { headers: h });
      return r.ok ? r.json() : null;
    },
    async leer(ruta) {
      const r = await fetch(`${base}/rest/v1/${ruta}`, { headers: { ...h, Accept: 'application/json' } });
      return r.ok ? r.json() : [];      // si una tabla aún no existe (fase sin activar), se ignora
    },
    async insertar(tabla, fila) {
      const r = await fetch(`${base}/rest/v1/${tabla}`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(fila) });
      return r.ok;
    }
  };
}
// ---------------------------------------------------------------------------
// La misma interfaz leyendo de D1 (Cloudflare) con la sesión del cliente
// Entiende las rutas de estilo PostgREST que usa datosCliente().
// ---------------------------------------------------------------------------
export function rutaAConsulta(ruta) {
  const [tabla, qs = ''] = ruta.split('?');
  const p = { tabla, op: 'select', filtros: [], orden: [] };
  for (const par of qs.split('&').filter(Boolean)) {
    const i = par.indexOf('=');
    const k = decodeURIComponent(par.slice(0, i)), v = decodeURIComponent(par.slice(i + 1));
    if (k === 'select') p.columnas = v;
    else if (k === 'limit') p.limite = Number(v);
    else if (k === 'order') p.orden = v.split(',').map((o) => { const [col, dir] = o.split('.'); return [col, dir !== 'desc']; });
    else {
      const j = v.indexOf('.');
      const op = v.slice(0, j), valor = v.slice(j + 1);
      if (op === 'in') p.filtros.push([k, 'in', valor.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''))]);
      else if (op === 'is') p.filtros.push([k, 'is', valor === 'null' ? null : valor === 'true']);
      else p.filtros.push([k, op, valor]);
    }
  }
  return p;
}
function baseD1(env, c, sesion) {
  return {
    async usuario() { return c && c.usuarioId ? { id: sesion.usuarioId, email: sesion.email } : null; },
    async leer(ruta) {
      if (!c || !c.rol) return [];
      try { return (await ejecutar(env.DB, c, rutaAConsulta(ruta))).data || []; } catch (e) { return []; }
    },
    async insertar(tabla, fila) {
      if (!c || !c.rol) return false;
      if (tabla.startsWith('rpc/')) { await llamarRpc(tabla.slice(4), fila, c); return true; }
      await ejecutar(env.DB, c, { tabla, op: 'insert', valores: fila });
      return true;
    }
  };
}
const lista = (v) => v.map((x) => `"${String(x).replace(/"/g, '')}"`).join(',');

async function datosCliente(db, clienteId, hoy) {
  const masAntiguo = new Date(Date.parse(hoy) - 30 * 864e5).toISOString().slice(0, 10);
  const [cli, act, est, acc, pro, obl, proy, not, decl] = await Promise.all([
    db.leer(`clientes?select=forma_juridica,municipio,provincia,comunidad_autonoma,pais,sector,regimen_iva,regimen_directo,num_trabajadores,fin_tarifa_plana&id=eq.${clienteId}`),
    db.leer('actividades?select=descripcion,epigrafe_iae,cnae&fecha_baja=is.null'),
    db.leer('estados_financieros?select=*&order=fecha_cierre.desc&limit=3'),
    db.leer('acciones_mejora?select=periodo,ratio,texto&order=creado_en.desc&limit=20'),
    db.leer('propuestas?select=titulo,motivo,texto_cliente,ahorro_estimado,requisitos,plazo,fuente_url,fuente_fecha&order=creada_en.desc&limit=10'),
    db.leer(`obligaciones?select=modelo,ejercicio,periodo,fecha_limite,estado&fecha_limite=gte.${masAntiguo}&order=fecha_limite&limit=15`),
    db.leer('proyecciones?select=ejercicio,escenario,ventas,gastos,resultado,tesoreria_final,hipotesis&order=ejercicio.desc&limit=6'),
    db.leer('noticias?select=titulo,resumen,fuente_url,fuente_fecha&order=publicada_en.desc&limit=8'),
    db.leer('declaraciones?select=modelo,ejercicio,periodo,tipo_resultado,importe,base_imponible,cuota&order=ejercicio.desc&limit=24')
  ]);
  const estados = Array.isArray(est) ? est : [];
  const ratios = estados.length ? await db.leer(`ratios?select=periodo,ratio,valor,semaforo&periodo=in.(${encodeURIComponent(lista(estados.map((e) => e.periodo)))})`) : [];
  return { cliente: (cli || [])[0] || null, actividades: act, estados, ratios, acciones: acc, propuestas: pro, obligaciones: obl, proyecciones: proy, noticias: not, declaraciones: decl };
}

// ---------------------------------------------------------------------------
// POST /api/asistente
// ---------------------------------------------------------------------------
async function asistente(req, env, ctx) {
  if (!env.AI) return json({ error: 'El asistente todavía no está activado. Tu asesora te avisará cuando lo esté.' }, 503);
  if (String(env.ASISTENTE_ACTIVO || 'true') === 'false') return json({ error: 'El asistente está en pausa. Escribe a tu asesora si necesitas algo.' }, 503);
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const sesionCf = env.DB ? await leerSesion(req, env) : null;
  if (!token && !sesionCf) return json({ error: 'Tu sesión ha caducado. Vuelve a entrar.' }, 401);
  const db = sesionCf ? baseD1(env, contexto(sesionCf, env, req), sesionCf) : supabase(env, token);
  const yo = await db.usuario();
  if (!yo || !yo.id) return json({ error: 'Tu sesión ha caducado. Vuelve a entrar.' }, 401);
  const u = (await db.leer(`usuarios?select=rol,cliente_id&id=eq.${yo.id}`))[0];
  if (!u || u.rol !== 'cliente' || !u.cliente_id) return json({ error: 'El asistente es solo para clientes.' }, 403);

  const body = await req.json().catch(() => ({}));
  const v = validarPregunta(body.pregunta);
  if (v.error) return json({ error: v.error }, 400);
  const tema = ['numeros', 'noticia', 'subvenciones', 'actualidad'].includes(body.tema) ? body.tema : 'numeros';

  // Topes de preguntas (contadores en Cloudflare KV)
  const { hoy } = inicioDelDiaEnEspana();
  const t = topes(env);
  const kMes = `mes:${u.cliente_id}:${hoy.slice(0, 7)}`, kDia = `dia:${hoy}`;
  const kv = env.LIMITES;
  const usadas = kv ? { mes: Number(await kv.get(kMes)) || 0, diaTotal: Number(await kv.get(kDia)) || 0 } : { mes: 0, diaTotal: 0 };
  const permiso = comprobarTopes(usadas, t);
  if (permiso.error) return json({ error: permiso.error }, 429);

  const datos = await datosCliente(db, u.cliente_id, hoy);
  let extra = '';
  if (tema === 'noticia') extra = bloqueNoticia(body.noticia);
  if (tema === 'actualidad') extra = bloqueActualidad(await db.leer('noticias?select=titulo,resumen,categoria,fuente_url,fuente_fecha&order=publicada_en.desc&limit=20'));
  if (tema === 'subvenciones') {
    const s = await obtenerSubvenciones(datos.cliente && datos.cliente.comunidad_autonoma, ctx);
    extra = bloqueSubvenciones([...s.autonomicas, ...s.estatales], body.subvencion);
  }
  const ingles = body.idioma === 'en';
  const sistema = `${INSTRUCCIONES}${ingles ? '\n\n' + INSTRUCCION_INGLES : ''}\n\n<datos_del_cliente>\n${construirContexto(datos, hoy)}\n</datos_del_cliente>${extra ? '\n\n' + extra : ''}`;

  let respuesta, uso = {};
  try {
    const r = await env.AI.run(MODELO, {
      messages: [{ role: 'system', content: sistema }, ...prepararMensajes(body.historial, v.pregunta)],
      max_completion_tokens: 900, temperature: 0.4,
      chat_template_kwargs: { enable_thinking: false }
    });
    uso = (r && r.usage) || {};
    respuesta = limpiarRespuesta(textoRespuesta(r));
    if (!respuesta) respuesta = 'No he sabido responder. Prueba a formular la pregunta de otra manera.';
  } catch (e) {
    const m = String(e && e.message || e);
    console.error('asistente IA', m);
    const agotado = /3036|4006|neuron|quota|limit|capacity|3040|429/i.test(m);
    return json({ error: agotado ? 'El asistente ha llegado a su límite gratuito de hoy. Mañana vuelve a estar disponible; mientras tanto, escribe a tu asesora.'
      : 'El asistente no está disponible en este momento. Inténtalo en unos minutos.' }, agotado ? 429 : 502);
  }
  respuesta = `${respuesta}\n\n${ingles ? AVISO_FINAL_EN : AVISO_FINAL}`;

  // Contadores y registro para que la asesora pueda revisar las preguntas (no bloquean la respuesta)
  const tareas = [];
  if (kv) tareas.push(kv.put(kMes, String(usadas.mes + 1), { expirationTtl: 40 * 86400 }), kv.put(kDia, String(usadas.diaTotal + 1), { expirationTtl: 2 * 86400 }));
  tareas.push(db.insertar('consultas_asistente', { cliente_id: u.cliente_id, usuario_id: yo.id, pregunta: `[${tema}] ${v.pregunta}`, respuesta, modelo: MODELO,
    tokens_entrada: uso.prompt_tokens || 0, tokens_salida: uso.completion_tokens || 0 }));
  tareas.push(db.insertar('rpc/registrar_acceso', { p_accion: 'asistente', p_tabla: 'consultas_asistente', p_cliente: u.cliente_id }));
  ctx.waitUntil(Promise.allSettled(tareas));

  return json({ respuesta, restantes: kv ? permiso.restantes : null });
}

// ---------------------------------------------------------------------------
// POST /api/traducir  (clientes y asesora con sesión)
// ---------------------------------------------------------------------------
async function apiTraducir(req, env) {
  if (req.headers.get('X-NCC') !== '1') return json({ error: 'Petición no permitida.' }, 403);
  // Sesión de Cloudflare (cookie) o, mientras dure la migración, de Supabase (Authorization)
  let valida = false;
  const sesionCf = env.DB ? await leerSesion(req, env) : null;
  if (sesionCf) valida = !!(contexto(sesionCf, env, req) || {}).rol;
  else {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (token && env.SUPABASE_URL) valida = !!(await supabase(env, token).usuario());
  }
  if (!valida) return json({ error: 'Tu sesión ha caducado. Vuelve a entrar.' }, 401);
  const body = await req.json().catch(() => ({}));
  const v = validarTextos(body.textos);
  if (v.error) return json({ error: v.error }, 400);
  const { hoy } = inicioDelDiaEnEspana();
  return json(await traducir(env, v.textos, 'en', hoy));
}

// ---------------------------------------------------------------------------
// GET /api/subvenciones?comunidad=Comunitat%20Valenciana
// ---------------------------------------------------------------------------
async function leerBdns(tipo) {
  // Una búsqueda por palabra clave (pymes, autónomos, empresas…); si alguna falla, se usan las demás.
  const partes = await Promise.allSettled(PALABRAS_BUSQUEDA.map(async (p) => {
    const r = await fetch(urlBdns(tipo, p, tipo === 'A' ? 150 : 60), { headers: { Accept: 'application/json' }, cf: { cacheTtl: 6 * 3600, cacheEverything: true } });
    if (!r.ok) throw new Error('BDNS ' + r.status);
    return convocatorias(await r.json());
  }));
  const ok = partes.filter((x) => x.status === 'fulfilled');
  if (!ok.length) throw new Error('BDNS sin respuesta');
  return ok.flatMap((x) => x.value);
}
async function obtenerSubvenciones(comunidad, ctx) {
  const cache = caches.default;
  const clave = new Request(`https://cache.interno/subvenciones?c=${encodeURIComponent(comunidad || '')}`);
  const guardada = await cache.match(clave);
  if (guardada) return guardada.json();
  const [est, aut] = await Promise.all([leerBdns('C'), leerBdns('A')]);
  const res = { ...filtrar(est, aut, comunidad), actualizado: new Date().toISOString(), fuente: 'Base de Datos Nacional de Subvenciones (infosubvenciones.es)' };
  ctx.waitUntil(cache.put(clave, new Response(JSON.stringify(res), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=21600' } })));
  return res;
}
async function subvenciones(url, env, ctx) {
  try {
    return json(await obtenerSubvenciones(url.searchParams.get('comunidad') || '', ctx), 200, { 'Cache-Control': 'private, max-age=600' });
  } catch (e) {
    console.error('subvenciones', e && e.message);
    return json({ error: 'No se ha podido consultar la Base de Datos Nacional de Subvenciones. Prueba de nuevo más tarde.' }, 502);
  }
}
