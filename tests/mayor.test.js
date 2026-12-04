// Pruebas del lector del libro mayor (Shine y DELSOL) y de la serie mes a mes. Datos ficticios.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../assets/crm/mayor.js');

// Imita la exportación a Excel de Shine: títulos en la fila 2, cuenta de 7 dígitos, fechas dd/mm/aaaa.
const SHINE = [
  ['Libro mayor', null, null, null, null, null, null, null],
  [],
  ['', 'Fecha', 'Documento', 'Concepto', 'Contrapartida', 'Debe', 'Haber', 'Saldo', ''],
  ['7050001 SERVICIO CONTABLE Y FISCAL', null, null, null, 'Saldo a 01/01/2027...', null, null, 0],
  [null, '15/01/2027', 'F1', 'Factura cliente ficticio', '4300001', null, 1000, -1000],
  [null, '20/01/2027', 'F2', 'Factura cliente ficticio', '4300002', null, '1.500,50', -2500.5],
  [null, '03/02/2027', 'F3', 'Factura cliente ficticio', '4300001', null, 800, -3300.5],
  [null, null, null, null, 'Total periodo...', null, 3300.5, -3300.5],
  [null, null, null, null, 'Total ejercicio...', null, 3300.5, -3300.5],
  ['7050002 SOLO CONTABILIDAD', null, null, null, 'Saldo a 01/01/2027...', null, null, 0],
  [null, '10/02/2027', 'F4', 'Factura', '4300003', null, 400, -400],
  [null, '12/02/2027', 'A1', 'Abono', '4300003', 100, null, -300],
  ['7520001 INGRESOS POR ARRENDAMIENTOS', null, null, null, 'Saldo a 01/01/2027...', null, null, 0],
  [null, '01/01/2027', 'R1', 'Alquiler local', '4400001', null, 600, -600],
  ['7690001 OTROS INGRESOS FINANCIEROS', null, null, null, null, null, null, null],
  [null, '31/03/2027', 'B1', 'Intereses banco', '5720001', null, 12.3, -12.3],
  [null, '21/05/2027', 'X1', 'REGULARIZACION 1,00', '5720001', null, 1, -13.3],   // ajuste de mitad de año: sí cuenta
  [null, '31/12/2027', 'C1', 'Asiento de regularización', '1290000', 13.3, null, 0] // cierre: no cuenta
];

// Imita DELSOL: títulos en la fila 6, «Cuenta: [...]», subcuentas con puntos y fechas como número de Excel.
const SERIE = (iso) => Date.UTC(...iso.split('-').map((x, i) => (i === 1 ? x - 1 : +x))) / 864e5 + 25569;
const DELSOL = [
  ['EMPRESA FICTICIA SL'], [], ['Mayor de cuentas'], [], [],
  [],
  ['Fecha', 'Dia', 'Asto.', 'Ord', 'Concepto', 'Docum.', 'Debe', 'Haber', 'Saldo'],
  ['Cuenta: [600 COMPRAS DE MERCADERÍAS]'],
  ['600.0.0.01 PROVEEDOR FICTICIO', null, null, null, 'Anterior:', null, '0,00 ', '0,00 ', '0,00 '],
  [SERIE('2027-01-10'), 'Dom', 5, 1, 'Factura compra', 'C1', 2000, 0, 2000],
  [SERIE('2027-02-11'), 'Jue', 9, 1, 'Factura compra', 'C2', 500.25, 0, 2500.25],
  [null, null, null, null, null, 'Total:', 2500.25, 0, 2500.25],
  ['Cuenta: [621 ARRENDAMIENTOS]'],
  ['621.0.0.00 ALQUILER', null, null, null, 'Anterior:', null, '0,00 ', '0,00 ', '0,00 '],
  [SERIE('2027-01-31'), 'Dom', 7, 1, 'Alquiler enero', 'A1', 700, 0, 700],
  ['Cuenta: [630 IMPUESTO SOBRE BENEFICIOS]'],
  ['630.0.0.00 IMPUESTO CORRIENTE', null, null, null, 'Anterior:', null, '0,00 ', '0,00 ', '0,00 '],
  [SERIE('2027-02-28'), 'Dom', 8, 1, 'Impuesto', 'I1', 300, 0, 300],
  [null, null, null, null, null, 'Total de cuenta:', 3500.25, 0, 3500.25]
];

test('importe y fecha entienden los formatos de España y de Excel', () => {
  assert.equal(M.importe('1.234,56'), 1234.56);
  assert.equal(M.importe('-1.234,56'), -1234.56);
  assert.equal(M.importe('0,00 '), 0);
  assert.equal(M.importe(12.5), 12.5);
  assert.equal(M.importe(''), 0);
  assert.ok(Number.isNaN(M.importe('hola')));
  assert.equal(M.fecha('05/03/2027'), '2027-03-05');
  assert.equal(M.fecha(SERIE('2027-03-05')), '2027-03-05');
  assert.equal(M.fecha('31/02/2027'), null);
  assert.equal(M.fecha(5), null);                       // un número de asiento no es una fecha
  assert.equal(M.fecha('Saldo a 01/01/2027...'), null);
});

test('clasifica cualquier cuenta del grupo 7 según el PGC', () => {
  const t = (c) => M.tipoIngreso(c).clave;
  assert.equal(t('7050003'), 'ventas');
  assert.equal(t('708.0.0.00'), 'ventas');             // devoluciones de ventas: restan dentro de ventas
  assert.equal(t('7120001'), 'existencias');
  assert.equal(t('7300001'), 'trabajos');
  assert.equal(t('7400001'), 'subvenciones');
  assert.equal(t('7460001'), 'subvenciones');
  assert.equal(t('7520001'), 'otros_explotacion');
  assert.equal(t('7590001'), 'otros_explotacion');
  assert.equal(t('7620001'), 'financieros');
  assert.equal(t('7690001'), 'financieros');
  assert.equal(t('7710001'), 'inmovilizado');
  assert.equal(t('7780001'), 'inmovilizado');
  assert.equal(t('7940001'), 'excesos');
  assert.equal(t('7950001'), 'excesos');
  assert.equal(t('7200001'), 'otros');                 // subgrupo sin uso en el PGC: no se pierde
  assert.equal(M.tipoIngreso('6230001'), null);
});

