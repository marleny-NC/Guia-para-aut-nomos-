/*
 * Ventas por producto y gastos por partida · Negocios con Claridad (Fase 7)
 * ------------------------------------------------------------------------
 * Lógica pura (sin red ni DOM). Parte de las cuentas de sumas y saldos guardadas
 * (grupos 6 y 7 del PGC) y devuelve:
 *   · ventas por subcuenta del 70 (cada producto o servicio, como lo desglose el
 *     cliente: 705.1, 705.2…), su peso y su evolución; y el margen si los costes
 *     están desglosados con el mismo número en el 60;
 *   · gastos por partida del PGC (subgrupo de 3 cifras), en euros y en % de las
 *     ventas, con su detalle por subcuenta y acciones para reducir los más altos;
 *   · ideas para aumentar ingresos.
 * Fuente de los nombres: PGC (RD 1514/2007) y PGC de PYMES (RD 1515/2007), cuadro de cuentas.
 * Criterio de signos: saldo = debe − haber (gasto positivo, ingreso negativo).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Desglose = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Partidas de gasto: subgrupo de 3 cifras → nombre (PGC) y acciones para reducirlas.
  const PARTIDAS = {
    '600': ['Compras de mercaderías', ['Pide presupuesto a otro proveedor al menos una vez al año.', 'Negocia descuento por volumen o por pronto pago.', 'Revisa las mermas y el material que caduca o no se vende.']],
    '601': ['Compras de materias primas', ['Compara proveedores y agrupa pedidos.', 'Negocia precio por volumen anual.', 'Controla el desperdicio en producción.']],
    '602': ['Compras de otros aprovisionamientos', ['Centraliza las compras pequeñas en un solo proveedor.', 'Revisa qué consumibles se pueden reducir.']],
    '607': ['Trabajos de otras empresas (subcontratas)', ['Compara si te sale más barato hacerlo con tu equipo.', 'Pide varias ofertas antes de cada encargo grande.']],
    '61': ['Variación de existencias', []],
    '621': ['Alquileres', ['Renegocia el alquiler al renovar o pide una bonificación por permanencia.', 'Valora si necesitas todo el espacio o puedes compartirlo.']],
    '622': ['Reparaciones y conservación', ['Haz mantenimiento preventivo: sale más barato que reparar.', 'Contrata un mantenimiento anual con precio cerrado.']],
    '623': ['Servicios de profesionales independientes', ['Revisa qué servicios externos podrías agrupar o internalizar.', 'Pide presupuesto cerrado en lugar de por horas.']],
    '624': ['Transportes', ['Agrupa los envíos y negocia tarifa anual con una sola empresa.', 'Repercute el coste del envío en el precio o pon un pedido mínimo.']],
    '625': ['Seguros', ['Pide a tu corredor una revisión anual de las pólizas: a veces hay coberturas duplicadas.', 'Compara con otra aseguradora antes de renovar.']],
    '626': ['Comisiones bancarias', ['Pide al banco que te quite comisiones de mantenimiento y transferencias.', 'Compara con un banco o cuenta para empresas sin comisiones.', 'Revisa la comisión del TPV si cobras con tarjeta.']],
    '627': ['Publicidad y relaciones públicas', ['Mide qué canal te trae clientes y quita el resto.', 'Prioriza lo que funciona: recomendaciones, Google Business, redes con resultados.']],
    '628': ['Suministros (luz, agua, teléfono…)', ['Revisa la potencia contratada y la tarifa de la luz.', 'Compara tarifas de teléfono e internet: suelen bajar cada año.', 'Valora placas solares si el local es propio.']],
    '629': ['Otros servicios', ['Revisa las suscripciones y programas que pagas cada mes y cancela los que no usas.', 'Agrupa material de oficina y gastos de viaje.']],
    '631': ['Otros tributos (IBI, tasas…)', ['Comprueba si te puedes aplicar alguna bonificación municipal.', 'Revisa que las tasas correspondan a lo que usas.']],
    '640': ['Sueldos y salarios', ['Revisa si hay bonificaciones o reducciones de cotización por las contrataciones.', 'Organiza turnos y tareas para evitar horas extra.', 'Valora la formación bonificada para ganar productividad.']],
    '641': ['Indemnizaciones', []],
    '642': ['Seguridad Social a cargo de la empresa', ['Pregunta a tu asesora por las bonificaciones de contratación vigentes.', 'Revisa que los grupos de cotización y los epígrafes de accidentes son correctos.']],
    '649': ['Otros gastos sociales', []],
    '65': ['Otros gastos de gestión', []],
    '66': ['Gastos financieros (intereses)', ['Renegocia el tipo de interés o cambia de banco.', 'Amortiza primero la deuda más cara.', 'Evita financiar el día a día con pólizas o descubiertos.']],
    '67': ['Pérdidas y gastos excepcionales', []],
    '68': ['Amortizaciones', []],
    '69': ['Deterioros (clientes que no pagan…)', ['Pide anticipos o garantías a los clientes nuevos.', 'Reclama los impagos en cuanto vencen.']]
  };
  // Se excluyen: 630 y 633/638 (impuesto sobre beneficios), y 609 y 606 se restan (rappels y descuentos).
  const EXCLUIR = /^63[0238]/;
  const RECLASIFICAR = { '606': '600', '608': '600', '609': '600' };

  const partidaDe = (cuenta) => {
    const c = String(cuenta);
    if (EXCLUIR.test(c)) return null;
    const p3 = RECLASIFICAR[c.slice(0, 3)] || c.slice(0, 3);
    if (PARTIDAS[p3]) return p3;
    if (PARTIDAS[c.slice(0, 2)]) return c.slice(0, 2);
    return c[0] === '6' ? '629' : null;   // cualquier otro gasto del grupo 6: «otros servicios»
  };

  const n = (v) => (v == null || !isFinite(Number(v)) ? 0 : Number(v));
  const r2 = (v) => Math.round(v * 100) / 100;
  const pct = (a, b) => (b ? r2(a / b) : null);

  /** Ventas por subcuenta del grupo 70. anterior: cuentas del periodo anterior comparable. */
  function ventasPorProducto(cuentas, anterior) {
    const ventas = (lista) => {
      const m = new Map();
      (lista || []).filter((c) => /^70/.test(String(c.cuenta))).forEach((c) => {
        const k = String(c.cuenta);
        const x = m.get(k) || { cuenta: k, nombre: c.descripcion || k, importe: 0 };
        x.importe += -n(c.saldo);                       // haber → positivo
        m.set(k, x);
      });
      return m;
    };
    const act = ventas(cuentas), ant = anterior ? ventas(anterior) : null;
    const total = [...act.values()].reduce((s, x) => s + x.importe, 0);
    // Costes desglosados con el mismo número que el producto (600.1 ↔ 705.1): «sufijo» tras las 3 primeras
    // cifras. Para no emparejar por casualidad (p. ej. 6000001 de un proveedor con 7050001), además
    // las dos descripciones deben compartir una palabra propia.
    const sufijo = (c) => String(c).slice(3).replace(/^[.\s]+/, '');
    const GENERICAS = new Set(['compra', 'compras', 'venta', 'ventas', 'servicio', 'servicios', 'prestacion', 'prestaciones', 'mercaderias', 'productos', 'producto', 'otros', 'trabajos']);
    const palabras = (t) => new Set(String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERICAS.has(w)));
    const costes = (cuentas || []).filter((c) => /^60[0-27]/.test(String(c.cuenta)) && sufijo(c.cuenta));
    const costeDe = (venta) => {
      const pv = palabras(venta.nombre);
      const iguales = costes.filter((c) => sufijo(c.cuenta) === sufijo(venta.cuenta) && [...palabras(c.descripcion)].some((w) => pv.has(w)));
      return iguales.length ? iguales.reduce((s, c) => s + n(c.saldo), 0) : null;
    };
    const lista = [...act.values()].filter((x) => Math.abs(x.importe) >= 0.5).map((x) => {
      const prev = ant ? ant.get(x.cuenta) : null;
      const coste = costeDe(x);
      return { ...x, importe: r2(x.importe), peso: pct(x.importe, total),
        anterior: prev ? r2(prev.importe) : null, variacion: prev && prev.importe > 0 ? r2(x.importe / prev.importe - 1) : null,
        coste: coste == null ? null : r2(coste), margen: coste == null || !x.importe ? null : r2((x.importe - coste) / x.importe) };
    }).sort((a, b) => b.importe - a.importe);
    return { total: r2(total), productos: lista, con_margen: lista.some((x) => x.margen != null) };
  }

  /** Gastos por partida del PGC, con el detalle de subcuentas. ventas: cifra de negocios del periodo. */
  function gastosPorPartida(cuentas, ventas, anterior, ventasAnterior) {
    const agrupar = (lista) => {
      const m = new Map();
      (lista || []).filter((c) => String(c.cuenta)[0] === '6').forEach((c) => {
        const p = partidaDe(c.cuenta);
        if (!p) return;
        const x = m.get(p) || { partida: p, nombre: PARTIDAS[p][0], importe: 0, detalle: [] };
        x.importe += n(c.saldo);
        if (Math.abs(n(c.saldo)) >= 0.5) x.detalle.push({ cuenta: String(c.cuenta), nombre: c.descripcion || String(c.cuenta), importe: r2(n(c.saldo)) });
        m.set(p, x);
      });
      return m;
    };
    const act = agrupar(cuentas), ant = anterior ? agrupar(anterior) : null;
    // La variación de existencias se suma a las compras (consumo del periodo)
    const juntar = (m) => {
      if (m.has('61')) {
        const v = m.get('61');
        const destino = m.get('600') || m.get('601') || m.get('602');
        if (destino) { destino.importe += v.importe; destino.detalle.push(...v.detalle); m.delete('61'); }
      }
      return m;
    };
    juntar(act); if (ant) juntar(ant);
    const total = [...act.values()].reduce((s, x) => s + x.importe, 0);
    const lista = [...act.values()].filter((x) => Math.abs(x.importe) >= 0.5).map((x) => {
      const prev = ant ? ant.get(x.partida) : null;
      const sobreVentas = pct(x.importe, ventas);
      const antesSobreVentas = prev && ventasAnterior ? pct(prev.importe, ventasAnterior) : null;
      return { ...x, importe: r2(x.importe), detalle: x.detalle.sort((a, b) => b.importe - a.importe),
        peso: pct(x.importe, total), sobre_ventas: sobreVentas, anterior: prev ? r2(prev.importe) : null,
        variacion: prev && prev.importe > 0 ? r2(x.importe / prev.importe - 1) : null,
        // Sube de peso sobre las ventas más de 2 puntos: hay que mirarlo
        sube: sobreVentas != null && antesSobreVentas != null && sobreVentas - antesSobreVentas > 0.02,
        acciones: PARTIDAS[x.partida][1] };
    }).sort((a, b) => b.importe - a.importe);
    return { total: r2(total), partidas: lista };
  }

  const eur = (v) => n(v).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
  const p100 = (v) => (v == null ? '—' : (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %');

  /** Ideas por reglas para vender más y gastar menos. */
  function ideas(v, g) {
    const mas = [], menos = [];
    const ps = v.productos;
    if (ps.length) {
      const top = ps[0];
      mas.push({ titulo: `Cuida y potencia «${top.nombre}»`, texto: `Es lo que más vendes (${p100(top.peso)} de tus ventas). Ofrécelo a clientes actuales que aún no lo tienen, valora una subida de precio moderada si hace tiempo que no la haces y pide reseñas a quienes ya lo usan.` });
      if (ps.length > 1 && top.peso >= 0.7) mas.push({ titulo: 'Dependes mucho de un solo producto', texto: `«${top.nombre}» supone el ${p100(top.peso)} de tus ventas. Si esa línea flojea, todo el negocio lo nota: impulsa un segundo producto o servicio.` });
      const crece = ps.filter((x) => x.variacion != null && x.variacion >= 0.15 && x !== top).sort((a, b) => b.variacion - a.variacion)[0];
      if (crece) mas.push({ titulo: `«${crece.nombre}» está creciendo`, texto: `Ha subido un ${p100(crece.variacion)} frente al periodo anterior. Dale más visibilidad: es donde el mercado te está respondiendo.` });
      ps.filter((x) => x.variacion != null && x.variacion <= -0.15).slice(0, 2).forEach((x) => mas.push({ titulo: `«${x.nombre}» baja`, texto: `Ha caído un ${p100(Math.abs(x.variacion))}. Pregunta a tus clientes por qué, revisa precio y competencia, y decide si relanzarlo o dejarlo.` }));
      const conM = ps.filter((x) => x.margen != null).sort((a, b) => b.margen - a.margen);
      if (conM.length >= 2) {
        mas.push({ titulo: `El más rentable: «${conM[0].nombre}»`, texto: `Deja un margen del ${p100(conM[0].margen)}, frente al ${p100(conM[conM.length - 1].margen)} de «${conM[conM.length - 1].nombre}». Orienta la venta hacia el más rentable y revisa el precio del menos rentable.` });
      }
    }
    if (!ps.length || ps.length === 1) mas.push({ titulo: 'Desglosa tus ventas por producto o servicio', texto: 'Si tu contabilidad separa cada producto o servicio en su propia subcuenta del 70 (por ejemplo 705.1, 705.2), aquí verás cuál vende más y cuál deja más margen.' });
    g.partidas.filter((x) => x.acciones.length).slice(0, 3).forEach((x) => menos.push({ titulo: `${x.nombre}: ${eur(x.importe)}`, texto: `Supone el ${p100(x.sobre_ventas)} de tus ventas${x.sube ? ' y ha ganado peso frente al periodo anterior' : ''}.`, acciones: x.acciones }));
    g.partidas.filter((x) => x.sube && x.acciones.length && !menos.some((m) => m.titulo.startsWith(x.nombre))).slice(0, 2)
      .forEach((x) => menos.push({ titulo: `${x.nombre} sube`, texto: `Pasa a suponer el ${p100(x.sobre_ventas)} de tus ventas. Comprueba si el aumento está justificado.`, acciones: x.acciones }));
    return { mas, menos };
  }

  // ---------------------------------------------------------------------------
  // HTML: barras horizontales accesibles (una sola serie, sin leyenda; etiquetas directas)
  // ---------------------------------------------------------------------------
  const ESC = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const G = () => (typeof globalThis !== 'undefined' && globalThis.Graficos) || { tip: () => '', dona: () => '' };

  function barras(filas, titulo, resumen) {
    const max = Math.max(...filas.map((f) => Math.abs(f.valor)), 1);
    return `<figure class="barras" aria-label="${ESC(titulo)}"><figcaption>${ESC(titulo)}</figcaption>` +
      filas.map((f) => `<div class="barra-fila"${G().tip(f.etiqueta, f.ayuda || String(f.texto).split(' · '))}><div class="barra-nombre">${ESC(f.etiqueta)}</div>` +
        `<div class="barra-pista"><div class="barra-relleno" style="width:${Math.max(1, Math.round((Math.abs(f.valor) / max) * 100))}%"></div></div>` +
        `<div class="barra-valor">${ESC(f.texto)}</div></div>`).join('') +
      (resumen ? `<p class="meta">${ESC(resumen)}</p>` : '') + '</figure>';
  }

  /** Bloque completo para el CRM y el portal. cuentas/anterior: filas {cuenta, descripcion, saldo}. */
  function html(cuentas, ventas, anterior, ventasAnterior) {
    const v = ventasPorProducto(cuentas, anterior);
    const g = gastosPorPartida(cuentas, ventas, anterior, ventasAnterior);
    if (!v.productos.length && !g.partidas.length) return '';
    const ide = ideas(v, g);
    let h = '<div class="desglose">';
    if (v.productos.length) {
      const top = v.productos.slice(0, 10);
      h += barras(top.map((x) => ({ etiqueta: x.nombre, valor: x.importe,
        ayuda: [`Vendido: ${eur(x.importe)}`, `${p100(x.peso)} de tus ventas`, x.variacion != null ? `${x.variacion >= 0 ? '+' : ''}${p100(x.variacion)} frente al periodo anterior` : null, x.margen != null ? `Margen: ${p100(x.margen)}` : null].filter(Boolean),
        texto: `${eur(x.importe)} · ${p100(x.peso)}${x.variacion != null ? ` · ${x.variacion >= 0 ? '+' : ''}${p100(x.variacion)}` : ''}${x.margen != null ? ` · margen ${p100(x.margen)}` : ''}` })),
      'Ventas por producto o servicio', `Total vendido: ${eur(v.total)}.${v.productos.length > 10 ? ` Se muestran los 10 primeros de ${v.productos.length}.` : ''}${v.con_margen ? ' El margen se calcula con los costes desglosados con el mismo número en el grupo 60.' : ''}`);
    }
    if (g.partidas.length) {
      const top = g.partidas.slice(0, 10);
      const resto = g.partidas.slice(6).reduce((a, x) => a + x.importe, 0);
      h += '<div class="desglose-gastos">' + G().dona([...g.partidas.slice(0, 6).map((x) => ({ nombre: x.nombre, valor: x.importe,
        lineas: [eur(x.importe), `${p100(x.importe / g.total)} de tus gastos`, `${p100(x.sobre_ventas)} de las ventas`] })),
      ...(resto > 0 ? [{ nombre: 'Resto de gastos', valor: resto, color: '#cbd5e1', lineas: [eur(resto), `${p100(resto / g.total)} de tus gastos`] }] : [])],
      { titulo: 'En qué se va tu dinero', sub: 'en gastos' });
      h += barras(top.map((x) => ({ etiqueta: x.nombre, valor: x.importe, texto: `${eur(x.importe)} · ${p100(x.sobre_ventas)} de las ventas`,
        ayuda: [`Gasto: ${eur(x.importe)}`, `${p100(x.sobre_ventas)} de las ventas`, `${p100(x.importe / g.total)} de tus gastos`, x.sube ? 'Ha ganado peso frente al periodo anterior' : null,
          x.detalle.length > 1 ? `Incluye: ${x.detalle.slice(0, 3).map((d) => d.nombre).join(', ')}${x.detalle.length > 3 ? '…' : ''}` : null].filter(Boolean) })),
        'Tus gastos más altos', `Total de gastos: ${eur(g.total)} (sin el impuesto sobre beneficios).`);
      h += '</div>';
      h += '<details class="desglose-detalle"><summary>Ver el detalle de cada gasto</summary><ul>' + g.partidas.map((x) => `<li><strong>${ESC(x.nombre)}: ${eur(x.importe)}</strong>` +
        (x.detalle.length > 1 ? `<ul>${x.detalle.slice(0, 8).map((d) => `<li>${ESC(d.nombre)}: ${eur(d.importe)}</li>`).join('')}</ul>` : '') + '</li>').join('') + '</ul></details>';
    }
    h += `<div class="diag-cols"><div class="diag-bien"><h4>Para vender más</h4><ul>${ide.mas.map((x) => `<li><strong>${ESC(x.titulo)}.</strong> ${ESC(x.texto)}</li>`).join('')}</ul></div>` +
      `<div class="diag-mejorar"><h4>Para gastar menos</h4><ul>${ide.menos.map((x) => `<li><strong>${ESC(x.titulo)}.</strong> ${ESC(x.texto)}${x.acciones.length ? `<ul class="diag-acciones">${x.acciones.map((a) => `<li>${ESC(a)}</li>`).join('')}</ul>` : ''}</li>`).join('') || '<li>No hay gastos destacados.</li>'}</ul></div></div>`;
    return h + '</div>';
  }

  return { PARTIDAS, partidaDe, ventasPorProducto, gastosPorPartida, ideas, html };
});
