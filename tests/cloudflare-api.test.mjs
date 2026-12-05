// Pruebas de las piezas del servidor de Cloudflare que no necesitan base de datos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codigoTotp, verificarTotp, base32, deBase32, hashClave, comprobarClave, cifrar, descifrar, huellaNif, aBase64, aleatorio } from '../worker/api/util.js';
import { rutaAConsulta } from '../worker/index.js';
import { asesoraPuede, INTERNAS } from '../worker/api/reglas.js';

test('TOTP coincide con el vector oficial RFC 6238 (SHA-1, 59 s)', async () => {
  const secreto = base32(new TextEncoder().encode('12345678901234567890'));
  // RFC 6238: T=59 -> 94287082 (8 dígitos); con 6 dígitos son los 6 últimos
  assert.equal(await codigoTotp(secreto, 1), '287082');
});

test('TOTP no acepta el mismo código dos veces', async () => {
  const secreto = base32(aleatorio(20));
  const paso = Math.floor(Date.now() / 30000);
  const codigo = await codigoTotp(secreto, paso);
  const primero = await verificarTotp(secreto, codigo, null);
  assert.ok(primero);
  assert.equal(await verificarTotp(secreto, codigo, primero), null);
});

test('base32 ida y vuelta', () => {
  const b = aleatorio(20);
  assert.deepEqual([...deBase32(base32(b))], [...b]);
});

test('contraseñas: hash con sal y comprobación', async () => {
  const h = await hashClave('Una-Clave-Larga-2026');
  assert.match(h, /^pbkdf2\$100000\$/);
  assert.equal(await comprobarClave('Una-Clave-Larga-2026', h), true);
  assert.equal(await comprobarClave('otra', h), false);
});

test('cifrado de campos sensibles con DATA_KEY', async () => {
  const env = { DATA_KEY: aBase64(aleatorio(32)) };
  const c = await cifrar(env, 'B12345678');
  assert.match(c, /^v1:/);
  assert.notEqual(c, await cifrar(env, 'B12345678'));
  assert.equal(await descifrar(env, c), 'B12345678');
});

test('huella del NIF ignora guiones y mayúsculas', async () => {
  assert.equal(await huellaNif('b-12345678'), await huellaNif('B12345678'));
});

test('rutaAConsulta traduce rutas del asistente', () => {
  const p = rutaAConsulta('actividades?select=cnae,epigrafe_iae&fecha_baja=is.null&cliente_id=eq.abc&order=fecha.desc&limit=5&modelo=in.("303","111")');
  assert.equal(p.tabla, 'actividades');
  assert.equal(p.columnas, 'cnae,epigrafe_iae');
  assert.equal(p.limite, 5);
  assert.deepEqual(p.orden, [['fecha', false]]);
  assert.deepEqual(p.filtros, [['fecha_baja', 'is', null], ['cliente_id', 'eq', 'abc'], ['modelo', 'in', ['303', '111']]]);
});

test('reglas: el registro de accesos no se puede modificar y las tablas internas no se ven', () => {
  assert.equal(asesoraPuede('registro_accesos', 'update'), false);
  assert.equal(asesoraPuede('registro_accesos', 'delete'), false);
  assert.ok(INTERNAS.has('cuentas') && INTERNAS.has('sesiones'));
});

import { normalizar, ORDEN } from '../worker/api/importar.js';
test('importación: fechas de Postgres pasan al formato de D1', () => {
  assert.equal(normalizar('2026-12-05T00:07:32.738627+00:00'), '2026-12-05T00:07:32.738Z');
  assert.equal(normalizar('2026-12-05 01:00:00+01'), '2026-12-05T00:00:00.000Z');
  assert.equal(normalizar('2026-12-05'), '2026-12-05');
  assert.equal(normalizar('texto'), 'texto');
});
test('importación: clientes antes que lo que depende de ellos', () => {
  assert.ok(ORDEN.indexOf('clientes') < ORDEN.indexOf('usuarios'));
  assert.ok(ORDEN.indexOf('importaciones') < ORDEN.indexOf('saldos_cuentas'));
  assert.ok(ORDEN.indexOf('novedades') < ORDEN.indexOf('noticias'));
});
