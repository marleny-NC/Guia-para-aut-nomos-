// Pruebas del motor de ratios con un balance ficticio calculado a mano.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../assets/crm/ratios.js');

// Sumas y saldos de una SL ficticia (ejercicio completo, sin regularizar).
// saldo = debe − haber. Cálculo a mano en los comentarios.
const SALDOS = [
  ['100', 'Capital social', -3000], ['113', 'Reservas voluntarias', -7875],
  ['170', 'Deudas a l/p con entidades de crédito', -20000],
  ['211', 'Construcciones', 40000], ['281', 'Amortización acumulada inmovilizado material', -8000],
  ['300', 'Mercaderías', 5000],
  ['4000001', 'Proveedor A', -6000], ['4100001', 'Acreedor B', -1000],
  ['4300001', 'Cliente A', 8000], ['4300002', 'Cliente B', 4000], ['490', 'Deterioro créditos comerciales', -1000],
  ['4700', 'HP deudora por IVA', 500], ['4750', 'HP acreedora', -1500], ['476', 'Organismos SS acreedores', -500],
  ['520', 'Deudas a c/p con entidades de crédito', -5000], ['551', 'Cuenta corriente con socios', -2000],
  ['5720001', 'Banco A', 9000], ['5720002', 'Banco B (descubierto)', -500],
  ['700', 'Ventas de mercaderías', -100000], ['706', 'Descuentos sobre ventas por pronto pago', 1000],
  ['600', 'Compras de mercaderías', 40000], ['610', 'Variación de existencias', 1000],
  ['621', 'Arrendamientos', 6000], ['628', 'Suministros', 2000], ['631', 'Otros tributos', 500],
  ['640', 'Sueldos y salarios', 24000], ['642', 'Seguridad Social a cargo de la empresa', 7600],
  ['681', 'Amortización inmovilizado material', 4000], ['662', 'Intereses de deudas', 1500],
  ['769', 'Otros ingresos financieros', -100], ['752', 'Ingresos por arrendamientos', -1000],
  ['630', 'Impuesto corriente', 3375]
];
const es = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, useGrouping: 'always' });

// Exportación con títulos, totales de grupo y números en formato español (texto).
function exportacion() {
  return [
    ['Negocios de prueba SL'], ['Sumas y saldos 01/01/2025 - 31/12/2025'], [],
    ['Cuenta', 'Descripción', 'Debe', 'Haber', 'Saldo'],
    ['43', 'Clientes (total subgrupo)', es(12000), es(0), es(12000)],
    ['572', 'Bancos (total)', es(9000), es(500), es(8500)],
    ...SALDOS.map(([c, d, s]) => [c, d, es(Math.max(s, 0)), es(Math.max(-s, 0)), es(s)]),
    ['Total', '', '', '', '']
  ];
}

test('lee la exportación, descarta totales de grupo y respeta los signos', () => {
  const { cuentas, avisos, metodo } = R.leerSumasYSaldos(exportacion());
  assert.equal(metodo, 'saldo');
  assert.equal(cuentas.length, SALDOS.length);
  assert.ok(!cuentas.some((c) => c.cuenta === '43' || c.cuenta === '572'));
  assert.equal(cuentas.find((c) => c.cuenta === '700').saldo, -100000);
  assert.ok(avisos.some((a) => /2 líneas eran totales/.test(a)));
});

