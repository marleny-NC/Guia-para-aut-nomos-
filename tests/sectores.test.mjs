// Regla «solo lo que compete a su CNAE» (5-12-2026). Datos ficticios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { clasificarSinIA, afectaA } from '../worker/motor/reglas.js';
const S = createRequire(import.meta.url)('../assets/sectores.js');

test('detecta el sector por el título', () => {
  assert.deepEqual(S.sectoresDe('Ayudas para la modernización del pequeño comercio y la hostelería'), ['comercio', 'hosteleria']);
  assert.deepEqual(S.sectoresDe('Orden por la que se aprueba el modelo 303 del IVA'), []);
  assert.ok(S.sectoresDe('Convenio colectivo de peluquerías, centros de estética y belleza').includes('estetica'));
  assert.ok(S.sectoresDe('Subvenciones a empresas del sector del vidrio').includes('vidrio'));
});

test('el CNAE encaja por el principio del código', () => {
  assert.equal(S.cnaeEncaja(['56'], ['5610']), true);
  assert.equal(S.cnaeEncaja(['56'], ['8230']), false);
  assert.equal(S.cnaeEncaja(['8230'], ['82.30']), true);
  assert.equal(S.cnaeEncaja(['56'], [null]), false);
});

test('sectores del cliente sin CNAE salen de su sector escrito', () => {
  assert.ok(S.sectoresCliente([], ['Tatuajes']).includes('estetica'));
  assert.ok(S.sectoresCliente([], ['Vidrio']).includes('vidrio'));
  assert.ok(S.sectoresCliente(['8230'], []).includes('eventos'));
  assert.equal(S.competeA('Ayudas a la hostelería', ['estetica']), false);
  assert.equal(S.competeA('Ayudas a la contratación indefinida', ['estetica']), true);
});

test('motor: noticia sectorial solo para ese CNAE; ayuda sin sector no se publica sola', () => {
  const sect = clasificarSinIA({ fuente_id: 'boe', titulo: 'Real Decreto por el que se regula el IVA de los servicios de hostelería y restauración', texto: '' });
  assert.deepEqual(sect.cnaes, ['55', '56']);
  assert.equal(sect.publicar, true);
  const hostelero = { forma_juridica: 'autonomo', comunidad_autonoma: 'Comunitat Valenciana', num_trabajadores: 0 };
  assert.equal(afectaA(sect, hostelero, ['5610']), true);
  assert.equal(afectaA(sect, hostelero, ['9602']), false);
  const general = clasificarSinIA({ fuente_id: 'aeat', titulo: 'Novedades del modelo 130 para autónomos', texto: '' });
  assert.equal(general.cnaes, null);
  assert.equal(general.publicar, true);
  const ayuda = clasificarSinIA({ fuente_id: 'bdns', titulo: 'Ayudas a la contratación de personas desempleadas', texto: 'Convoca: X' });
  assert.equal(ayuda.publicar, false);
  const ayudaSect = clasificarSinIA({ fuente_id: 'bdns', titulo: 'Ayudas al pequeño comercio local', texto: 'Convoca: X' });
  assert.equal(ayudaSect.publicar, true);
  assert.ok(ayudaSect.cnaes.includes('47'));
});

test('anti-spam: avisos internos de Hacienda fuera; «ganadoras» no es ganadería; tabaco es estancos', async () => {
  const { esCandidata } = await import('../worker/motor/reglas.js');
  assert.equal(esCandidata({ titulo: 'Alumnas de Valencia, ganadoras en el concurso nacional de Educación Cívico-Tributaria' }, 'aeat'), false);
  assert.equal(esCandidata({ titulo: 'Declaraciones cuyo plazo de presentación finaliza en diciembre' }, 'aeat'), true);
  assert.deepEqual(S.sectoresDe('Alumnas ganadoras en el concurso'), []);
  assert.ok(S.sectoresDe('Precios de venta al público de labores de tabaco en expendedurías').includes('tabaco'));
});
