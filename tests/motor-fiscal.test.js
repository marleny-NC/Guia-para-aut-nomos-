// Ejecutar con: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../assets/motor-fiscal.js');

const cerca = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('IRPF: el mínimo personal se aplica en cuota, no restando base', () => {
  // tarifa(30.000) − tarifa(5.550)
  const t30 = 12450 * 0.19 + 7750 * 0.24 + 9800 * 0.30;
  cerca(M.cuotaIRPFGeneral(30000), t30 - 5550 * 0.19);
  assert.equal(M.cuotaIRPFGeneral(4000), 0);
});

test('IRPF ahorro: escala 19/21/23/27/30', () => {
  cerca(M.cuotaIRPFAhorro(10000), 6000 * 0.19 + 4000 * 0.21);
});

test('RDL 43/2026: gastos de difícil justificación 10 % (máx. 3.000 €) en 2026', () => {
  assert.equal(M.rendimientoNetoActividad({ rendimientoPrevio: 20000, ejercicio: 2026 }).dificilJustificacion, 2000);
  assert.equal(M.rendimientoNetoActividad({ rendimientoPrevio: 50000, ejercicio: 2026 }).dificilJustificacion, 3000);
  assert.equal(M.rendimientoNetoActividad({ rendimientoPrevio: 50000, ejercicio: 2027 }).dificilJustificacion, 2000);
  assert.equal(M.rendimientoNetoActividad({ rendimientoPrevio: 50000, ejercicio: 2026, modalidad: 'normal' }).dificilJustificacion, 0);
});

test('IS microempresa 2026: 19 % hasta 50.000 € y 21 % el resto', () => {
  cerca(M.cuotaIS(80000, 'micro', 2026), 50000 * 0.19 + 30000 * 0.21);
  cerca(M.cuotaIS(80000, 'micro', 2027), 50000 * 0.17 + 30000 * 0.20);
  cerca(M.cuotaIS(100000, 'erd', 2026), 23000);
});

test('Pagos fraccionados 2027: exoneración con INCN < 85.000 € y Renta a devolver ≥ pagos', () => {
  const r = M.pagosFraccionados2027({ incnReferencia: 60000, cuotaDiferencialRef: -3000, pagosFraccionadosRef: 2500 });
  assert.equal(r.obligado, false);
  const r2 = M.pagosFraccionados2027({ incnReferencia: 60000, cuotaDiferencialRef: -1000, pagosFraccionadosRef: 2500, rendimientoNetoAcumulado: 10000 });
  assert.equal(r2.obligado, true);
  assert.equal(r2.porcentaje, 0.19);
  cerca(r2.pagoTrimestralGeneral, 1900);
  assert.equal(r2.opcionTipoMedio.disponible, true);
  const r3 = M.pagosFraccionados2027({ incnReferencia: 300000, cuotaDiferencialRef: 500, pagosFraccionadosRef: 0 });
  assert.equal(r3.porcentaje, 0.20);
});

test('REDA: límite 85.000 € e incompatibilidades', () => {
  const ok = M.reda({ volumenOperacionesAnterior: 70000, cuotaIVAAnualAnterior: 8000 });
  assert.equal(ok.puedeOptar, true);
  assert.equal(ok.pagosACuenta.length, 3);
  cerca(ok.pagosACuenta[0].importe, 2000);
  cerca(ok.pendienteDeclaracionAnual, 2000);
  assert.equal(M.reda({ volumenOperacionesAnterior: 90000 }).puedeOptar, false);
  assert.equal(M.reda({ volumenOperacionesAnterior: 50000, criterioCaja: true }).puedeOptar, false);
  assert.equal(M.reda({ volumenOperacionesAnterior: 50000, liquidacionMensual: true, soloPorREDEME: true }).puedeOptar, true);
  // Inicio a mitad de año: se eleva al año
  assert.equal(M.reda({ volumenOperacionesAnterior: 50000, diasActividadAnioAnterior: 182 }).puedeOptar, false);
});

test('Módulos: límites prorrogados 250.000 / 125.000 / 250.000', () => {
  assert.equal(M.limitesModulos({ rendimientosIntegros: 200000, facturacionAEmpresarios: 100000, compras: 100000 }).puedeSeguir, true);
  assert.equal(M.limitesModulos({ facturacionAEmpresarios: 130000 }).puedeSeguir, false);
});

test('Extracción socio: el mix incluye el IS del dividendo', () => {
  const e = M.extraccionSocio({ importe: 40000, tipoEntidad: 'erd', ejercicio: 2026 });
  cerca(e.mix.isSociedad, (16000 / 0.77) * 0.23, 1);
});

test('Diagnóstico integral: cuadra el caso ejemplo S.L.', () => {
  const r = M.diagnostico({
    perfil: 'sl', tipoEntidad: 'micro', ventas: 240000, compras: 62000, subcontratas: 18000, personal: 44000,
    retribucionSocio: 36000, alquiler: 16800, otrosFijos: 14200, amortizacion: 6500, intereses: 2800,
    pagosCuenta: 6500, anc: 48000, existencias: 14000, clientes: 38000, tesoreria: 22000, pn: 42000,
    pnc: 32000, pcBancario: 12000, pcOperativo: 28000, diasStock: 25, diasCobro: 48, diasPago: 35,
    capex2026: 12000, amortDeuda: 9500, metaCrecimiento: 18, metaAhorroFijos: 5, capex2027: 15000, metaCaja: 40000, metaSueldo: 42000
  });
  assert.equal(r.margenBruto, 160000);
  assert.equal(r.ebitda, 49000);
  assert.equal(r.bai, 39700);
  cerca(r.impuesto, 39700 * 0.19);
  assert.equal(r.cicloCaja, 38);
  assert.ok(r.escenarios2027.objetivo.ventas > r.ventas);
});
