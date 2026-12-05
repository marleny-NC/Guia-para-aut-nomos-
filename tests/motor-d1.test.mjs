// Motor de noticias y felicitaciones en Cloudflare, contra una base de datos D1 simulada (SQLite de Node).
// Datos ficticios. Las fuentes oficiales se simulan: no se hace ninguna llamada a internet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { pasoMotor, pasosLectura, esHoraDelMotor } from '../worker/motor/motor.js';
import { enviarFelicitaciones } from '../worker/motor/felicitaciones.js';
import { tareaDiaria } from '../worker/index.js';

/** Imitación mínima de la interfaz de D1 (prepare/bind/first/all/run/batch). */
function d1() {
  const s = new DatabaseSync(':memory:');
  s.exec(readFileSync(new URL('../db/d1/0001_esquema.sql', import.meta.url), 'utf8'));
  const prep = (sql, args = []) => ({
    bind: (...a) => prep(sql, a),
    first: async () => s.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: s.prepare(sql).all(...args) }),
    run: async () => { const r = s.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; }
  });
  return {
    sqlite: s,
    prepare: (sql) => prep(sql),
    batch: async (st) => { s.exec('BEGIN'); try { const r = []; for (const x of st) r.push(await x.run()); s.exec('COMMIT'); return r; } catch (e) { s.exec('ROLLBACK'); throw e; } }
  };
}

function preparar() {
  const DB = d1();
  DB.sqlite.exec(`
    INSERT OR IGNORE INTO ajustes_motor (id) VALUES (1);
    DELETE FROM fuentes;
    INSERT INTO fuentes (id, nombre, url, ambito, tipo, comunidad) VALUES
      ('boe','BOE','https://boe.test/sumario/','estatal','boe_sumario',NULL),
      ('aeat','AEAT','https://aeat.test/rss.xml','estatal','rss',NULL),
      ('bdns','BDNS','https://bdns.test/busqueda','estatal','bdns',NULL),
      ('boja','BOJA','https://boja.test/s51.xml','autonomico','atom','Andalucía');
    PRAGMA foreign_keys = OFF;
    INSERT INTO usuarios (id, rol) VALUES ('u1','asesora');
    INSERT INTO clientes (id, razon_social, forma_juridica, comunidad_autonoma, email, fecha_nacimiento, estado)
      VALUES ('c1','PRUEBA PÉREZ, ANA','autonomo','Comunitat Valenciana','ana@ejemplo.test','1980-12-05','activo'),
             ('c2','Ejemplo SL','sl','Comunitat Valenciana','sl@ejemplo.test',NULL,'activo');`);
  return DB;
}

