/*
 * Motor de noticias en Cloudflare (antes función de Supabase «motor-noticias»)
 * ---------------------------------------------------------------------------
 * El plan gratuito de Workers da muy poco tiempo de cálculo por llamada (10 ms), así que
 * el trabajo del día se hace POR PASOS: cada llamada hace una sola cosa y apunta lo hecho
 * en la fila de hoy de «ejecuciones_motor». La siguiente llamada sigue donde se quedó.
 *
 *   Pasos: leer el BOE (un día por paso, 3 días), la Agencia Tributaria, la BDNS y los
 *   boletines autonómicos con clientes allí → clasificar lo nuevo en tandas → cerrar.
 *
 *  - Programado: Cloudflare lo llama cada 5 minutos entre las 9:00 y las 10:55 (hora de
 *    Valencia); cuando la vuelta del día está cerrada, las llamadas siguientes no hacen nada.
 *  - Manual: el botón «Buscar novedades ahora» del CRM lo llama paso a paso hasta acabar.
 *
 * Modo gratuito (sin IA): clasifica por reglas y publica con el aviso orientativo.
 */
import { hoyEnEspana, diasBoe, esCandidata, clasificarSinIA, afectaA, motivoPara, corta,
  itemsBoeJson, itemsBoeXml, itemsBdns, parsearAtom, parsearRss } from './reglas.js';

const TANDA = 60;                 // novedades clasificadas por paso
const VUELTA_ABIERTA_MS = 3 * 3600 * 1000;
const lista = (a) => (a && a.length ? JSON.stringify(a) : null);
const leerJson = (t, def) => { try { return t ? JSON.parse(t) : def; } catch { return def; } };

/** Pasos de lectura de hoy: «boe@AAAA-MM-DD» por día del BOE y el id de cada fuente. */
export function pasosLectura(fuentes, ccaaClientes, hoy) {
  const pasos = [];
  for (const f of fuentes) {
    if (!f.tipo || !f.activa) continue;
    if (f.comunidad && !ccaaClientes.has(f.comunidad)) continue;    // boletín autonómico sin clientes allí
    if (f.tipo === 'boe_sumario') for (const d of diasBoe(hoy).reverse()) pasos.push(`${f.id}@${d}`);
    else pasos.push(f.id);
  }
  return pasos;
}

/** Lee una fuente (o un día del BOE) y devuelve sus publicaciones. */
export async function leerFuente(f, hoy, dia, fetchFn = fetch) {
  const pedir = (url, accept) => fetchFn(url, { headers: { Accept: accept, 'User-Agent': 'NegociosConClaridad-motor/1.0' } });
  if (f.tipo === 'boe_sumario') {
    const r = await pedir(f.url + dia.replace(/-/g, ''), 'application/json');
    if (r.status === 404) return [];                                 // domingos y festivos sin BOE
    if (!r.ok) throw new Error(`BOE ${dia}: respuesta ${r.status}`);
    const tipo = r.headers.get('content-type') || '';
    return tipo.includes('json') ? itemsBoeJson(await r.json(), dia) : itemsBoeXml(await r.text(), dia);
  }
  if (f.tipo === 'bdns') {
    const desde = diasBoe(hoy).pop();
    const res = [];
    for (let pagina = 0; pagina < 10; pagina++) {
      const r = await pedir(`${f.url}?page=${pagina}&pageSize=100`, 'application/json');
      if (!r.ok) throw new Error(`BDNS: respuesta ${r.status}`);
      const datos = await r.json();
      const items = itemsBdns(datos);
      res.push(...items.filter((x) => !x.fecha || x.fecha >= desde));
      if (datos.last || !items.length || items.some((x) => x.fecha && x.fecha < desde)) break;
    }
    return res;
  }
  if (f.tipo === 'atom') {
    const r = await pedir(f.url, 'application/atom+xml, application/xml');
    if (!r.ok) throw new Error(`${f.nombre}: respuesta ${r.status}`);
    return parsearAtom(await r.text(), f.comunidad || null);
  }
  if (f.tipo === 'rss') {
    const r = await pedir(f.url, 'application/rss+xml, application/xml');
    if (!r.ok) throw new Error(`${f.nombre}: respuesta ${r.status}`);
    return parsearRss(await r.text());
  }
  throw new Error(`Tipo de fuente desconocido: ${f.tipo}`);
}

async function clientesActivos(db) {
  const [{ results: clientes }, { results: actividades }] = await Promise.all([
    db.prepare("SELECT id, forma_juridica, comunidad_autonoma, cnae, num_trabajadores FROM clientes WHERE estado = 'activo'").all(),
    db.prepare('SELECT cliente_id, cnae FROM actividades WHERE fecha_baja IS NULL').all()
  ]);
  return { clientes: clientes || [], actividades: actividades || [] };
}