test('agrupa según el PGC y el balance cuadra', () => {
  const { cuentas } = R.leerSumasYSaldos(exportacion());
  const { agregados: g, cuadre, sin_clasificar } = R.agrupar(cuentas);
  assert.equal(cuadre.cuadra, true);
  assert.equal(cuadre.diferencia_balance, 0);
  assert.deepEqual(sin_clasificar, []);
  // PyG
  assert.equal(g.importe_neto_cifra_negocios, 99000);   // 100.000 − 1.000
  assert.equal(g.aprovisionamientos, 41000);            // 40.000 + 1.000
  assert.equal(g.otros_ingresos_explotacion, 1000);
  assert.equal(g.gastos_personal, 31600);
  assert.equal(g.otros_gastos_explotacion, 8500);       // 6.000 + 2.000 + 500
  assert.equal(g.amortizaciones, 4000);
  assert.equal(g.resultado_explotacion, 14900);         // 99.000 − 41.000 + 1.000 − 31.600 − 8.500 − 4.000
  assert.equal(g.ebitda, 18900);
  assert.equal(g.resultado_financiero, -1400);
  assert.equal(g.resultado_antes_impuestos, 13500);
  assert.equal(g.impuesto_beneficios, 3375);
  assert.equal(g.resultado_ejercicio, 10125);
  // Balance
  assert.equal(g.activo_no_corriente, 32000);
  assert.equal(g.clientes_comerciales, 11000);          // 12.000 − 1.000 de deterioro
  assert.equal(g.tesoreria, 9000);                      // el descubierto va al pasivo
  assert.equal(g.activo_corriente, 25500);
  assert.equal(g.activo_total, 57500);
  assert.equal(g.patrimonio_neto, 21000);               // 3.000 + 7.875 + 10.125
  assert.equal(g.capital_social, 3000);
  assert.equal(g.pasivo_corriente, 16500);              // 7.000 + 4.000 + 5.500
  assert.equal(g.deuda_financiera, 25500);              // 20.000 + 5.000 + 500
  assert.equal(g.proveedores_comerciales, 7000);
});

test('ratios coinciden con el cálculo a mano', () => {
  const { cuentas } = R.leerSumasYSaldos(exportacion());
  const { agregados } = R.agrupar(cuentas);
  const v = Object.fromEntries(R.calcular(agregados, { dias: 365, forma_juridica: 'sl' }).map((x) => [x.clave, x]));
  const esperado = {
    margen_bruto: 0.5859, margen_ebitda: 0.1909, margen_explotacion: 0.1505, margen_neto: 0.1023,
    roa: 0.2591, roe: 0.4821, liquidez: 1.5455, prueba_acida: 1.2424, disponibilidad: 0.5455,
    fondo_maniobra: 9000, endeudamiento: 0.6348, solvencia: 1.5753, deuda_neta_ebitda: 0.873,
    coste_deuda: 0.0588, periodo_cobro: 40.5556, periodo_pago: 51.6162
  };
  for (const [k, e] of Object.entries(esperado)) assert.equal(v[k].valor, e, k);
  assert.equal(v.endeudamiento.semaforo, 'ambar');
  assert.equal(v.liquidez.semaforo, 'verde');
  assert.ok(Object.values(v).every((x) => x.formula && x.fuente && x.explicacion));
});

test('no cuadra si falta una cuenta', () => {
  const { cuentas } = R.leerSumasYSaldos(exportacion());
  const { cuadre } = R.agrupar(cuentas.filter((c) => c.cuenta !== '300'));
  assert.equal(cuadre.cuadra, false);
  assert.equal(cuadre.diferencia_balance, -5000);
});

test('columna única de saldo con el acreedor en positivo: lo detecta e invierte', () => {
  const filas = [['Cuenta', 'Saldo'], ...SALDOS.map(([c, , s]) => [c, -s])];
  const { cuentas, avisos } = R.leerSumasYSaldos(filas);
  assert.equal(cuentas.find((c) => c.cuenta === '700').saldo, -100000);
  assert.equal(R.agrupar(cuentas).cuadre.cuadra, true);
  assert.ok(avisos.some((a) => /deducido el signo/.test(a)));
});

test('saldo deudor y saldo acreedor en columnas separadas', () => {
  const filas = [['Código', 'Título', 'Saldo deudor', 'Saldo acreedor'], ...SALDOS.map(([c, d, s]) => [Number(c), d, s > 0 ? s : 0, s < 0 ? -s : 0])];
  const { cuentas, metodo } = R.leerSumasYSaldos(filas);
  assert.equal(metodo, 'saldo_deudor_acreedor');
  assert.equal(R.agrupar(cuentas).agregados.resultado_ejercicio, 10125);
});

