// Pruebas del diagnóstico financiero (rangos, veredictos y resúmenes). Datos ficticios.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../assets/crm/ratios.js');
const D = require('../assets/crm/diagnostico.js');

// Agregados ficticios de una SL con un balance y una cuenta de resultados sencillos.
const G = {
  activo_no_corriente: 32000, existencias: 5000, clientes_comerciales: 11000, deudores: 11500, inversiones_financieras_cp: 0,
  otros_activos_corrientes: 0, tesoreria: 8500, activos_mantenidos_venta: 0, deuda_financiera_cp: 5500, activo_corriente: 25000,
  activo_total: 57000, capital_social: 3000, patrimonio_neto: 20500, pasivo_no_corriente: 20000, proveedores_comerciales: 7000,
  deuda_financiera: 25500, pasivo_corriente: 16500, pasivo_total: 36500, importe_neto_cifra_negocios: 99000, aprovisionamientos: 41000,
  otros_ingresos_explotacion: 1000, gastos_personal: 31600, otros_gastos_explotacion: 8500, amortizaciones: 4000,
  deterioro_enajenaciones_inmovilizado: 0, otros_resultados_explotacion: 0, resultado_explotacion: 14900, ebitda: 18900,
  ingresos_financieros: 100, gastos_financieros: 1500, otros_resultados_financieros: 0, resultado_financiero: -1400,
  resultado_antes_impuestos: 13500, impuesto_beneficios: 3375, resultado_ejercicio: 10125
};

test('diagnóstico: todos los indicadores tienen guía y los que tienen semáforo, acciones de mejora', () => {
  const anterior = { ...G, importe_neto_cifra_negocios: 120000, ebitda: 15000, activo_total: 50000, resultado_explotacion: 20000 };
  const lista = R.calcular(G, { dias: 365, anterior, dias_anterior: 365 });
  for (const r of lista) {
    const g = D.GUIA[r.clave];
    assert.ok(g, `falta la guía de ${r.clave}`);
    if (r.semaforo) {
      assert.notEqual(g.ref, D.SIN_RANGO, `${r.clave} tiene semáforo y no tiene rango`);
      assert.ok(g.bien && g.acciones && g.acciones.length >= 2, `${r.clave} sin lectura o acciones`);
    }
  }
});

test('diagnóstico: el veredicto sigue al semáforo y la frase dice el rango y el valor', () => {
  const liq = (v, s) => D.evaluar({ clave: 'liquidez', nombre: 'Liquidez general', grupo: 'Liquidez', valor: v, unidad: 'x', semaforo: s });
  const e = liq(1.35, 'ambar');
  assert.equal(e.veredicto, 'a vigilar');
  assert.equal(e.frase, 'Lo recomendable: entre 1,5 y 2 (por debajo de 1 hay riesgo de no llegar a los pagos). El tuyo: 1,35 → a vigilar.');
  assert.ok(e.acciones.length);
  assert.equal(e.bien, null);
  const alta = liq(2.6, 'verde');
  assert.equal(alta.veredicto, 'bien');
  assert.match(alta.nota, /dinero ocioso/);
  assert.equal(alta.acciones.length, 0);
  const cobro = D.evaluar({ clave: 'periodo_cobro', nombre: 'Periodo medio de cobro', valor: 75.4, unidad: 'días', semaforo: 'ambar' });
  assert.equal(cobro.frase, 'Lo recomendable: hasta 60 días (plazo máximo legal entre empresas). El tuyo: 75 días → a vigilar.');
  const sin = D.evaluar({ clave: 'margen_bruto', nombre: 'Margen bruto', valor: 0.5859, unidad: '%', semaforo: null });
  assert.equal(sin.veredicto, null);
  assert.match(sin.frase, /depende del sector.*El tuyo: 58,6 %/);
});

test('diagnóstico: los textos de rango coinciden con las fronteras del semáforo', () => {
  // Valores justo en la frontera: el texto dice «a partir de» / «hasta», así que deben salir en verde.
  const v = (cambios) => Object.fromEntries(R.calcular({ ...G, ...cambios }, { dias: 365 }).map((x) => [x.clave, x]));
  assert.equal(v({ activo_corriente: 24750 }).liquidez.semaforo, 'verde');      // 24.750 ÷ 16.500 = 1,5
  assert.equal(v({ activo_corriente: 24700 }).liquidez.semaforo, 'ambar');
  const ms = v({}).margen_ebitda;                                               // 18.900 ÷ 99.000 = 19,1 %
  assert.equal(ms.semaforo, 'verde');
  assert.equal(v({ ebitda: 9900 }).margen_ebitda.semaforo, 'verde');            // justo 10 %
  assert.equal(v({ ebitda: 9800 }).margen_ebitda.semaforo, 'ambar');
});

test('diagnóstico: resúmenes del balance, de la cuenta de resultados y por bloque', () => {
  const lista = R.calcular({ ...G, clientes_comerciales: 30000 }, { dias: 365 });
  const d = D.diagnosticar({ ...G, clientes_comerciales: 30000 }, lista);
  assert.match(d.pyg.frases[0], /De cada 100 € que vendes, 41 € se van en compras/);
  assert.match(d.pyg.frases[1], /te quedan 10 € de beneficio/);
  assert.match(d.balance.frases[1], /36 % con dinero propio, un 35 % con deuda a largo plazo y un 29 % con deuda a corto/);
  assert.ok(d.balance.mejorar.some((e) => e.clave === 'periodo_cobro'));        // 30.000 ÷ (99.000 × 1,21) × 365 = 91 días: rojo
  assert.equal(d.balance.mejorar[0].semaforo, 'rojo');                          // primero lo rojo
  assert.ok(d.pyg.bien.some((e) => e.clave === 'margen_neto'));
  assert.ok(d.bloques.every((b) => b.indicadores.length));
  const txt = D.comoTexto(d);
  assert.match(txt, /✘ Periodo medio de cobro: Lo recomendable: hasta 60 días.*Cómo mejorarlo:/);
  const html = D.htmlResumen(d.balance);
  assert.match(html, /diag-mejorar/);
  assert.ok(!/<script/i.test(D.htmlResumen({ ...d.balance, titulo: '<script>x</script>' })));
  assert.equal(D.resumenPyG({ ...G, importe_neto_cifra_negocios: 0 }, []), null);
});