/** La vuelta en curso, o una nueva. Devuelve null si la vuelta programada de hoy ya está hecha. */
async function vueltaActual(db, modo, ahora) {
  const abierta = await db.prepare('SELECT * FROM ejecuciones_motor WHERE finalizada_en IS NULL AND iniciada_en > ? ORDER BY iniciada_en DESC LIMIT 1')
    .bind(new Date(ahora.getTime() - VUELTA_ABIERTA_MS).toISOString()).first();
  if (abierta) return { vuelta: abierta, nueva: false };
  if (modo === 'programado') {
    const ultima = await db.prepare("SELECT iniciada_en FROM ejecuciones_motor WHERE modo = 'programado' ORDER BY iniciada_en DESC LIMIT 1").first();
    if (ultima && hoyEnEspana(new Date(ultima.iniciada_en)) === hoyEnEspana(ahora)) return null;
  }
  const vuelta = await db.prepare("INSERT INTO ejecuciones_motor (modo, iniciada_en, fuentes_leidas) VALUES (?, ?, '[]') RETURNING *")
    .bind(modo, ahora.toISOString()).first();
  return { vuelta, nueva: true };
}

/**
 * Un paso del motor. Devuelve { hecho, paso, nuevas, revisadas, noticias, propuestas, errores }.
 * hecho = true cuando la vuelta de hoy ha terminado (o ya estaba hecha).
 */
