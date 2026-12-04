// Traducción al inglés del portal (diccionario fijo, sin servicios externos).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const I = require('../assets/portal/idioma.js');

test('idioma: textos fijos, números y frases con datos', () => {
  assert.equal(I.tr('Mis impuestos'), 'My taxes');
  assert.equal(I.tr('  Mis impuestos '), 'My taxes');
  assert.equal(I.num('1.250,50 €'), '€1,250.50');
  assert.equal(I.num('7,8 %'), '7.8%');
  assert.equal(I.tr('Vence el 14/12/2026'), 'Due on 14/12/2026');
  assert.equal(I.tr('· A ingresar 1.250,00 €'), '· To pay €1,250.00');
  assert.equal(I.tr('Lo recomendable: a partir del 10 %. El tuyo: 16,7 % → bien.'), 'Recommended: from 10% upwards. Yours: 16.7% → good.');
  assert.equal(I.tr('Justificante de pago · modelo 303 · 2T 2025 · 18/07/2025'), 'Payment receipt · Form 303 · Q2 2025 · 18/07/2025');
  assert.equal(I.tr('¿Borrar el modelo 303 2T 2026 que subiste?'), 'Delete form 303 Q2 2026 that you uploaded?');
  assert.equal(I.tr('Compras de mercaderías: 45.600 € · 42 % de las ventas'), 'Purchases of goods: €45,600 · 42% of sales');
});

test('idioma: lo que no es texto del portal se queda igual', () => {
  assert.equal(I.tr('Nuevo plazo para el modelo 303'), null);       // título de una noticia oficial
  assert.equal(I.tr('Laura Pérez Gil'), null);
  assert.equal(I.tr('2026'), null);
});
