/*
 * Libro mayor: ingresos y gastos mes a mes · Negocios con Claridad (Fase 7)
 * ------------------------------------------------------------------------
 * Lógica pura (sin red ni DOM).
 *   leerMayor(filas)        → lee el libro mayor exportado a Excel de Shine o de DELSOL
 *   resumirPorMes(movs)     → por cuenta y mes: debe y haber (sin conceptos ni terceros)
 *   serieMensual(filas)     → ventas, otros ingresos y gastos de cada mes
 *   html(filas, ejercicio)  → gráficas de columnas y tabla, para el CRM y el portal
 *
 * Solo se guarda el total por cuenta y mes: los conceptos, documentos y contrapartidas
 * (nombres de clientes y proveedores) no salen del navegador de la asesora (RGPD).
 *
 * Clasificación del grupo 7 según el cuadro de cuentas del PGC (RD 1514/2007) y del
 * PGC de PYMES (RD 1515/2007). Criterio: ingreso = haber − debe; gasto = debe − haber.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Mayor = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Subgrupos del grupo 7 (PGC, 4.ª parte). El primero que coincida manda.
  const GRUPOS_7 = [
    [/^70/, 'ventas', 'Ventas y prestación de servicios'],          // incluye 706 descuentos, 708 devoluciones y 709 rappels, que restan
    [/^71/, 'existencias', 'Variación de existencias'],
    [/^73/, 'trabajos', 'Trabajos realizados para la empresa'],
    [/^74/, 'subvenciones', 'Subvenciones, donaciones y legados'],
    [/^75/, 'otros_explotacion', 'Otros ingresos de gestión (alquileres, comisiones, servicios diversos…)'],
    [/^76/, 'financieros', 'Ingresos financieros (intereses, dividendos…)'],
    [/^77/, 'inmovilizado', 'Beneficios del inmovilizado e ingresos excepcionales'],
    [/^79/, 'excesos', 'Excesos y aplicaciones de provisiones y deterioros'],
    [/^7/, 'otros', 'Otros ingresos']
  ];
  const tipoIngreso = (cuenta) => { const c = digitos(cuenta); const g = GRUPOS_7.find(([re]) => re.test(c)); return g ? { clave: g[1], nombre: g[2] } : null; };
  const NOMBRE_TIPO = Object.fromEntries(GRUPOS_7.map(([, k, n]) => [k, n]));

  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const digitos = (c) => String(c || '').replace(/\D/g, '');
  const r2 = (v) => Math.round(v * 100) / 100;

  /** "1.234,56", "-1.234,56", "1234.56" o número → número (NaN si no lo es). */
  function importe(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    let s = String(v).trim().replace(/[€\s]/g, '');
    if (s === '') return 0;
    let signo = 1;
    if (/^\(.*\)$/.test(s)) { signo = -1; s = s.slice(1, -1); }
    if (/^-/.test(s)) { signo = -1; s = s.slice(1); }
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^\d+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    const n = Number(s);
    return isFinite(n) ? signo * n : NaN;
  }

  /** Fecha de una celda: "dd/mm/aaaa", número de serie de Excel o Date → "aaaa-mm-dd" (o null). */
  function fecha(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
    if (typeof v === 'number') {
      if (v < 20000 || v > 80000) return null;                          // 1954-2119: fuera de eso no es una fecha
      return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
    }
    const m = String(v).trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (!m) return null;
    const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(Date.UTC(a, Number(m[2]) - 1, Number(m[1])));
    return d.getUTCDate() === Number(m[1]) ? d.toISOString().slice(0, 10) : null;
  }

  /** Cabecera de cuenta: "7050001 NOMBRE" (Shine) o "700.2.2.00 NOMBRE" (DELSOL). */
  function cabeceraCuenta(fila) {
    const celdas = fila.filter((x) => x != null && String(x).trim() !== '');
    if (!celdas.length) return null;
    const m = String(celdas[0]).trim().match(/^(\d{3,}(?:\.\d+)*)\s*(.*)$/);
    if (!m || !/^[67]/.test(m[1])) return null;
    return { cuenta: m[1], nombre: m[2].trim() || m[1] };
  }

  /**
   * filas: matriz de celdas (XLSX.utils.sheet_to_json(hoja, {header: 1, raw: true})).
   * Devuelve { movimientos: [{cuenta, nombre, fecha, debe, haber}], cuentas, desde, hasta, avisos }.
   */
  function leerMayor(filas) {
    const avisos = [];
    let h = -1;
    for (let i = 0; i < Math.min(filas.length, 40); i++) {
      const c = (filas[i] || []).map(norm);
      if (c.includes('fecha') && c.includes('debe') && c.includes('haber')) { h = i; break; }
    }
    if (h < 0) return { movimientos: [], cuentas: [], desde: null, hasta: null, avisos: ['No encuentro la fila de títulos con «Fecha», «Debe» y «Haber». ¿Es un libro mayor exportado a Excel?'] };
    const cab = filas[h].map(norm);
    const iF = cab.indexOf('fecha'), iD = cab.indexOf('debe'), iH = cab.indexOf('haber'), iC = cab.indexOf('concepto');
    const CIERRE = /(regularizacion|cierre)/;                         // el asiento de cierre (31/12) deja las cuentas a cero: no es actividad
    let cierres = 0;
    const movimientos = [];
    const cuentas = new Map();
    let actual = null, raros = 0;
    for (let i = h + 1; i < filas.length; i++) {
      const f = filas[i] || [];
      const dia = fecha(f[iF]);
      if (!dia) {
        const c = cabeceraCuenta(f);
        if (c) { actual = c; cuentas.set(c.cuenta, c.nombre); }
        continue;                                                       // saldos anteriores, totales y títulos: sin fecha
      }
      if (!actual) continue;
      const debe = importe(f[iD]), haber = importe(f[iH]);
      if (isNaN(debe) || isNaN(haber)) { raros++; continue; }
      if (!debe && !haber) continue;
      if (iC >= 0 && dia.slice(5) === '12-31' && CIERRE.test(norm(f[iC]))) { cierres++; continue; }
      movimientos.push({ cuenta: actual.cuenta, nombre: actual.nombre, fecha: dia, debe, haber });
    }
    if (cierres) avisos.push(`${cierres} apuntes de regularización o cierre del ejercicio no se cuentan como ingreso ni gasto.`);
    if (raros) avisos.push(`${raros} apuntes con importes que no entiendo se han dejado fuera.`);
    if (!movimientos.length) avisos.push('No he encontrado apuntes con fecha en cuentas de los grupos 6 o 7.');
    const fechas = movimientos.map((m) => m.fecha).sort();
    return { movimientos, cuentas: [...cuentas].map(([cuenta, nombre]) => ({ cuenta, nombre })), desde: fechas[0] || null, hasta: fechas[fechas.length - 1] || null, avisos };
  }

  /** Total por cuenta y mes: [{ejercicio, mes, cuenta, nombre, debe, haber}]. */
  function resumirPorMes(movimientos) {
    const m = new Map();
    for (const x of movimientos) {
      const ejercicio = Number(x.fecha.slice(0, 4)), mes = Number(x.fecha.slice(5, 7));
      const k = `${ejercicio}|${mes}|${x.cuenta}`;
      const y = m.get(k) || { ejercicio, mes, cuenta: x.cuenta, nombre: x.nombre, debe: 0, haber: 0 };
      y.debe += x.debe; y.haber += x.haber;
      m.set(k, y);
    }
    return [...m.values()].map((y) => ({ ...y, debe: r2(y.debe), haber: r2(y.haber) }))
      .sort((a, b) => a.ejercicio - b.ejercicio || a.mes - b.mes || a.cuenta.localeCompare(b.cuenta));
  }

  /**
   * filas: salida de resumirPorMes (o la tabla guardada). Devuelve, para el ejercicio, 12 meses con
   * ventas (70 neto), otros ingresos (resto del grupo 7), gastos (6 sin el
   * impuesto sobre beneficios) y la diferencia; y los totales por tipo de ingreso y por cuenta de venta.
   */
  function serieMensual(filas, ejercicio) {
    const meses = MESES.map((n, i) => ({ mes: i + 1, nombre: n, ventas: 0, otros_ingresos: 0, gastos: 0, impuesto: 0 }));
    const porTipo = {}, porCuentaVenta = new Map();
    for (const f of filas.filter((x) => Number(x.ejercicio) === Number(ejercicio))) {
      const c = digitos(f.cuenta), m = meses[Number(f.mes) - 1];
      if (!m) continue;
      const debe = Number(f.debe) || 0, haber = Number(f.haber) || 0;
      if (c[0] === '7') {
        const t = tipoIngreso(c), v = haber - debe;
        porTipo[t.clave] = (porTipo[t.clave] || 0) + v;
        if (t.clave === 'ventas') {
          m.ventas += v;
          const x = porCuentaVenta.get(f.cuenta) || { cuenta: f.cuenta, nombre: f.nombre, importe: 0 };
          x.importe += v; porCuentaVenta.set(f.cuenta, x);
        } else m.otros_ingresos += v;                                   // 71 variación de existencias incluida, igual que el 61 en gastos
      } else if (c[0] === '6') {
        if (/^63[0238]/.test(c)) m.impuesto += debe - haber;           // impuesto sobre beneficios: aparte
        else m.gastos += debe - haber;
      }
    }
    meses.forEach((m) => { ['ventas', 'otros_ingresos', 'gastos', 'impuesto'].forEach((k) => { m[k] = r2(m[k]); }); m.diferencia = r2(m.ventas + m.otros_ingresos - m.gastos); });
    const con = meses.filter((m) => m.ventas || m.otros_ingresos || m.gastos);
    const total = (k) => r2(meses.reduce((s, m) => s + m[k], 0));
    return {
      ejercicio: Number(ejercicio), meses, meses_con_datos: con.length,
      totales: { ventas: total('ventas'), otros_ingresos: total('otros_ingresos'), gastos: total('gastos'), diferencia: total('diferencia') },
      por_tipo: Object.entries(porTipo).map(([k, v]) => ({ clave: k, nombre: NOMBRE_TIPO[k], importe: r2(v) })).filter((x) => Math.abs(x.importe) >= 0.5).sort((a, b) => b.importe - a.importe),
      ventas_por_cuenta: [...porCuentaVenta.values()].map((x) => ({ ...x, importe: r2(x.importe) })).sort((a, b) => b.importe - a.importe)
    };
  }

  const ejercicios = (filas) => [...new Set(filas.map((f) => Number(f.ejercicio)))].sort((a, b) => b - a);

  /** Lectura automática: mejor y peor mes de ventas, estacionalidad y meses con pérdidas. */
  function lectura(s, anterior) {
    const conVentas = s.meses.filter((m) => m.ventas || m.gastos);
    if (!conVentas.length) return [];
    const l = [];
    const orden = [...conVentas].sort((a, b) => b.ventas - a.ventas);
    const media = s.totales.ventas / conVentas.length;
    l.push(`Tu mejor mes de ventas fue ${MESES_LARGOS[orden[0].mes - 1]} (${eur(orden[0].ventas)}) y el más flojo ${MESES_LARGOS[orden[orden.length - 1].mes - 1]} (${eur(orden[orden.length - 1].ventas)}). La media es de ${eur(media)} al mes.`);
    const flojos = conVentas.filter((m) => media > 0 && m.ventas < media * 0.7);
    if (flojos.length) l.push(`Meses claramente por debajo de la media: ${flojos.map((m) => MESES_LARGOS[m.mes - 1]).join(', ')}. Conviene preparar una campaña o una oferta antes de esas fechas, y guardar liquidez de los meses fuertes.`);
    const perdidas = conVentas.filter((m) => m.diferencia < 0);
    if (perdidas.length) l.push(`En ${perdidas.length === 1 ? 'un mes' : perdidas.length + ' meses'} los gastos superaron a los ingresos (${perdidas.map((m) => MESES_LARGOS[m.mes - 1]).join(', ')}). Algunos gastos se apuntan de una vez (amortizaciones, seguros anuales, pagas extra), así que mira el año completo antes de alarmarte.`);
    if (anterior) {
      const mismos = conVentas.map((m) => m.mes);
      const a = anterior.meses.filter((m) => mismos.includes(m.mes)).reduce((x, m) => x + m.ventas, 0);
      if (a > 0) {
        const v = s.totales.ventas / a - 1;
        l.push(`Comparando los mismos meses, vendes un ${p100(Math.abs(v))} ${v >= 0 ? 'más' : 'menos'} que en ${anterior.ejercicio}.`);
      }
    }
    return l;
  }

  // ---------------------------------------------------------------------------
  // HTML: columnas por mes (una serie por gráfica, un solo eje), tabla y lectura
  // ---------------------------------------------------------------------------
  const ESC = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function eur(v) { return (Number(v) || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' }); }
  const p100 = (v) => (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %';
  const eurCorto = (v) => (Math.abs(v) >= 1000 ? (v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' mil' : Math.round(v).toLocaleString('es-ES'));

  function columnas(meses, clave, titulo, clase) {
    const max = Math.max(...meses.map((m) => Math.abs(m[clave])), 1);
    const W = 600, H = 190, top = 14, base = 160, ancho = W / 12;
    const barras = meses.map((m, i) => {
      const v = m[clave], alto = Math.max(v ? 2 : 0, Math.round((Math.abs(v) / max) * (base - top)));
      const x = i * ancho + ancho * 0.2, w = ancho * 0.6, y = v >= 0 ? base - alto : base;
      return `<g><title>${ESC(MESES_LARGOS[i])}: ${ESC(eur(v))}</title><rect class="hit" x="${i * ancho}" y="0" width="${ancho}" height="${H}" fill="transparent"></rect>` +
        (!v ? '' : `<path class="col ${clase}${v < 0 ? ' neg' : ''}" d="${v >= 0 ? `M${x},${base} V${y + 4} q0,-4 4,-4 H${x + w - 4} q4,0 4,4 V${base} Z` : `M${x},${base} V${y + alto - 4} q0,4 4,4 H${x + w - 4} q4,0 4,-4 V${base} Z`}"></path>`) +
        (v ? `<text x="${x + w / 2}" y="${v >= 0 ? y - 4 : y + alto + 12}" text-anchor="middle" class="etq">${ESC(eurCorto(v))}</text>` : '') +
        `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" class="mes">${MESES[i]}</text></g>`;
    }).join('');
    return `<figure class="columnas"><figcaption>${ESC(titulo)}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${ESC(titulo)}">` +
      `<line x1="0" x2="${W}" y1="${base}" y2="${base}" class="eje"></line>${barras}</svg></figure>`;
  }

  /** Bloque completo. filas: tabla guardada (o resumirPorMes). */
  function html(filas, ejercicio) {
    const s = serieMensual(filas, ejercicio);
    if (!s.meses_con_datos) return '';
    const ant = serieMensual(filas, ejercicio - 1);
    const anterior = ant.meses_con_datos ? ant : null;
    let h = `<div class="mayor">`;
    h += `<ul class="mayor-lectura">${lectura(s, anterior).map((t) => `<li>${ESC(t)}</li>`).join('')}</ul>`;
    h += '<div class="mayor-graficas">' + columnas(s.meses, 'ventas', `Ventas por mes · ${ejercicio}`, 'c-ventas') + columnas(s.meses, 'gastos', `Gastos por mes · ${ejercicio}`, 'c-gastos') + '</div>';
    h += `<div class="tabla-scroll"><table class="mayor-tabla"><thead><tr><th>Mes</th><th class="num">Ventas</th><th class="num">Otros ingresos</th><th class="num">Gastos</th><th class="num">Diferencia</th>${anterior ? `<th class="num">Ventas ${ejercicio - 1}</th>` : ''}</tr></thead><tbody>` +
      s.meses.map((m, i) => { const vacio = !(m.ventas || m.otros_ingresos || m.gastos); const c = (v) => (vacio ? '—' : eur(v));
        return `<tr><td>${MESES_LARGOS[i]}</td><td class="num">${c(m.ventas)}</td><td class="num">${c(m.otros_ingresos)}</td><td class="num">${c(m.gastos)}</td><td class="num ${m.diferencia < 0 ? 'neg' : ''}">${c(m.diferencia)}</td>${anterior ? `<td class="num">${eur(anterior.meses[i].ventas)}</td>` : ''}</tr>`; }).join('') +
      `<tr class="total"><td>Total</td><td class="num">${eur(s.totales.ventas)}</td><td class="num">${eur(s.totales.otros_ingresos)}</td><td class="num">${eur(s.totales.gastos)}</td><td class="num">${eur(s.totales.diferencia)}</td>${anterior ? `<td class="num">${eur(anterior.totales.ventas)}</td>` : ''}</tr></tbody></table></div>`;
    if (s.por_tipo.length > 1) h += `<p class="meta"><strong>De dónde vienen tus ingresos:</strong> ${s.por_tipo.map((t) => `${ESC(t.nombre)} ${eur(t.importe)}`).join(' · ')}. «Ventas» es solo el grupo 70 (con devoluciones y descuentos restados); el resto del grupo 7 va en «Otros ingresos».</p>`;
    h += '<p class="meta">Diferencia = ventas + otros ingresos − gastos, sin el impuesto sobre beneficios. Sale del libro mayor: si algún gasto se apunta una vez al año (amortizaciones, regularizaciones), cae entero en ese mes.</p>';
    return h + '</div>';
  }

  return { GRUPOS_7, tipoIngreso, importe, fecha, leerMayor, resumirPorMes, serieMensual, ejercicios, lectura, html };
});