export async function pasoMotor(env, { modo = 'programado', ahora = new Date(), fetchFn = fetch } = {}) {
  const db = env.DB;
  const ajustes = await db.prepare('SELECT * FROM ajustes_motor WHERE id = 1').first();
  if (!ajustes) throw new Error('Faltan los ajustes del motor en la base de datos.');
  const v = await vueltaActual(db, modo, ahora);
  if (!v) return { hecho: true, paso: 'ya hecho hoy', nuevas: 0, revisadas: 0, noticias: 0, propuestas: 0, errores: [] };
  const { vuelta } = v;
  const hoy = hoyEnEspana(ahora);
  const hechos = leerJson(vuelta.fuentes_leidas, []);
  const errores = leerJson(vuelta.errores, []);
  const cuenta = { nuevas: vuelta.novedades_nuevas || 0, revisadas: vuelta.revisadas || 0, noticias: vuelta.noticias_publicadas || 0, propuestas: vuelta.propuestas_creadas || 0 };
  if (v.nueva && ajustes.usar_ia) errores.push({ fuente: 'ia', error: 'En Cloudflare el motor funciona en modo gratuito (sin IA).' });
  const salida = (hecho, paso) => ({ hecho, paso, ...cuenta, errores });
  const guardarVuelta = (fin = false) => db.prepare(
    `UPDATE ejecuciones_motor SET fuentes_leidas = ?, novedades_nuevas = ?, revisadas = ?, noticias_publicadas = ?, propuestas_creadas = ?,
       errores = ?, finalizada_en = ? WHERE id = ?`
  ).bind(JSON.stringify(hechos), cuenta.nuevas, cuenta.revisadas, cuenta.noticias, cuenta.propuestas,
    errores.length ? JSON.stringify(errores) : null, fin ? new Date().toISOString() : null, vuelta.id).run();

  const { clientes, actividades } = await clientesActivos(db);
  const ccaaClientes = new Set(clientes.map((c) => c.comunidad_autonoma).filter(Boolean));

  // ---- 1. Leer la siguiente fuente pendiente ----
  const { results: fuentes } = await db.prepare('SELECT * FROM fuentes WHERE activa = 1 AND tipo IS NOT NULL ORDER BY id').all();
  const siguiente = pasosLectura(fuentes || [], ccaaClientes, hoy).find((p) => !hechos.includes(p));
  if (siguiente) {
    const [id, dia] = siguiente.split('@');
    const f = fuentes.find((x) => x.id === id);
    try {
      const items = (await leerFuente(f, hoy, dia, fetchFn))
        .filter((it) => esCandidata(it, f.id) && (!it.comunidad || ccaaClientes.has(it.comunidad)));
      const ins = db.prepare(`INSERT INTO novedades (fuente_id, identificador_oficial, titulo, fecha_publicacion, url, texto, ambito_territorial)
        VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (fuente_id, identificador_oficial) DO NOTHING`);
      if (items.length) {
        const r = await db.batch(items.map((it) => ins.bind(f.id, it.identificador, corta(it.titulo, 1000), it.fecha || hoy, it.url,
          it.texto || null, it.comunidad || f.comunidad || f.ambito)));
        cuenta.nuevas += r.reduce((s, x) => s + ((x.meta && x.meta.changes) || 0), 0);
      }
      await db.prepare('UPDATE fuentes SET ultima_revision = ?, ultimo_error = NULL WHERE id = ?').bind(new Date().toISOString(), f.id).run();
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 300);
      errores.push({ fuente: f.id, error: msg });
      await db.prepare('UPDATE fuentes SET ultimo_error = ? WHERE id = ?').bind(msg, f.id).run();
    }
    hechos.push(siguiente);
    await guardarVuelta();
    return salida(false, 'leída ' + siguiente);
  }

  // ---- 2. Clasificar una tanda de lo pendiente (por reglas, sin IA) ----
  const { results: pendientes } = await db.prepare('SELECT * FROM novedades WHERE procesada = 0 ORDER BY detectada_en LIMIT ?').bind(TANDA).all();
  if (pendientes && pendientes.length) {
    const cnaesDe = new Map(clientes.map((c) => [c.id, [c.cnae].filter(Boolean)]));
    for (const a of actividades) if (a.cnae && cnaesDe.has(a.cliente_id)) cnaesDe.get(a.cliente_id).push(a.cnae);
    const instante = new Date().toISOString();
    const publicar = Boolean(ajustes.publicar_noticias);
    const marcar = db.prepare('UPDATE novedades SET procesada = 1, relevante = ?, resumen = ?, criterios = ? WHERE id = ?');
    const noticia = db.prepare(`INSERT INTO noticias (titulo, resumen, categoria, fuente_id, fuente_url, fuente_fecha, novedad_id, formas_juridicas,
        comunidades, cnaes, solo_con_empleados, origen, estado, publicada_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'motor', ?, ?)
        ON CONFLICT (novedad_id) DO NOTHING`);
    const propuesta = db.prepare(`INSERT INTO propuestas (cliente_id, novedad_id, titulo, motivo, texto_cliente, requisitos, plazo, fuente_url,
        fuente_fecha, nivel_confianza, origen, orientativa, estado, aprobada_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'motor', 1, ?, ?)
        ON CONFLICT (novedad_id, cliente_id) DO NOTHING`);
    const sentencias = [];
    const tipos = [];
    for (const nov of pendientes) {
      const n = clasificarSinIA(nov);
      sentencias.push(marcar.bind(n ? 1 : 0, n ? n.resumen : null, n ? JSON.stringify({ formas_juridicas: n.formas_juridicas, comunidades: n.comunidades,
        cnaes: n.cnaes, solo_con_empleados: Boolean(n.solo_con_empleados), con_ia: false }) : null, nov.id));
      tipos.push('marcar');
      if (!n) continue;
      sentencias.push(noticia.bind(n.titulo, n.resumen, n.categoria, nov.fuente_id, nov.url, nov.fecha_publicacion, nov.id, lista(n.formas_juridicas),
        lista(n.comunidades), lista(n.cnaes), n.solo_con_empleados ? 1 : 0, publicar && n.publicar !== false ? 'publicada' : 'borrador',
        publicar && n.publicar !== false ? instante : null));
      tipos.push('noticia');
      if (!n.estrategia || !ajustes.crear_propuestas) continue;
      const pub = Boolean(ajustes.publicar_propuestas);
      for (const c of clientes.filter((x) => afectaA(n, x, cnaesDe.get(x.id) || []))) {
        sentencias.push(propuesta.bind(c.id, nov.id, n.estrategia.titulo, motivoPara(n, c), n.estrategia.texto_cliente, n.estrategia.requisitos,
          n.estrategia.plazo, nov.url, nov.fecha_publicacion, n.estrategia.nivel_confianza, pub ? 'aprobada' : 'borrador', pub ? instante : null));
        tipos.push('propuesta');
      }
    }
    try {
      const r = await db.batch(sentencias);
      r.forEach((x, i) => {
        const cambios = (x.meta && x.meta.changes) || 0;
        if (tipos[i] === 'marcar') cuenta.revisadas += cambios;
        else if (tipos[i] === 'noticia') cuenta.noticias += cambios;
        else cuenta.propuestas += cambios;
      });
    } catch (e) {
      errores.push({ fuente: 'noticias', error: String((e && e.message) || e).slice(0, 300) });
      await guardarVuelta(true);                                        // no repetir en bucle el mismo fallo
      return salida(true, 'error al clasificar');
    }
    await guardarVuelta();
    return salida(false, `clasificadas ${pendientes.length}`);
  }

  // ---- 3. Cerrar la vuelta ----
  await guardarVuelta(true);
  return salida(true, 'terminado');
}

/** ¿Toca la vuelta diaria? Entre las 9:00 y las 10:59 de Valencia (el cron va en hora UTC). */
export function esHoraDelMotor(ahora = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(ahora));
  return h === 9 || h === 10;
}
