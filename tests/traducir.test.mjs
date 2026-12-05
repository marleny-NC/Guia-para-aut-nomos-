// Traducción automática (/api/traducir) y diccionario del CRM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { validarTextos, lotes, mensajeLote, leerLote, traducir, huella } from '../worker/traducir.js';

const require = createRequire(import.meta.url);

test('traducir: valida la petición', () => {
  assert.ok(validarTextos([]).error);
  assert.ok(validarTextos(new Array(26).fill('a')).error);
  assert.ok(validarTextos(['x'.repeat(4001)]).error);
  assert.deepEqual(validarTextos(['  Hola\n mundo ']).textos, ['Hola mundo']);
});

test('traducir: lotes y lectura de la respuesta', () => {
  assert.deepEqual(lotes(['a'.repeat(4000), 'b'.repeat(3000), 'c']), [[0], [1, 2]]);
  assert.equal(mensajeLote(['Uno <b>', 'Dos']), '<t id="1">Uno ‹b›</t>\n<t id="2">Dos</t>');
  assert.deepEqual(leerLote('<t id="2">Two</t>\n<t id="1">One ‹b›</t>', 3), ['One <b>', 'Two', null]);
  assert.deepEqual(leerLote('Just this', 1), ['Just this']);
});

function d1Falsa() {
  const filas = new Map();
  const prep = (sql) => ({
    _sql: sql, _args: [],
    bind(...a) { this._args = a; return this; },
    async all() { return { results: this._args.filter((h) => filas.has(h)).map((h) => ({ huella: h, texto: filas.get(h) })) }; },
    async run() { if (!filas.has(this._args[0])) filas.set(this._args[0], this._args[2]); }
  });
  return { filas, prepare: prep, async batch(s) { for (const x of s) await x.run(); } };
}

test('traducir: usa la caché y solo pide a la IA lo nuevo', async () => {
  const DB = d1Falsa();
  let llamadas = 0;
  const AI = { async run(modelo, { messages }) { llamadas++; const ids = [...messages[1].content.matchAll(/<t id="(\d+)">([^<]*)<\/t>/g)]; return { response: ids.map((m) => `<t id="${m[1]}">EN:${m[2]}</t>`).join('') }; } };
  const kv = new Map();
  const LIMITES = { async get(k) { return kv.get(k) || null; }, async put(k, v) { kv.set(k, v); } };
  const env = { DB, AI, LIMITES };
  const r1 = await traducir(env, ['Noticia uno', 'Noticia dos', 'Noticia uno'], 'en', '2026-12-05');
  assert.deepEqual(r1.traducciones, ['EN:Noticia uno', 'EN:Noticia dos', 'EN:Noticia uno']);
  assert.equal(llamadas, 1);
  assert.equal(DB.filas.size, 2);
  assert.ok(DB.filas.has(await huella('Noticia uno', 'en')));
  const r2 = await traducir(env, ['Noticia dos'], 'en', '2026-12-05');
  assert.deepEqual(r2.traducciones, ['EN:Noticia dos']);
  assert.equal(llamadas, 1, 'la segunda vez sale de la caché');
  assert.equal(kv.get('trad:2026-12-05'), String('Noticia uno'.length + 'Noticia dos'.length));
});

test('traducir: respeta el tope diario y no falla si la IA no está', async () => {
  const env = { DB: d1Falsa(), AI: { async run() { throw new Error('4006: daily free allocation exceeded'); } }, LIMITES: null };
  const r = await traducir(env, ['Algo'], 'en', '2026-12-05');
  assert.deepEqual(r.traducciones, [null]);
  const env2 = { DB: d1Falsa(), AI: { async run() { throw new Error('no'); } }, TRADUCCION_LIMITE_DIARIO: '3' };
  const r2 = await traducir(env2, ['Texto largo'], 'en', '2026-12-05');
  assert.match(r2.aviso, /límite/);
});

test('idioma: el CRM añade su diccionario sin romper el del portal', () => {
  const I = require('../assets/marca/idioma.js');
  globalThis.window = { Idioma: I };
  require('../assets/crm/idioma-crm.js');
  assert.equal(I.tr('Fechas importantes'), 'Key dates');
  assert.equal(I.tr('Faltan 46 días'), '46 days left');
  assert.equal(I.tr('Periodo 2025'), 'Period 2025');
  assert.equal(I.tr('Periodo medio de cobro'), 'Average collection period');
  assert.equal(I.tr('Mis impuestos'), 'My taxes');
  assert.equal(I.tr('Convoca: LABORA · Publicada el 25/11/2026 · Fuente: Base de Datos Nacional de Subvenciones'), 'Issued by: LABORA · Published on 25/11/2026 · Source: National Grants Database (BDNS)');
  assert.equal(I.tr('Lucía Ferrer Mas'), null);
});

test('traducir: si la tabla de caché no existe, traduce igual', async () => {
  const DB = { prepare() { return { bind() { return this; }, async all() { throw new Error('no such table: traducciones'); } }; } };
  const AI = { async run() { return { response: '<t id="1">Hello</t>' }; } };
  const r = await traducir({ DB, AI }, ['Hola'], 'en', '2026-12-05');
  assert.deepEqual(r.traducciones, ['Hello']);
});
