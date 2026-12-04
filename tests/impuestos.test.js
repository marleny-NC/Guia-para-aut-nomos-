// Pruebas del análisis de declaraciones (Fase 7). Datos ficticios.
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../assets/crm/impuestos.js');

const d = (modelo, ejercicio, periodo, tipo_resultado, importe, extra = {}) => ({ modelo, ejercicio, periodo, tipo_resultado, importe, ...extra });
const AUTONOMO = [
  d('303', 2025, '1T', 'ingresar', 1200), d('303', 2025, '2T', 'ingresar', 900), d('303', 2025, '3T', 'compensar', 300), d('303', 2025, '4T', 'compensar', 450),
  d('390', 2025, '0A', 'cero', 0),
  d('130', 2025, '1T', 'ingresar', 800), d('130', 2025, '2T', 'ingresar', 800), d('130', 2025, '3T', 'ingresar', 700), d('130', 2025, '4T', 'ingresar', 700),
  d('100', 2025, '0A', 'devolver', 1500), d('111', 2025, '4T', 'ingresar', 600),
  d('303', 2024, '4T', 'ingresar', 500), d('100', 2024, '0A', 'ingresar', 900)
];

test('impuestos: validación de una declaración', () => {
  assert.deepEqual(I.validar(d('303', 2026, '1T', 'ingresar', 100)), []);
  assert.equal(I.validar(d('999', 1990, 'X', 'raro', -5)).length, 5);
  assert.deepEqual(I.validar(d('303', 2026, '1T', 'cero', '')), []);
  assert.match(I.validar(d('303', 2026, '1T', 'devolver', 0))[0], /importe/);
});

test('impuestos: resumen anual sin contar los informativos y separando las retenciones', () => {
  const r = I.resumenAnual(AUTONOMO, 2025);
  const iva = r.por_impuesto.find((x) => x.impuesto === 'IVA');
  assert.equal(iva.ingresado, 2100);
  assert.equal(iva.a_compensar, 450);                      // saldo del último trimestre: ya incluye lo del 3T
  assert.equal(iva.declaraciones, 4);                     // el 390 no cuenta
  const irpf = r.por_impuesto.find((x) => x.impuesto === 'IRPF');
  assert.equal(irpf.ingresado, 3000);
  assert.equal(irpf.devuelto, 1500);
  assert.equal(r.neto_propio, 3600);                      // 2.100 + 3.000 − 1.500
  assert.equal(r.retenciones, 600);
  assert.deepEqual(I.ejercicios(AUTONOMO), [2025, 2024]);
  // Solo comparables 303-4T y 100-0A: 2025 = 0 − 1.500; 2024 = 500 + 900
  assert.deepEqual(I.comparativa(AUTONOMO, 2025), { actual: -1500, anterior: 1400, diferencia: -2900, variacion: -2.07, parcial: true, declaraciones: 2 });
  const completo = [d('303', 2025, '1T', 'ingresar', 1200), d('303', 2024, '1T', 'ingresar', 1000)];
  assert.deepEqual(I.comparativa(completo, 2025), { actual: 1200, anterior: 1000, diferencia: 200, variacion: 0.2, parcial: false, declaraciones: 1 });
});

test('impuestos: estrategias por reglas para un autónomo, con su motivo y su artículo', () => {
  const e = I.estrategias(AUTONOMO, { forma_juridica: 'autonomo' }, '2026-11-15');
  const claves = e.map((x) => x.clave);
  assert.ok(claves.includes('iva_devolucion_4t'));
  assert.ok(claves.includes('irpf_pagos_altos'));
  assert.ok(!claves.includes('irpf_prevision'));         // la última Renta (2025) salió a devolver
  assert.ok(!claves.includes('planificar_cierre'));       // comparando lo común, bajan
  assert.ok(!claves.some((c) => c.startsWith('is_')));   // no es sociedad
  assert.ok(!claves.includes('iva_redeme'));              // solo 2 trimestres a compensar
  const pagos = e.find((x) => x.clave === 'irpf_pagos_altos');
  assert.match(pagos.por_que, /En 2025 pagaste 3\.000\s€ en el 130 y la Renta te devolvió 1\.500\s€/);
  assert.equal(pagos.fuente.articulo, 'art. 109.1');
  assert.match(pagos.fuente.url, /BOE-A-2007-6820/);
  assert.ok(e.every((x) => x.aviso === I.AVISO));
  const conRenta = I.estrategias([...AUTONOMO, d('100', 2026, '0A', 'ingresar', 900), d('303', 2026, '1T', 'ingresar', 5000), d('303', 2025, '1T', 'ingresar', 1)], { forma_juridica: 'autonomo' }, '2026-11-15');
  assert.ok(conRenta.some((x) => x.clave === 'irpf_prevision'));
  assert.equal(conRenta[0].plazo, '2026-12-31');          // lo que vence al cierre, primero
});

test('impuestos: estrategias para una sociedad', () => {
  const sl = [d('200', 2025, '0A', 'ingresar', 4000), d('202', 2025, '1P', 'ingresar', 500), d('200', 2024, '0A', 'devolver', 900),
    d('202', 2024, '1P', 'ingresar', 1000), d('202', 2024, '2P', 'ingresar', 1000)];
  const claves = I.estrategias(sl, { forma_juridica: 'sl' }, '2026-03-01').map((x) => x.clave);
  assert.deepEqual(claves.filter((c) => c.startsWith('is_')).sort(), ['is_amortizacion', 'is_capitalizacion', 'is_nivelacion', 'is_pagos_altos']);
  assert.ok(!claves.includes('irpf_prevision'));
});

test('impuestos: noticias que tocan sus impuestos y texto para el asistente', () => {
  const noticias = [{ titulo: 'Nuevo plazo del modelo 303', resumen: '', categoria: 'fiscal' }, { titulo: 'Cambios en el Impuesto sobre Sociedades', categoria: 'fiscal' },
    { titulo: 'Convenio laboral', categoria: 'laboral' }];
  const rel = I.noticiasRelacionadas(noticias, AUTONOMO);
  assert.deepEqual(rel.map((x) => x.titulo), ['Nuevo plazo del modelo 303']);
  assert.deepEqual(rel[0].impuestos, ['IVA']);
  const t = I.comoTexto(AUTONOMO, { forma_juridica: 'autonomo' }, '2026-11-15');
  assert.match(t, /Ejercicio 2025: impuestos propios netos 3\.600\s€/);
  assert.match(t, /Estrategia orientativa: Pide la devolución del IVA/);
});

test('impuestos: el 036 se guarda sin resultado y no suma', () => {
  assert.deepEqual(I.validar({ modelo: '036', ejercicio: 2026, periodo: '0A' }), []);
  const r = I.resumenAnual([{ modelo: '036', ejercicio: 2026, periodo: '0A', tipo_resultado: 'cero', importe: 0 }], 2026);
  assert.equal(r.por_impuesto.length, 0);
});