test('lee el mayor de Shine: apuntes con fecha, sin saldos ni totales, sin el asiento de cierre', () => {
  const r = M.leerMayor(SHINE);
  assert.equal(r.movimientos.length, 8);
  const h = r.movimientos.reduce((s, m) => s + m.haber, 0), d = r.movimientos.reduce((s, m) => s + m.debe, 0);
  assert.equal(Math.round(h * 100) / 100, 4313.8);
  assert.equal(d, 100);
  assert.equal(r.desde, '2027-01-01');
  assert.equal(r.hasta, '2027-05-21');
  assert.match(r.avisos.join(' '), /1 apuntes de regularización o cierre/);
  assert.deepEqual(r.cuentas.map((c) => c.cuenta), ['7050001', '7050002', '7520001', '7690001']);
});

test('lee el mayor de DELSOL con fechas numéricas y subcuentas con puntos', () => {
  const r = M.leerMayor(DELSOL);
  assert.equal(r.movimientos.length, 4);
  assert.equal(r.movimientos[0].cuenta, '600.0.0.01');
  assert.equal(r.movimientos[0].fecha, '2027-01-10');
  assert.equal(r.movimientos.reduce((s, m) => s + m.debe, 0), 3500.25);  // igual que «Total de cuenta»
  assert.deepEqual(r.avisos, []);
});

test('sin fila de títulos avisa en lugar de inventar', () => {
  const r = M.leerMayor([['hola'], ['adiós']]);
  assert.equal(r.movimientos.length, 0);
  assert.match(r.avisos[0], /Fecha/);
});

test('resumirPorMes guarda solo cuenta, mes, debe y haber (sin conceptos ni terceros)', () => {
  const res = M.resumirPorMes(M.leerMayor(SHINE).movimientos);
  for (const f of res) assert.deepEqual(Object.keys(f).sort(), ['cuenta', 'debe', 'ejercicio', 'haber', 'mes', 'nombre']);
  const ene = res.find((f) => f.mes === 1 && f.cuenta === '7050001');
  assert.equal(ene.haber, 2500.5);
  assert.ok(!JSON.stringify(res).includes('4300001'));
});

test('serieMensual junta los dos programas: ventas, otros ingresos, gastos e impuesto aparte', () => {
  const filas = [...M.resumirPorMes(M.leerMayor(SHINE).movimientos), ...M.resumirPorMes(M.leerMayor(DELSOL).movimientos)];
  const s = M.serieMensual(filas, 2027);
  assert.equal(s.meses[0].ventas, 2500.5);
  assert.equal(s.meses[1].ventas, 1100);                // 800 + 400 − 100 de abono
  assert.equal(s.meses[0].otros_ingresos, 600);
  assert.equal(s.meses[2].otros_ingresos, 12.3);
  assert.equal(s.meses[0].gastos, 2700);
  assert.equal(s.meses[1].gastos, 500.25);
  assert.equal(s.meses[1].impuesto, 300);               // el 630 no suma a gastos
  assert.equal(s.meses[0].diferencia, 400.5);
  assert.equal(s.totales.ventas, 3600.5);
  assert.equal(s.totales.gastos, 3200.25);
  assert.equal(s.meses_con_datos, 4);
  assert.deepEqual(s.por_tipo.map((t) => t.clave), ['ventas', 'otros_explotacion', 'financieros']);
  assert.deepEqual(s.ventas_por_cuenta.map((c) => [c.cuenta, c.importe]), [['7050001', 3300.5], ['7050002', 300]]);
});

test('lectura y html: mejor mes, comparación con el año anterior y gráficas', () => {
  const filas = [
    { ejercicio: 2027, mes: 1, cuenta: '7050001', nombre: 'A', debe: 0, haber: 1000 },
    { ejercicio: 2027, mes: 2, cuenta: '7050001', nombre: 'A', debe: 0, haber: 3000 },
    { ejercicio: 2027, mes: 2, cuenta: '6210001', nombre: 'Alquiler', debe: 3500, haber: 0 },
    { ejercicio: 2026, mes: 1, cuenta: '7050001', nombre: 'A', debe: 0, haber: 1000 },
    { ejercicio: 2026, mes: 2, cuenta: '7050001', nombre: 'A', debe: 0, haber: 1000 },
    { ejercicio: 2026, mes: 3, cuenta: '7050001', nombre: 'A', debe: 0, haber: 9000 }  // marzo no cuenta: aún no hay marzo de 2027
  ];
  assert.deepEqual(M.ejercicios(filas), [2027, 2026]);
  const l = M.lectura(M.serieMensual(filas, 2027), M.serieMensual(filas, 2026)).join(' ');
  assert.match(l, /mejor mes de ventas fue febrero \(3\.000\s€\)/);
  assert.match(l, /más flojo enero/);
  assert.match(l, /los gastos superaron a los ingresos \(febrero\)/);
  assert.match(l, /vendes un 100 % más que en 2026/);
  const h = M.html(filas, 2027);
  assert.match(h, /Ventas por mes · 2027/);
  assert.match(h, /Gastos por mes · 2027/);
  assert.match(h, /Ventas 2026/);
  assert.equal(M.html(filas, 2030), '');
});
