// Pruebas del lector de declaraciones de la AEAT. Textos ficticios con el formato de la sede.
const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../assets/crm/justificante.js');
const MODELOS = ['303', '130', '111', '100', '200', '202', '390', 'otro'];

test('303 con justificante, fecha de presentación y tipo de declaración', () => {
  const r = J.leer(`Agencia Tributaria
    Modelo 303 IVA. Autoliquidación
    Ejercicio 2026 Período 1T
    NIF 00000000T  Apellidos y nombre: PERSONA FICTICIA
    Tipo de declaración: I
    Importe: 1.234,56
    Justificante de presentación
    Número de justificante: 3032612345678
    Presentación realizada el: 20-04-2026 a las 10:15:30`, MODELOS);
  assert.equal(r.modelo, '303');
  assert.equal(r.ejercicio, 2026);
  assert.equal(r.periodo, '1T');
  assert.equal(r.fecha_presentacion, '2026-04-20');
  assert.equal(r.tipo_resultado, 'ingresar');
  assert.equal(r.importe, 1234.56);
  assert.equal(r.justificante, '3032612345678');
  assert.deepEqual(r.faltan, []);
  assert.ok(!JSON.stringify(r).includes('00000000T'));     // el NIF no se extrae
});

test('130 sin palabra «Modelo»: lo saca del número de justificante; a compensar', () => {
  const r = J.leer('Ejercicio: 2025 Periodo: 4T Fecha de presentación 30/01/2026 Resultado a compensar Número de justificante 1302500000001 A compensar 85,20', MODELOS);
  assert.equal(r.modelo, '130');
  assert.equal(r.periodo, '4T');
  assert.equal(r.fecha_presentacion, '2026-01-30');
  assert.equal(r.tipo_resultado, 'compensar');
  assert.equal(r.importe, 85.2);
});

test('Renta a devolver y resumen anual', () => {
  const r = J.leer('Modelo 100 Ejercicio 2025 Declaración anual Tipo de declaración: D Importe: 2.410,00 Presentación realizada el 05-05-2026', MODELOS);
  assert.equal(r.periodo, '0A');
  assert.equal(r.tipo_resultado, 'devolver');
  assert.equal(r.importe, 2410);
  const anual = J.leer('Modelo 390 Ejercicio 2025 Resumen anual', MODELOS);
  assert.equal(anual.periodo, '0A');
});

test('sin actividad: resultado cero e importe 0', () => {
  const r = J.leer('Modelo 111 Ejercicio 2026 Período 2T Tipo de declaración: N Presentación realizada el: 15-07-2026', MODELOS);
  assert.equal(r.tipo_resultado, 'cero');
  assert.equal(r.importe, 0);
});

test('no inventa: si no hay datos, lo deja vacío y lo dice', () => {
  const r = J.leer('Factura de la luz. Total 54,30 €', MODELOS);
  assert.equal(r.modelo, null);
  assert.equal(r.ejercicio, null);
  assert.equal(r.fecha_presentacion, null);
  assert.match(J.resumen(r), /No he podido leer/);
  const p = J.leer('Modelo 303 Ejercicio 2026', MODELOS);
  assert.match(J.resumen(p), /Falta: periodo, fecha de presentación, resultado, importe/);
  assert.equal(J.leer('Modelo 303 Presentación realizada el: 31-02-2026', MODELOS).fecha_presentacion, null);  // fecha imposible
});

test('modelo que no está en la lista: lo avisa', () => {
  const r = J.leer('Modelo 216 Ejercicio 2026 Período 1T', MODELOS);
  assert.equal(r.modelo_no_listado, '216');
  assert.match(J.resumen(r), /216 no está en la lista/);
});
