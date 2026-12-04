// Gráficos compartidos (dona, barra al 100 %, salud de indicadores) y su traducción.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const G = require('../assets/marca/graficos.js');
const M = require('../assets/crm/mayor.js');
const I = require('../assets/portal/idioma.js');

test('dona: un trozo por valor positivo, ayuda escapada y nada si no hay total', () => {
  const h = G.dona([{ nombre: 'Alquiler <b>', valor: 300 }, { nombre: 'Luz', valor: 100 }, { nombre: 'Cero', valor: 0 }], { titulo: 'En qué se va tu dinero' });
  assert.equal((h.match(/class="seg"/g) || []).length, 2);
  assert.match(h, /data-tip-t="Alquiler &lt;b&gt;"/);
  assert.match(h, /75 %/);
  assert.equal(G.dona([{ nombre: 'x', valor: 0 }]), '');
});

test('pila y salud', () => {
  const p = G.pila([{ nombre: 'Compras', valor: 40 }, { nombre: 'Beneficio', valor: 60 }], { unidad: '€' });
  assert.match(p, /width:40\.00%/);
  assert.match(p, /60 €/);
  const s = G.salud([{ valor: 1, semaforo: 'verde' }, { valor: 2, semaforo: 'rojo' }, { valor: 3, semaforo: null }, { valor: null }]);
  assert.match(s, /1\/3/);
  assert.match(s, /1 de 3 indicadores/);
});

test('libro mayor: ayudas por mes con media y año anterior, y vista rápida', () => {
  global.Graficos = G;
  const filas = [
    { ejercicio: 2027, mes: 1, cuenta: '7050001', nombre: 'A', debe: 0, haber: 1000 },
    { ejercicio: 2027, mes: 2, cuenta: '7050001', nombre: 'A', debe: 0, haber: 3000 },
    { ejercicio: 2027, mes: 2, cuenta: '6210001', nombre: 'Alquiler', debe: 500, haber: 0 },
    { ejercicio: 2026, mes: 2, cuenta: '7050001', nombre: 'A', debe: 0, haber: 2000 }
  ];
  const h = M.html(filas, 2027);
  assert.match(h, /data-tip-t="febrero 2027"/);
  assert.match(h, /Mismo mes de 2026: 2\.000\s€ \(\+50 %\)/);
  assert.match(h, /Resultado de cada mes · 2027/);
  assert.match(M.vistazo(filas), /Ventas por mes · 2027/);
  assert.equal(M.vistazo([]), '');
});

test('textos nuevos de los gráficos en inglés', () => {
  assert.equal(I.tr('Salud de tus indicadores'), 'Health of your indicators');
  assert.equal(I.tr('Mismo mes de 2025: 28.800 € (+8,3 %)'), 'Same month in 2025: €28,800 (+8.3%)');
  assert.equal(I.tr('+28,5 % frente a la media del año (24.289 €)'), "+28.5% vs the year's average (€24,289)");
  assert.equal(I.tr('media 24,3 mil'), 'average 24.3k');
  assert.equal(I.tr('junio 2026'), 'June 2026');
});

test('indicadores: escala de colores, marcador del bloque y sus textos en inglés', () => {
  globalThis.Graficos = G;
  const D = require('../assets/crm/diagnostico.js');
  const e = D.evaluar({ clave: 'liquidez', nombre: 'Liquidez general', grupo: 'Liquidez', valor: 1.2, unidad: 'x', semaforo: 'ambar' });
  const m = D.medidor(e);
  assert.match(m, /class="z-rojo" style="width:50\.0%"/);
  assert.match(m, /m-ambar/);
  assert.match(m, /Zona ámbar: de 1,00 a 1,50/);
  assert.equal(D.medidor({ ...e, clave: 'sin_rango' }), '');
  const inv = D.medidor(D.evaluar({ clave: 'endeudamiento', nombre: 'Endeudamiento', grupo: 'x', valor: 0.5, unidad: '%', semaforo: 'verde' }));
  assert.match(inv, /^<div class="medidor"[^>]*>.*<span class="z-verde"/);
  const h = D.htmlResumen({ titulo: 'T', frases: [], bien: [], mejorar: [e] });
  assert.match(h, /class="marcador"/);
  assert.match(h, /<details class="diag-detalle">|class="ind ind-ambar"/);
  assert.match(h, /Lo recomendable:/);
  delete globalThis.Graficos;
  assert.equal(I.tr('Zona ámbar: de 1,00 a 1,50'), 'Amber zone: 1.00 to 1.50');
  assert.equal(I.tr('Zona roja: menos de 0 %'), 'Red zone: below 0%');
  assert.equal(I.tr('A vigilar: 2 de 5'), 'To watch: 2 of 5');
});
