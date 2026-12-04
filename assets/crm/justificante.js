/*
 * Lectura de declaraciones presentadas en la AEAT (PDF) · Negocios con Claridad
 * ------------------------------------------------------------------------------
 * Lógica pura: recibe el texto del PDF (sacado en el navegador con pdf.js, sin IA ni
 * servidores) y busca modelo, ejercicio, periodo, fecha de presentación, resultado e
 * importe. Lo que no encuentra lo deja vacío para que la asesora lo complete: nunca
 * se inventa un dato. El NIF y los nombres no se extraen ni se guardan.
 *
 * Formatos que reconoce (sede electrónica de la AEAT):
 *   «Modelo 303», «Ejercicio 2026», «Período 1T»
 *   «Presentación realizada el: 20-04-2026 a las 10:15:30» o «Fecha de presentación 20/04/2026»
 *   «Número de justificante: 3032612345678» (los 3 primeros dígitos son el modelo)
 *   «Tipo de declaración: I» (I/U/G/M ingreso, D/X/E devolución, C compensación, N/B sin ingreso)
 *   «Importe: 1.234,56», «A ingresar 1.234,56», «Resultado … 1.234,56»
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Justificante = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
  const num = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
  const iso = (d, m, a) => {
    const f = new Date(Date.UTC(Number(a), Number(m) - 1, Number(d)));
    return f.getUTCDate() === Number(d) && f.getUTCMonth() === Number(m) - 1 ? f.toISOString().slice(0, 10) : null;
  };

  // Letra del «Tipo de declaración» de la AEAT → resultado
  const TIPOS = { I: 'ingresar', U: 'ingresar', G: 'ingresar', M: 'ingresar', D: 'devolver', X: 'devolver', E: 'devolver', C: 'compensar', N: 'cero', B: 'cero', V: 'devolver' };

  function leer(texto, modelosValidos) {
    const t = norm(texto);
    const r = { modelo: null, ejercicio: null, periodo: null, fecha_presentacion: null, tipo_resultado: null, importe: null, justificante: null };

    const just = t.match(/(?:numero de justificante|n\.?o? (?:de )?justificante|justificante)\s*:?\s*(\d{13})\b/i);
    if (just) r.justificante = just[1];

    const mod = t.match(/\bmodelo\s*:?\s*(\d{3})\b/i);
    if (mod) r.modelo = mod[1];
    else if (r.justificante) r.modelo = r.justificante.slice(0, 3);
    if (r.modelo && modelosValidos && !modelosValidos.includes(r.modelo)) r.modelo_no_listado = r.modelo;

    const ej = t.match(/\bejercicio\s*(?:fiscal)?\s*:?\s*(20\d\d)\b/i);
    if (ej) r.ejercicio = Number(ej[1]);

    const per = t.match(/\bperiodo\s*:?\s*(0A|[1-4]T|[1-3]P|0[1-9]|1[0-2])\b/i);
    if (per) r.periodo = per[1].toUpperCase();
    else if (/\b(?:declaracion|resumen) anual\b/i.test(t) || /\bperiodo\s*:?\s*anual\b/i.test(t)) r.periodo = '0A';

    const fec = t.match(/presentacion realizada (?:el|en)\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i)
      || t.match(/fecha(?: y hora)? de presentacion\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i)
      || t.match(/presentad[oa] (?:el|con fecha)\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i);
    if (fec) r.fecha_presentacion = iso(fec[1], fec[2], fec[3]);

    const tipo = t.match(/[Tt]ipo de [Dd]eclaracion\s*:?\s*([A-Z])\b/);
    if (tipo && TIPOS[tipo[1]]) r.tipo_resultado = TIPOS[tipo[1]];
    else if (/\ba devolver\b/i.test(t)) r.tipo_resultado = 'devolver';
    else if (/\ba compensar\b/i.test(t)) r.tipo_resultado = 'compensar';
    else if (/\bsin actividad\b|\bresultado cero\b|\bnegativa\b/i.test(t)) r.tipo_resultado = 'cero';
    else if (/\ba ingresar\b/i.test(t)) r.tipo_resultado = 'ingresar';

    const imp = t.match(/\bimporte(?: a (?:ingresar|devolver|compensar))?\s*:?\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})\b/i)
      || t.match(/\ba (?:ingresar|devolver|compensar)\s*:?\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})\b/i)
      || t.match(/\bresultado(?: de (?:la|esta) (?:auto)?liquidacion)?(?: \[?\d{1,3}\]?)?\s*:?\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})\b/i);
    if (imp) r.importe = Math.abs(num(imp[1]));
    if (r.tipo_resultado === 'cero' && r.importe == null) r.importe = 0;

    r.encontrados = ['modelo', 'ejercicio', 'periodo', 'fecha_presentacion', 'tipo_resultado', 'importe'].filter((k) => r[k] != null);
    r.faltan = ['modelo', 'ejercicio', 'periodo', 'fecha_presentacion', 'tipo_resultado', 'importe'].filter((k) => r[k] == null);
    return r;
  }

  const NOMBRES = { modelo: 'modelo', ejercicio: 'ejercicio', periodo: 'periodo', fecha_presentacion: 'fecha de presentación', tipo_resultado: 'resultado', importe: 'importe' };
  function resumen(r) {
    if (!r.encontrados.length) return 'No he podido leer datos de este PDF (puede ser una imagen escaneada). Rellena los campos a mano.';
    let s = `He leído del PDF: ${r.encontrados.map((k) => NOMBRES[k]).join(', ')}.`;
    if (r.faltan.length) s += ` Falta: ${r.faltan.map((k) => NOMBRES[k]).join(', ')}; complétalo a mano.`;
    if (r.modelo_no_listado) s += ` El modelo ${r.modelo_no_listado} no está en la lista: elige «Otro».`;
    return s + ' Revísalo antes de guardar.';
  }

  return { leer, resumen, TIPOS };
});
