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
  // Declaraciones anuales (periodo 0A) e informativas (sin cuota que pagar: resultado cero).
  const ANUALES = ['100', '200', '390', '347', '190', '180', '184', '232', '714', '720'];
  const INFORMATIVOS = ['390', '347', '190', '180', '349', '184', '232', '720', '036', '037'];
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

    const ej = t.match(/\bejercicio(?: fiscal)?[\s.:]*(20\d\d)\b/i);
    if (ej) r.ejercicio = Number(ej[1]);

    // «Período ..... 2T»; en el 115 la casilla va tras «Devengo (2)».
    const per = t.match(/\bperiodo[\s.:]*(?:devengo \(\d\)\s*)?(0A|[1-4]T|[1-3]P|0[1-9]|1[0-2])\b/i);
    if (per) r.periodo = per[1].toUpperCase();
    else if (/\b(?:declaracion|resumen) anual\b/i.test(t) || /\bperiodo\s*:?\s*anual\b/i.test(t)) r.periodo = '0A';

    const fec = t.match(/presentacion realizada (?:el|en)\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i)
      || t.match(/fecha(?: y hora)? de presentacion\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i)
      || t.match(/presentad[oa] (?:el|con fecha)\s*:?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/i);
    if (fec) r.fecha_presentacion = iso(fec[1], fec[2], fec[3]);

    // 1) La primera hoja de la AEAT lo dice en mayúsculas: «DOMICILIACIÓN DEL IMPORTE A INGRESAR»,
    //    «NEGATIVA/SIN ACTIVIDAD/RESULTADO CERO», «DEVOLUCIÓN», «A COMPENSAR»…
    const hoja1 = t.split(/La autenticidad de este documento/i)[0];
    const cab = hoja1.length < t.length ? hoja1 : '';
    // 2) La letra tras «Importe» (I, U, G, N, D…) y el importe de esa casilla.
    const letra = [...t.matchAll(/\b[Ii]mporte(?: del ingreso| de la devolucion| a devolver)?(?: \(casilla \d+ \))?[\s.:]*(?:\d{2,3} )?\b([IUGMDXECNBV])\b\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})/g)][0] || null;
    const tipo = t.match(/[Tt]ipo de [Dd]eclaracion\s*:?\s*([A-Z])\b/);
    if (/NEGATIVA|SIN ACTIVIDAD|RESULTADO CERO/.test(cab)) r.tipo_resultado = 'cero';
    else if (/DEVOLUCION/.test(cab)) r.tipo_resultado = 'devolver';
    else if (/COMPENSA/.test(cab)) r.tipo_resultado = 'compensar';
    else if (/A INGRESAR|INGRESO|DOMICILIACION|RECONOCIMIENTO DE DEUDA|APLAZAMIENTO/.test(cab)) r.tipo_resultado = 'ingresar';
    else if (tipo && TIPOS[tipo[1]]) r.tipo_resultado = TIPOS[tipo[1]];
    else if (letra && letra[2] && TIPOS[letra[1]]) r.tipo_resultado = TIPOS[letra[1]];
    else if (/\ba devolver\b/i.test(t)) r.tipo_resultado = 'devolver';
    else if (/\ba compensar\b/i.test(t)) r.tipo_resultado = 'compensar';
    else if (/\bsin actividad\b|\bresultado cero\b/i.test(t)) r.tipo_resultado = 'cero';
    else if (/\ba ingresar\b/i.test(t)) r.tipo_resultado = 'ingresar';

    // 303: lo que queda a favor para trimestres siguientes = casilla 72 (generado en este periodo)
    // + casilla 87 (cuotas pendientes de periodos anteriores). Si el resultado es cero o a
    // compensar y hay saldo a favor, se muestra «a compensar» con ese importe.
    if (r.modelo === '303' && (r.tipo_resultado === 'cero' || r.tipo_resultado === 'compensar' || r.tipo_resultado == null)) {
      const AMT = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})';
      const c72 = t.match(new RegExp('importe a compensar 72 (?:C )?' + AMT));
      const c87 = t.match(new RegExp('periodos posteriores \\(110 - 78\\)[ .]*87 ' + AMT));
      const favor = (c72 ? num(c72[1]) : 0) + (c87 ? num(c87[1]) : 0);
      if (favor > 0) { r.tipo_resultado = 'compensar'; r.importe = Math.round(favor * 100) / 100; r.saldo_a_favor = true; }
    }
    if (ANUALES.includes(r.modelo)) r.periodo = '0A';
    if (INFORMATIVOS.includes(r.modelo)) { r.tipo_resultado = 'cero'; r.informativo = true; }
    if (r.saldo_a_favor) { /* importe ya calculado */ }
    else if (r.tipo_resultado === 'cero') r.importe = 0;
    else if (letra && letra[2]) r.importe = Math.abs(num(letra[2]));
    else {
      const imp = t.match(/\bimporte(?: a (?:ingresar|devolver|compensar))?\s*:?\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})\b/i)
        || t.match(/\ba (?:ingresar|devolver|compensar)\s*:?\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})\b/i)
        || t.match(/\bresultado(?: de (?:la|esta) (?:auto)?liquidacion)?(?: \[?\d{1,3}\]?)?\s*:?\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})\b/i);
      if (imp) r.importe = Math.abs(num(imp[1]));
    }

    r.encontrados = ['modelo', 'ejercicio', 'periodo', 'fecha_presentacion', 'tipo_resultado', 'importe'].filter((k) => r[k] != null);
    r.faltan = ['modelo', 'ejercicio', 'periodo', 'fecha_presentacion', 'tipo_resultado', 'importe'].filter((k) => r[k] == null);
    return r;
  }

  const NOMBRES = { modelo: 'modelo', ejercicio: 'ejercicio', periodo: 'periodo', fecha_presentacion: 'fecha de presentación', tipo_resultado: 'resultado', importe: 'importe' };
  function resumen(r) {
    if (!r.encontrados.length) return 'No he podido leer datos de este PDF (puede ser una imagen escaneada). Rellena los campos a mano.';
    let s = `He leído del PDF: ${r.encontrados.map((k) => NOMBRES[k]).join(', ')}.`;
    if (r.faltan.length) s += ` Falta: ${r.faltan.map((k) => NOMBRES[k]).join(', ')}; complétalo a mano.`;
    if (r.saldo_a_favor) s += ' Queda saldo a favor para compensar en los próximos trimestres (casillas 72 y 87).';
    if (r.informativo) s += ' Es una declaración informativa: no tiene resultado a pagar.';
    if (r.modelo_no_listado) s += ` El modelo ${r.modelo_no_listado} no está en la lista: elige «Otro».`;
    return s + ' Revísalo antes de guardar.';
  }

  /**
   * En los PDF de la AEAT los importes y casillas están escritos aparte de sus títulos.
   * Se rehacen las líneas por su posición en la página (misma altura, de izquierda a
   * derecha) para que «Ejercicio ...... 2026» quede junto. paginas: [[{str, transform}]].
   */
  function textoPorLineas(paginas) {
    return paginas.map((items) => {
      const filas = [];
      items.filter((x) => x.str && x.str.trim()).forEach((x) => {
        const y = x.transform[5], xx = x.transform[4];
        let f = filas.find((r) => Math.abs(r.y - y) <= 3);
        if (!f) filas.push(f = { y, items: [] });
        f.items.push({ x: xx, s: x.str });
      });
      return filas.sort((a, b) => b.y - a.y).map((f) => f.items.sort((a, b) => a.x - b.x).map((i) => i.s.trim()).join(' ')).join('\n');
    }).join('\n');
  }

  return { leer, resumen, textoPorLineas, TIPOS };
});
