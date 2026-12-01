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
    coste_deuda: 0.0588,
    // Cobro y pago con el IVA homogeneizado (CEF p. 382): ventas y compras × 1,21
    periodo_cobro: 33.517,      // 11.000 ÷ (99.000 × 1,21) × 365
    periodo_pago: 42.658,       // 7.000 ÷ (49.500 × 1,21) × 365
    // Indicadores añadidos tras revisar la bibliografía
    gastos_financieros_ventas: 0.0152,   // 1.500 ÷ 99.000
    punto_equilibrio: 75274.1379,        // 44.100 ÷ (1 − 41.000 ÷ 99.000)
    margen_seguridad: 0.2397,
    rotacion_activo: 1.7217,             // 99.000 ÷ 57.500
    apalancamiento_financiero: 2.4808,   // (57.500 ÷ 21.000) × (13.500 ÷ 14.900)
    efecto_fiscal: 0.75,                 // 10.125 ÷ 13.500
    fondo_maniobra_pc: 0.5455,           // 9.000 ÷ 16.500
    nof: 14500,                          // 25.500 − (16.500 − 5.500)
    fm_menos_nof: -5500,
    autonomia: 0.5753,                   // 21.000 ÷ 36.500
    calidad_deuda: 0.4521,               // 16.500 ÷ 36.500
    cobertura_inmovilizado: 1.2813,      // (21.000 + 20.000) ÷ 32.000
    cobertura_intereses: 9.9333,         // 14.900 ÷ 1.500
    periodo_almacen: 44.5122,            // 5.000 ÷ 41.000 × 365
    ciclo_caja: 35.3712,                 // 44,51 + 33,52 − 42,66
    cash_flow: 14125,                    // 10.125 + 4.000
    cash_flow_ventas: 0.1427,
    z_amat: 3.7649                       // −3,9 + 1,28×1,5455 + 6,1×0,3652 + 6,5×0,1761 + 4,8×0,4821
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

test('EBITDA estricto: descuenta ingresos que no son cobros y suma deterioros (CEF p. 213)', () => {
  const extra = [['746', 'Subvenciones traspasadas', -2000], ['7951', 'Exceso de provisiones', -500], ['694', 'Deterioro de créditos comerciales', 300], ['113', 'Reservas (contrapartida)', 2200]];
  const { agregados: g, cuadre } = R.agrupar([...SALDOS, ...extra].map(([c, d, s]) => ({ cuenta: c, descripcion: d, saldo: s })));
  assert.equal(cuadre.cuadra, true);
  assert.equal(g.resultado_explotacion, 14900 + 2000 + 500 - 300);
  assert.equal(g.ebitda, 18900);   // las tres partidas no mueven dinero: el EBITDA no cambia
});

test('saldos medios, flujo de caja libre y apalancamiento operativo con el periodo anterior', () => {
  const { agregados: g } = R.agrupar(SALDOS.map(([c, d, s]) => ({ cuenta: c, descripcion: d, saldo: s })));
  const a = { ...g, importe_neto_cifra_negocios: 90000, resultado_explotacion: 12000, clientes_comerciales: 9000, activo_no_corriente: 30000,
    activo_corriente: 22000, pasivo_corriente: 16000, deuda_financiera_cp: 5000, inversiones_financieras_cp: 0 };
  const v = Object.fromEntries(R.calcular(g, { dias: 365, anterior: a, dias_anterior: 365 }).map((x) => [x.clave, x.valor]));
  assert.equal(v.periodo_cobro, Math.round(((11000 + 9000) / 2 / (99000 * 1.21)) * 365 * 10000) / 10000);
  assert.equal(v.apalancamiento_operativo, Math.round(((14900 - 12000) / 9000) * 10000) / 10000);
  // FCL = 14.900 × (1 − 0,25) + 4.000 − (2.000 + 4.000) − (14.500 − 11.000)
  assert.equal(v.flujo_caja_libre, 14900 * 0.75 + 4000 - 6000 - 3500);
});

test('activos mantenidos para la venta: fuera del test ácido (CEF p. 342)', () => {
  const extra = [['580', 'Inmovilizado mantenido para la venta', 1000], ['113', 'Reservas (contrapartida)', -1000]];
  const { agregados: g } = R.agrupar([...SALDOS, ...extra].map(([c, d, s]) => ({ cuenta: c, descripcion: d, saldo: s })));
  assert.equal(g.activos_mantenidos_venta, 1000);
  const v = Object.fromEntries(R.calcular(g, {}).map((x) => [x.clave, x.valor]));
  assert.equal(v.liquidez, Math.round((26500 / 16500) * 10000) / 10000);
  assert.equal(v.prueba_acida, Math.round((20500 / 16500) * 10000) / 10000);
});

test('todos los indicadores llevan grupo, fórmula, explicación y fuente', () => {
  const { agregados } = R.agrupar(SALDOS.map(([c, d, s]) => ({ cuenta: c, descripcion: d, saldo: s })));
  for (const x of R.calcular(agregados, {})) assert.ok(x.grupo && x.formula && x.explicacion && x.fuente, x.clave);
});