// BOE simulado con unas 300 publicaciones (tamaño parecido a un día real).
function boeDia(dia) {
  const items = [];
  for (let i = 0; i < 300; i++) items.push({ identificador: `BOE-A-${dia}-${i}`, titulo: i % 10 === 0
    ? `Orden HAC/${i}/2026, de 1 de diciembre, por la que se aprueba el modelo ${100 + i} de autoliquidación del Impuesto sobre el Valor Añadido.`
    : `Resolución ${i} sobre la homologación de un vehículo de uso militar`, url_html: `https://boe.test/${dia}/${i}` });
  return { data: { sumario: { diario: [{ seccion: [{ codigo: '1', nombre: 'I. Disposiciones generales', departamento: [{ nombre: 'MINISTERIO DE HACIENDA', item: items }] }] }] } } };
}
const RSS = `<rss><channel><item><title>Novedades del modelo 303 para autónomos</title><link>https://aeat.test/1</link><pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate><description>Cambios en el IVA</description></item></channel></rss>`;
const fetchFalso = (llamadas) => async (url) => {
  llamadas.push(url);
  const resp = (cuerpo, tipo = 'application/json') => new Response(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo), { status: 200, headers: { 'content-type': tipo } });
  if (url.startsWith('https://boe.test/sumario/')) { const d = url.slice(-8); return resp(boeDia(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`)); }
  if (url.startsWith('https://aeat.test')) return resp(RSS, 'application/rss+xml');
  if (url.startsWith('https://bdns.test')) return resp({ content: [], last: true });
  return new Response('no', { status: 500 });
};

test('el motor hace la vuelta por pasos, publica noticias y no repite el mismo día', async () => {
  const DB = preparar();
  const llamadas = [];
  const ahora = new Date('2026-12-05T08:00:00Z');           // 9:00 en Valencia
  const pasos = [];
  let r = { hecho: false };
  for (let i = 0; i < 30 && !r.hecho; i++) {
    const t0 = performance.now();
    r = await pasoMotor({ DB }, { modo: 'programado', ahora, fetchFn: fetchFalso(llamadas) });
    pasos.push({ paso: r.paso, ms: performance.now() - t0 });
  }
  assert.equal(r.hecho, true);
  assert.deepEqual(pasos.slice(0, 5).map((p) => p.paso), ['leída aeat', 'leída bdns', 'leída boe@2026-12-03', 'leída boe@2026-12-04', 'leída boe@2026-12-05']);
  assert.ok(!llamadas.some((u) => u.includes('boja')), 'sin clientes en Andalucía no se lee el BOJA');
  assert.ok(r.nuevas >= 90 && r.noticias >= 90, JSON.stringify(r));
  const pub = DB.sqlite.prepare("SELECT count(*) n FROM noticias WHERE estado = 'publicada' AND origen = 'motor'").get().n;
  assert.equal(pub, r.noticias);
  assert.equal(DB.sqlite.prepare('SELECT count(*) n FROM novedades WHERE procesada = 0').get().n, 0);
  const otra = await pasoMotor({ DB }, { modo: 'programado', ahora: new Date('2026-12-05T08:30:00Z'), fetchFn: fetchFalso([]) });
  assert.equal(otra.paso, 'ya hecho hoy');
  // Manual: se puede repetir, y no duplica lo que ya hay
  let m = { hecho: false };
  for (let i = 0; i < 30 && !m.hecho; i++) m = await pasoMotor({ DB }, { modo: 'manual', ahora: new Date('2026-12-05T12:00:00Z'), fetchFn: fetchFalso([]) });
  assert.equal(m.nuevas, 0);
  assert.equal(DB.sqlite.prepare('SELECT count(*) n FROM noticias').get().n, pub);
  console.log('tiempos por paso (ms, incluye la base simulada):', pasos.map((p) => `${p.paso}=${p.ms.toFixed(1)}`).join(' · '));
});

test('si una fuente falla se apunta el error y la vuelta sigue', async () => {
  const DB = preparar();
  const f = async (url) => (url.includes('aeat') ? new Response('x', { status: 503 }) : fetchFalso([])(url));
  let r = { hecho: false };
  for (let i = 0; i < 30 && !r.hecho; i++) r = await pasoMotor({ DB }, { modo: 'manual', ahora: new Date('2026-12-05T08:00:00Z'), fetchFn: f });
  assert.equal(r.hecho, true);
  assert.ok(r.errores.some((e) => e.fuente === 'aeat'));
  assert.match(DB.sqlite.prepare("SELECT ultimo_error e FROM fuentes WHERE id = 'aeat'").get().e, /503/);
});

test('pasos de lectura y hora del motor', () => {
  const f = [{ id: 'boe', tipo: 'boe_sumario', activa: 1 }, { id: 'boja', tipo: 'atom', activa: 1, comunidad: 'Andalucía' }];
  assert.deepEqual(pasosLectura(f, new Set(['Andalucía']), '2026-12-05'), ['boe@2026-12-03', 'boe@2026-12-04', 'boe@2026-12-05', 'boja']);
  assert.equal(esHoraDelMotor(new Date('2026-12-05T08:05:00Z')), true);   // invierno: 9:05
  assert.equal(esHoraDelMotor(new Date('2026-12-05T07:05:00Z')), false);  // invierno: 8:05
  assert.equal(esHoraDelMotor(new Date('2026-07-05T07:05:00Z')), true);   // verano: 9:05
  assert.equal(esHoraDelMotor(new Date('2026-07-05T09:05:00Z')), false);  // verano: 11:05
});

test('felicitaciones: una vez al año, solo con la plantilla activa y Brevo configurado', async () => {
  const DB = preparar();
  const enviados = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, op) => { enviados.push(JSON.parse(op.body)); return new Response('{}', { status: 201 }); };
  try {
    const sinBrevo = await enviarFelicitaciones({ DB }, new Date('2026-12-05T08:00:00Z'));
    assert.equal(sinBrevo.enviados, 0);
    DB.sqlite.exec("UPDATE plantillas_correo SET activa = 0");
    const env = { DB, BREVO_API_KEY: 'x', REMITENTE_EMAIL: 'despacho@ejemplo.test' };
    assert.match((await enviarFelicitaciones(env, new Date('2026-12-05T08:00:00Z'))).motivo, /plantilla/);
    DB.sqlite.exec("INSERT OR REPLACE INTO plantillas_correo (tipo, asunto, cuerpo, activa, aprobada_por, aprobada_en) VALUES ('cumpleanos', '¡Feliz cumpleaños, {{nombre}}!', 'Hola, {{nombre}}:\n\nFelicidades.', 1, 'u1', '2026-12-01')");
    const r = await enviarFelicitaciones(env, new Date('2026-12-05T08:00:00Z'));
    assert.equal(r.enviados, 1);
    assert.equal(enviados.at(-1).to[0].email, 'ana@ejemplo.test');
    assert.equal(enviados.at(-1).subject, '¡Feliz cumpleaños, Ana!');
    assert.equal((await enviarFelicitaciones(env, new Date('2026-12-05T09:00:00Z'))).enviados, 0);   // no se repite
  } finally { globalThis.fetch = orig; }
});

test('tarea diaria: felicitaciones solo en la primera llamada del día', async () => {
  const DB = preparar();
  const llamadas = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async () => { llamadas.push(1); return new Response('{}', { status: 201 }); };
  DB.sqlite.exec("INSERT OR REPLACE INTO plantillas_correo (tipo, asunto, cuerpo, activa, aprobada_por, aprobada_en) VALUES ('cumpleanos','Hola {{nombre}}','x',1,'u1','2026-12-01')");
  try {
    const env = { DB, BREVO_API_KEY: 'x', REMITENTE_EMAIL: 'despacho@ejemplo.test' };
    await tareaDiaria(env, new Date('2026-12-05T08:00:00Z'), fetchFalso([]));
    await tareaDiaria(env, new Date('2026-12-05T08:05:00Z'), fetchFalso([]));
    assert.equal(llamadas.length, 1);
    assert.equal(DB.sqlite.prepare("SELECT count(*) n FROM correos_enviados WHERE estado = 'enviado'").get().n, 1);
  } finally { globalThis.fetch = orig; }
});
