/*
 * Nombre con el que se saluda a un cliente en las felicitaciones.
 * Es la misma regla que usa el servidor (supabase/functions/felicitaciones):
 * tests/funciones.test.mjs comprueba que ambas dan el mismo resultado.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Saludo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'i', 'da', 'di']);
  const capitalizar = (t) => t.toLowerCase().split(/(\s+|-)/).map((p, i) =>
    (i > 0 && MINUSCULAS.has(p)) || !p.trim() || p === '-' ? p : p.charAt(0).toUpperCase() + p.slice(1)).join('');
  function nombreSaludo(cliente) {
    const propio = (cliente.nombre_saludo || '').trim();
    if (propio) return propio;
    const rs = (cliente.razon_social || '').trim();
    if (!rs) return '';
    if (rs.includes(',')) return capitalizar(rs.split(',').slice(1).join(',').trim());
    return capitalizar(rs.split(/\s+/)[0]);
  }
  return { nombreSaludo };
});