// ---------- Formato de exportación de Shine (datos ficticios con la misma disposición) ----------
const SHINE_SYS = [
  ['Balance de sumas y saldos', null, null, null, null, null, null],
  [null, null, null, '     ________________Datos acumulados__________', null, null, null],
  ['Subcuenta', null, null, '     Debe', '     Haber', '    Deudor', '   Acreedor'],
  [null, null, null, null, null, null, null],
  ['1000001', 'SOCIO FICTICIO', null, null, 10000, null, 10000],
  ['5720001', 'BANCO FICTICIO', null, 60000, 21000, 39000, null],
  ['6290000', 'OTROS SERVICIOS', null, 5000, null, 5000, null],
  ['7050000', 'PRESTACIONES DE SERVICIOS', null, null, 20000, null, 20000],
  ['7520000', 'INGRESOS POR ARRENDAMIENTOS', null, null, 14000, null, 14000],
  [null, null, 'TOTALES:', 65000, 65000, 44000, 44000]
];
const SHINE_PYG = [
  [null, null, null, null, null, 'Periodo:  Ejercicio 2026'],
  [null, null, null, null, null, 'Del 01/01/2026 al 31/12/2026'],
  ['Pérdidas y ganancias PYMES', null],
  ['1. Importe neto de la cifra de negocios', 34000], ['     705 PRESTACIONES DE SERVICIOS', 20000], ['     752 INGRESOS POR ARRENDAMIENTOS', 14000],
  ['', 0], ['5. Otros ingresos de explotación', 0],
  ['7. Otros gastos de explotación', -5000], ['     629 OTROS SERVICIOS', -5000],
  ['A) RESULTADO DE EXPLOTACION', 29000], ['C) RESULTADO ANTES DE IMPUESTOS', 29000], ['D) RESULTADO DEL EJERCICIO', 29000]
];

test('Shine: sumas y saldos con columnas Deudor/Acreedor y descripción sin título', () => {
  const { cuentas, metodo } = R.leerSumasYSaldos(SHINE_SYS);
  assert.equal(metodo, 'saldo_deudor_acreedor');
  assert.equal(cuentas.length, 5);
  assert.equal(cuentas.find((c) => c.cuenta === '5720001').descripcion, 'BANCO FICTICIO');
  assert.equal(cuentas.find((c) => c.cuenta === '7520000').saldo, -14000);
  assert.equal(R.agrupar(cuentas).cuadre.cuadra, true);
});

test('Shine: la PyG trae las fechas y clasifica los arrendamientos como cifra de negocios', () => {
  const pyg = R.leerPyG(SHINE_PYG);
  assert.equal(pyg.desde, '2026-01-01');
  assert.equal(pyg.hasta, '2026-12-31');
  assert.equal(pyg.resultado_ejercicio, 29000);
  assert.deepEqual(pyg.asignacion, { 705: 1, 752: 1, 629: 7 });
  const { cuentas } = R.leerSumasYSaldos(SHINE_SYS);
  assert.deepEqual(R.compararConPyG(cuentas, pyg), []);
  const sinPyg = R.agrupar(cuentas).agregados, conPyg = R.agrupar(cuentas, { asignacion: pyg.asignacion }).agregados;
  assert.equal(sinPyg.importe_neto_cifra_negocios, 20000);      // PGC por defecto: 752 es «otros ingresos»
  assert.equal(conPyg.importe_neto_cifra_negocios, 34000);      // como en Shine
  assert.equal(conPyg.resultado_ejercicio, pyg.resultado_ejercicio);
});

test('Shine: avisa si la PyG y las sumas y saldos no son del mismo momento', () => {
  const pyg = R.leerPyG(SHINE_PYG.map((f) => (String(f[0]).includes('705') ? [f[0], 20500] : f)));
  const { cuentas } = R.leerSumasYSaldos(SHINE_SYS);
  assert.deepEqual(R.compararConPyG(cuentas, pyg), [{ cuenta: '705', sumas_y_saldos: 20000, pyg: 20500, diferencia: -500 }]);
});

// ---------- Formato de exportación de DELSOL (ContaSol), datos ficticios ----------
const DELSOL = (ajuste = 0) => [
  ['Usuario: [Supervisor]', null], ['Balance de sumas y saldos', null], ['Ejercicio: 2026, Periodo: Apertura-Cierre, (Euros)', null],
  [null, null, null, 'Sumas del periodo (Ape-Cie)', null, 'Sumas desde el inicio', null],
  ['Cuenta', 'Descripción', 'Debe', 'Haber', 'Debe', 'Haber', 'Saldo'],
  ['100.0.0.00', 'CAPITAL SOCIAL', 0, 3000, 0, 3000, -3000],
  ['430.0.0.01', 'CLIENTE FICTICIO', 1210, 0, 1210, 0, 1210],
  ['477.0.0.00', 'I.V.A. REPERCUTIDO', 0, 210, 0, 210, -210],
  ['572.0.0.09', 'BANCO FICTICIO', 3000 + ajuste, 0, 3000 + ajuste, 0, 3000 + ajuste],
  ['700.0.0.00', null, 0, 1000, 0, 1000, -1000],
  [null, 'Total balance', 4210 + ajuste, 4210, 4210 + ajuste, 4210, ajuste]
];

test('DELSOL: cuentas con puntos (100.0.0.00), dos pares Debe/Haber y Saldo', () => {
  const { cuentas, metodo } = R.leerSumasYSaldos(DELSOL());
  assert.equal(metodo, 'saldo');
  assert.deepEqual(cuentas.map((c) => c.cuenta), ['1000000', '4300001', '4770000', '5720009', '7000000']);
  const { cuadre, agregados } = R.agrupar(cuentas);
  assert.equal(cuadre.cuadra, true);
  assert.equal(agregados.importe_neto_cifra_negocios, 1000);
  assert.equal(agregados.tesoreria, 3000);
});

test('DELSOL: si el propio archivo no cuadra, no se calcula', () => {
  const { cuentas } = R.leerSumasYSaldos(DELSOL(500));
  const { cuadre } = R.agrupar(cuentas);
  assert.equal(cuadre.cuadra, false);
  assert.equal(cuadre.suma_debe - cuadre.suma_haber, 500);
});