test('importes en formatos habituales', () => {
  const { importe } = R._util;
  assert.equal(importe('1.234,56'), 1234.56);
  assert.equal(importe('-1.234,56'), -1234.56);
  assert.equal(importe('(1.234,56)'), -1234.56);
  assert.equal(importe('1234,5'), 1234.5);
  assert.equal(importe('1,234.56'), 1234.56);
  assert.equal(importe('1234.56'), 1234.56);
  assert.equal(importe(''), 0);
  assert.equal(importe(' 12 €'), 12);
});

test('cuentas que dependen del saldo y del titular (autónomos)', () => {
  const { partidaDe } = R._util;
  assert.equal(partidaDe('5720001', 100), 'tesoreria');
  assert.equal(partidaDe('5720001', -100), 'pc_fin');
  assert.equal(partidaDe('551', 100), 'deudores_otros');
  assert.equal(partidaDe('551', -100), 'pc_otros');
  assert.equal(partidaDe('550', -100), 'pn_otros');
  assert.equal(partidaDe('407', 100), 'existencias');
  assert.equal(partidaDe('4380001', -100), 'pc_otros');
  assert.equal(partidaDe('7954', -100), 'otros_gastos_expl');
});

test('trimestre: rentabilidades anualizadas y comparativa con el periodo anterior', () => {
  const { cuentas } = R.leerSumasYSaldos(exportacion());
  const { agregados } = R.agrupar(cuentas);
  const anterior = { ...agregados, importe_neto_cifra_negocios: 90000, ebitda: 15000, activo_total: 50000 };
  const lista = R.calcular(agregados, { dias: 365, anterior, dias_anterior: 365 });
  const v = Object.fromEntries(lista.map((x) => [x.clave, x]));
  assert.equal(v.crecimiento_ventas.valor, 0.1);       // 99.000 ÷ 90.000 − 1
  assert.equal(v.crecimiento_ebitda.valor, 0.26);      // 18.900 ÷ 15.000 − 1
  assert.equal(v.crecimiento_activo.valor, 0.15);
  assert.equal(v.roa.anterior, 0.298);                 // 14.900 ÷ 50.000
  const trimestre = R.calcular(agregados, { dias: 91 });
  const roaT = trimestre.find((x) => x.clave === 'roa');
  assert.match(roaT.nombre, /anualizada/);
  assert.equal(roaT.valor, Math.round((14900 / 57500) * (365 / 91) * 10000) / 10000);
  // Periodos de distinta duración: no se comparan
  assert.ok(!R.calcular(agregados, { dias: 91, anterior, dias_anterior: 365 }).some((x) => x.clave === 'crecimiento_ventas'));
});

test('alerta de causa de disolución (LSC art. 363) solo en sociedades limitadas', () => {
  const g = { capital_social: 3000, patrimonio_neto: 1400, tesoreria: 100 };
  assert.equal(R.alertasLegales(g, 'sl')[0].titulo, 'Posible causa de disolución');
  assert.equal(R.alertasLegales({ ...g, patrimonio_neto: 1600 }, 'sl').length, 0);
  assert.equal(R.alertasLegales(g, 'autonomo').length, 0);
});

test('sin balance (solo cuenta de resultados): solo márgenes', () => {
  const pyg = SALDOS.filter(([c]) => /^[67]/.test(c)).map(([c, d, s]) => ({ cuenta: c, descripcion: d, saldo: s }));
  const r = R.agrupar(pyg);
  assert.equal(r.tiene_balance, false);
  const claves = R.calcular(r.agregados, { tiene_balance: false }).map((x) => x.clave);
  assert.ok(claves.includes('margen_neto'));
  assert.ok(!claves.includes('liquidez'));
});
