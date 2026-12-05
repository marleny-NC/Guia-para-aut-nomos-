/*
 * Mis impuestos · Negocios con Claridad (Fase 7)
 * ----------------------------------------------
 * Lógica pura (sin red ni DOM), usada en el CRM, en el portal y en los tests.
 *
 *   resumenAnual(declaraciones, ejercicio) → lo pagado y devuelto por impuesto
 *   estrategias(declaraciones, cliente, hoy) → ideas ORIENTATIVAS por reglas, cada
 *                                              una con el dato que la dispara y su
 *                                              artículo en el BOE
 *   noticiasRelacionadas(noticias, declaraciones) → novedades que tocan sus impuestos
 *
 * Convenio: cada declaración guarda su resultado como tipo_resultado (ingresar,
 * devolver, compensar, cero) más un importe positivo.
 * Sin IA y sin coste. Ninguna estrategia da cifras de ahorro: las calcula la asesora.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Impuestos = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const AVISO = 'Estrategia orientativa. Se recomienda, antes de implementarla, tener una reunión con la asesora Marleny Gómez.';

  const LEY = {
    irpf: { nombre: 'Ley 35/2006 del IRPF', url: 'https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764' },
    rirpf: { nombre: 'Reglamento del IRPF (RD 439/2007)', url: 'https://www.boe.es/buscar/act.php?id=BOE-A-2007-6820' },
    is: { nombre: 'Ley 27/2014 del Impuesto sobre Sociedades', url: 'https://www.boe.es/buscar/act.php?id=BOE-A-2014-12328' },
    iva: { nombre: 'Ley 37/1992 del IVA', url: 'https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740' }
  };

  // Modelos habituales de un despacho de autónomos y SL.
  // impuesto: a qué bolsa suma. propio = false: dinero que se retiene a otros y se ingresa por ellos.
  const MODELOS = {
    '303': { nombre: 'IVA trimestral', impuesto: 'IVA', propio: true, base: 'Base imponible de tus ventas', cuota: 'IVA de tus ventas (devengado)' },
    '390': { nombre: 'Resumen anual del IVA', impuesto: 'IVA', propio: true, informativo: true, base: 'Base imponible del año', cuota: 'IVA devengado del año' },
    '130': { nombre: 'Pago fraccionado del IRPF (estimación directa)', impuesto: 'IRPF', propio: true, base: 'Rendimiento neto acumulado', cuota: 'Pago fraccionado (20 %)' },
    '131': { nombre: 'Pago fraccionado del IRPF (módulos)', impuesto: 'IRPF', propio: true, base: 'Rendimiento neto de módulos', cuota: 'Pago fraccionado' },
    '100': { nombre: 'Declaración de la Renta', impuesto: 'IRPF', propio: true, anual: true, base: 'Base liquidable', cuota: 'Cuota líquida' },
    '200': { nombre: 'Impuesto sobre Sociedades', impuesto: 'Sociedades', propio: true, anual: true, base: 'Base imponible', cuota: 'Cuota íntegra' },
    '202': { nombre: 'Pago fraccionado de Sociedades', impuesto: 'Sociedades', propio: true, base: 'Base del pago fraccionado', cuota: 'Pago fraccionado' },
    '111': { nombre: 'Retenciones de trabajadores y profesionales', impuesto: 'Retenciones', propio: false, base: 'Importe de las rentas pagadas', cuota: 'Retenciones ingresadas' },
    '115': { nombre: 'Retenciones del alquiler', impuesto: 'Retenciones', propio: false, base: 'Alquileres pagados', cuota: 'Retenciones ingresadas' },
    '123': { nombre: 'Retenciones de capital mobiliario', impuesto: 'Retenciones', propio: false, base: 'Rentas pagadas', cuota: 'Retenciones ingresadas' },
    '190': { nombre: 'Resumen anual de retenciones (111)', impuesto: 'Retenciones', propio: false, informativo: true, base: 'Rentas del año', cuota: 'Retenciones del año' },
    '180': { nombre: 'Resumen anual de retenciones del alquiler (115)', impuesto: 'Retenciones', propio: false, informativo: true, base: 'Alquileres del año', cuota: 'Retenciones del año' },
    '036': { nombre: 'Declaración censal (alta, cambios o baja)', impuesto: 'Censal', propio: false, informativo: true, sinResultado: true },
    '347': { nombre: 'Operaciones con terceros', impuesto: 'Informativas', propio: false, informativo: true },
    '349': { nombre: 'Operaciones intracomunitarias', impuesto: 'Informativas', propio: false, informativo: true },
    'otro': { nombre: 'Otro modelo', impuesto: 'Otros', propio: true }
  };
  const IMPUESTOS = ['IVA', 'IRPF', 'Sociedades', 'Retenciones', 'Otros'];
  const RESULTADOS = { ingresar: 'A ingresar', devolver: 'A devolver', compensar: 'A compensar', cero: 'Sin importe' };
  const PERIODOS = ['1T', '2T', '3T', '4T', '0A', '1P', '2P', '3P', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

  const n = (v) => (v == null || v === '' || !isFinite(Number(v)) ? 0 : Number(v));
  const r2 = (v) => Math.round(v * 100) / 100;
  const modelo = (d) => MODELOS[String(d.modelo)] || MODELOS.otro;
  const ingresado = (d) => (d.tipo_resultado === 'ingresar' ? n(d.importe) : 0);
  const devuelto = (d) => (d.tipo_resultado === 'devolver' ? n(d.importe) : 0);

  /** Comprueba los datos de una declaración antes de guardarla. Devuelve la lista de errores. */
  function validar(d) {
    const e = [];
    if (!MODELOS[String(d.modelo)]) e.push('Elige el modelo.');
    if (!(Number(d.ejercicio) >= 2000 && Number(d.ejercicio) <= 2100)) e.push('El ejercicio debe ser un año (p. ej. 2026).');
    if (!PERIODOS.includes(d.periodo)) e.push('Elige el periodo (1T…4T, 1P…3P, 0A para anual o el mes).');
    if ((MODELOS[String(d.modelo)] || {}).sinResultado) return e;   // el 036 no tiene importe
    if (!RESULTADOS[d.tipo_resultado]) e.push('Elige el resultado.');
    if (d.importe != null && d.importe !== '' && n(d.importe) < 0) e.push('El importe va siempre en positivo; el signo lo da el resultado.');
    else if (d.tipo_resultado !== 'cero' && !(n(d.importe) > 0)) e.push('Pon el importe del resultado (en positivo).');
    return e;
  }

  /** Totales de un ejercicio por impuesto. Los resúmenes anuales informativos (390, 190…) no suman. */
  function resumenAnual(decl, ejercicio) {
    const delAno = decl.filter((d) => Number(d.ejercicio) === Number(ejercicio));
    const porImpuesto = IMPUESTOS.map((imp) => {
      const ds = delAno.filter((d) => modelo(d).impuesto === imp && !modelo(d).informativo);
      return {
        impuesto: imp, propio: imp !== 'Retenciones',
        declaraciones: ds.length,
        ingresado: r2(ds.reduce((s, d) => s + ingresado(d), 0)),
        devuelto: r2(ds.reduce((s, d) => s + devuelto(d), 0)),
        // El saldo a compensar se arrastra de un trimestre al siguiente: cuenta solo el de la
        // última declaración de cada modelo (sumarlos contaría dos veces el mismo dinero).
        a_compensar: r2([...new Set(ds.map((d) => d.modelo))].reduce((s, m) => {
          const ult = ds.filter((d) => d.modelo === m).sort((a, b) => PERIODOS.indexOf(a.periodo) - PERIODOS.indexOf(b.periodo)).pop();
          return s + (ult && ult.tipo_resultado === 'compensar' ? n(ult.importe) : 0);
        }, 0))
      };
    }).filter((x) => x.declaraciones);
    const propios = porImpuesto.filter((x) => x.propio);
    return {
      ejercicio: Number(ejercicio),
      por_impuesto: porImpuesto,
      // Lo que le cuestan sus propios impuestos (sin las retenciones que ingresa por cuenta de otros)
      neto_propio: r2(propios.reduce((s, x) => s + x.ingresado - x.devuelto, 0)),
      retenciones: r2(porImpuesto.filter((x) => !x.propio).reduce((s, x) => s + x.ingresado, 0))
    };
  }

  const ejercicios = (decl) => [...new Set(decl.map((d) => Number(d.ejercicio)))].sort((a, b) => b - a);

  /**
   * Variación del coste de sus impuestos frente al ejercicio anterior. Solo compara las
   * declaraciones (modelo y periodo) que existen en los dos años, para no comparar un año
   * completo con otro a medias. null si no hay ninguna en común.
   */
  function comparativa(decl, ejercicio) {
    const clave = (d) => `${d.modelo}|${d.periodo}`;
    const act = decl.filter((d) => Number(d.ejercicio) === Number(ejercicio) && !modelo(d).informativo && modelo(d).propio);
    const ant = decl.filter((d) => Number(d.ejercicio) === Number(ejercicio) - 1 && !modelo(d).informativo && modelo(d).propio);
    const comunes = new Set(act.map(clave).filter((k) => ant.some((d) => clave(d) === k)));
    if (!comunes.size) return null;
    const neto = (ds) => r2(ds.filter((d) => comunes.has(clave(d))).reduce((s, d) => s + ingresado(d) - devuelto(d), 0));
    const a = neto(act), b = neto(ant);
    return { actual: a, anterior: b, diferencia: r2(a - b), variacion: b > 0 ? r2((a - b) / b) : null,
      parcial: comunes.size < Math.max(act.length, ant.length), declaraciones: comunes.size };
  }

  /*
   * Estrategias por reglas. Cada una: { clave, titulo, texto, por_que, fuente: {nombre, url, articulo}, plazo }.
   * Solo ideas generales y vigentes de la ley; sin importes de ahorro (los calcula la asesora).
   */
  function estrategias(decl, cliente, hoy) {
    const salida = [];
    const forma = (cliente && cliente.forma_juridica) || '';
    const sociedad = ['sl', 'slu', 'cooperativa'].includes(forma);
    const persona = ['autonomo', 'comerciante', 'cb'].includes(forma) || decl.some((d) => ['130', '131', '100'].includes(String(d.modelo)));
    const anos = ejercicios(decl);
    const ultimo = anos[0];
    const de = (m, ano) => decl.filter((d) => String(d.modelo) === m && (ano == null || Number(d.ejercicio) === ano));
    const fecha = hoy || new Date().toISOString().slice(0, 10);
    const anoHoy = Number(fecha.slice(0, 4));
    const finAno = `${anoHoy}-12-31`;
    const add = (x) => salida.push({ ...x, aviso: AVISO });

    // IVA: saldo a compensar en el 4T → se puede pedir la devolución
    const comp4 = de('303').filter((d) => d.periodo === '4T' && d.tipo_resultado === 'compensar');
    if (comp4.length) {
      const d = comp4.sort((a, b) => b.ejercicio - a.ejercicio)[0];
      add({ clave: 'iva_devolucion_4t', titulo: 'Pide la devolución del IVA en lugar de compensarlo',
        texto: 'En la última declaración del año puedes pedir que Hacienda te devuelva el IVA a tu favor, en vez de dejarlo para compensar el año siguiente. Así recuperas ese dinero antes.',
        por_que: `En el 4T de ${d.ejercicio} dejaste ${eur(d.importe)} a compensar.`, fuente: { ...LEY.iva, articulo: 'art. 115' } });
    }
    // IVA: varios trimestres seguidos a compensar → revisar si conviene el régimen de devolución mensual
    const trimComp = de('303').filter((d) => d.tipo_resultado === 'compensar').length;
    if (trimComp >= 3) add({ clave: 'iva_redeme', titulo: 'Valora el registro de devolución mensual del IVA (REDEME)',
      texto: 'Si sueles tener IVA a tu favor, inscribirte en este registro permite pedir la devolución cada mes en lugar de esperar al final del año. Implica presentar el IVA mensualmente y el SII, así que hay que valorar si compensa.',
      por_que: `Tienes ${trimComp} declaraciones de IVA con saldo a compensar.`, fuente: { ...LEY.iva, articulo: 'art. 116' } });

    if (persona) {
      // Renta a devolver alta frente a los pagos fraccionados → adelantas de más
      for (const ano of anos) {
        const renta = de('100', ano)[0];
        const pagos = de('130', ano).reduce((s, d) => s + ingresado(d), 0);
        if (renta && renta.tipo_resultado === 'devolver' && pagos > 0 && n(renta.importe) >= pagos * 0.3) {
          add({ clave: 'irpf_pagos_altos', titulo: 'Estás adelantando más IRPF del necesario',
            texto: 'Tus pagos trimestrales del modelo 130 superan con mucho lo que de verdad te tocaba pagar. Si eres profesional y al menos el 70 % de tus ingresos del año anterior llevaron retención en factura, no estás obligado a presentar el 130. Si no es tu caso, conviene revisar contigo los gastos que se están teniendo en cuenta cada trimestre.',
            por_que: `En ${ano} pagaste ${eur(pagos)} en el 130 y la Renta te devolvió ${eur(renta.importe)}.`, fuente: { ...LEY.rirpf, articulo: 'art. 109.1' } });
          break;
        }
      }
      // Renta a ingresar → revisar reducciones y gastos deducibles
      const ultimaRenta = de('100').sort((a, b) => b.ejercicio - a.ejercicio)[0];
      const rentaPagar = ultimaRenta && ultimaRenta.tipo_resultado === 'ingresar' ? ultimaRenta : null;
      if (rentaPagar) {
        add({ clave: 'irpf_prevision', titulo: 'Aportaciones a planes de pensiones',
          texto: 'Lo que aportes a planes de pensiones reduce tu base imponible del IRPF, con unos límites anuales. Los autónomos tienen además un límite adicional para los planes de empleo simplificados. Solo cuenta lo aportado antes de que acabe el año.',
          por_que: `En la Renta de ${rentaPagar.ejercicio} te salió a pagar ${eur(rentaPagar.importe)}.`, fuente: { ...LEY.irpf, articulo: 'arts. 51 y 52' }, plazo: finAno });
        add({ clave: 'irpf_gastos', titulo: 'Revisa que deduces todos los gastos de tu actividad',
          texto: 'Por ejemplo: tu cuota de autónomo, el seguro de salud (con límite), una parte de los suministros de casa si trabajas en ella (el 30 % de la parte que destinas a la actividad) y, en estimación directa simplificada, el porcentaje de gastos de difícil justificación. Guarda las facturas a tu nombre.',
          por_que: `En la Renta de ${rentaPagar.ejercicio} te salió a pagar ${eur(rentaPagar.importe)}.`, fuente: { ...LEY.irpf, articulo: 'art. 30.2' } });
      }
    }

    if (sociedad) {
      const isPagar = de('200').filter((d) => d.tipo_resultado === 'ingresar').sort((a, b) => b.ejercicio - a.ejercicio)[0];
      if (isPagar) {
        add({ clave: 'is_capitalizacion', titulo: 'Reserva de capitalización',
          texto: 'Si la sociedad aumenta sus fondos propios (no repartiendo beneficios) y dota una reserva que no se toca durante unos años, puede reducir la base imponible del Impuesto sobre Sociedades.',
          por_que: `En el Impuesto sobre Sociedades de ${isPagar.ejercicio} salió a pagar ${eur(isPagar.importe)}.`, fuente: { ...LEY.is, articulo: 'art. 25' } });
        add({ clave: 'is_nivelacion', titulo: 'Reserva de nivelación (empresas de reducida dimensión)',
          texto: 'Las empresas pequeñas pueden reducir la base imponible de un año dotando una reserva que compensará posibles pérdidas de los años siguientes. Es un aplazamiento del impuesto que da liquidez.',
          por_que: `En el Impuesto sobre Sociedades de ${isPagar.ejercicio} salió a pagar ${eur(isPagar.importe)}.`, fuente: { ...LEY.is, articulo: 'art. 105' } });
        add({ clave: 'is_amortizacion', titulo: 'Planifica las inversiones antes del cierre',
          texto: 'Las empresas de reducida dimensión pueden amortizar más deprisa sus inversiones nuevas en inmovilizado (hasta el doble del coeficiente de las tablas), lo que adelanta el gasto fiscal. Si tenías previsto invertir, hacerlo antes del cierre puede adelantar el ahorro.',
          por_que: `En el Impuesto sobre Sociedades de ${isPagar.ejercicio} salió a pagar ${eur(isPagar.importe)}.`, fuente: { ...LEY.is, articulo: 'art. 103' }, plazo: finAno });
      }
      for (const ano of anos) {
        const is = de('200', ano)[0];
        const pagos = de('202', ano).reduce((s, d) => s + ingresado(d), 0);
        if (is && is.tipo_resultado === 'devolver' && pagos > 0 && n(is.importe) >= pagos * 0.3) {
          add({ clave: 'is_pagos_altos', titulo: 'Revisa la forma de calcular los pagos fraccionados (202)',
            texto: 'La sociedad está adelantando más de lo que luego le toca pagar. Según su tamaño, puede elegir calcular los pagos sobre la cuota del último impuesto o sobre el resultado real de cada periodo, y una opción puede ajustarse mejor que otra.',
            por_que: `En ${ano} pagó ${eur(pagos)} en el 202 y el Impuesto sobre Sociedades le devolvió ${eur(is.importe)}.`, fuente: { ...LEY.is, articulo: 'art. 40' } });
          break;
        }
      }
    }

    // Subida fuerte del coste de impuestos → planificación antes del cierre
    if (ultimo) {
      const c = comparativa(decl, ultimo);
      if (c && c.variacion != null && c.variacion >= 0.2) add({ clave: 'planificar_cierre', titulo: 'Reunión de planificación fiscal antes del cierre del año',
        texto: 'Tus impuestos han subido bastante. Muchas medidas (reservas, inversiones, aportaciones, momento de facturar o de comprar) solo funcionan si se deciden antes del 31 de diciembre. Revisarlo en octubre o noviembre da margen para elegir.',
        por_que: `En ${ultimo} pagaste ${eur(c.actual)} netos frente a ${eur(c.anterior)} en ${ultimo - 1} (${Math.round(c.variacion * 100)} % más)${c.parcial ? `, comparando solo las ${c.declaraciones} declaraciones que hay en los dos años` : ''}.`,
        fuente: null, plazo: finAno });
    }
    // Las que tienen plazo antes del cierre, primero
    return salida.sort((a, b) => (a.plazo ? 0 : 1) - (b.plazo ? 0 : 1));
  }

  const PALABRAS = {
    IVA: /\biva\b|valor añadido|modelo 303|modelo 390|\bsii\b|verifactu|factura/i,
    IRPF: /\birpf\b|renta de las personas|modelo 130|modelo 131|modelo 100|\brenta\b|autónom/i,
    Sociedades: /sociedades|modelo 200|modelo 202|\bpymes?\b|empresas de reducida/i,
    Retenciones: /retencion|modelo 111|modelo 115|modelo 190|modelo 180/i
  };

  /** Noticias (ya filtradas por su perfil) que hablan de los impuestos que presenta. */
  function noticiasRelacionadas(noticias, decl) {
    const suyos = new Set(decl.map((d) => modelo(d).impuesto));
    return (noticias || []).filter((x) => (x.categoria || 'fiscal') === 'fiscal' || x.categoria === 'ayudas')
      .map((x) => ({ ...x, impuestos: [...suyos].filter((imp) => PALABRAS[imp] && PALABRAS[imp].test(`${x.titulo} ${x.resumen || ''}`)) }))
      .filter((x) => x.impuestos.length);
  }

  /** Texto plano para el contexto del asistente. */
  function comoTexto(decl, cliente, hoy) {
    const l = [];
    for (const ano of ejercicios(decl).slice(0, 2)) {
      const r = resumenAnual(decl, ano);
      l.push(`Ejercicio ${ano}: impuestos propios netos ${eur(r.neto_propio)}; ` + r.por_impuesto.map((x) =>
        `${x.impuesto}: ingresado ${eur(x.ingresado)}${x.devuelto ? `, devuelto ${eur(x.devuelto)}` : ''}${x.a_compensar ? `, a compensar ${eur(x.a_compensar)}` : ''}`).join('; '));
    }
    decl.slice(0, 12).forEach((d) => l.push(`- Modelo ${d.modelo} ${d.periodo} ${d.ejercicio}: ${RESULTADOS[d.tipo_resultado] || d.tipo_resultado} ${eur(d.importe)}` +
      `${d.base_imponible != null ? `; base ${eur(d.base_imponible)}` : ''}${d.cuota != null ? `; cuota ${eur(d.cuota)}` : ''}`));
    estrategias(decl, cliente, hoy).forEach((e) => l.push(`Estrategia orientativa: ${e.titulo}. ${e.por_que}${e.fuente ? ` (${e.fuente.nombre}, ${e.fuente.articulo})` : ''}`));
    return l.join('\n');
  }

  // ---------------------------------------------------------------------------
  // HTML compartido por el CRM y el portal (clases imp-* y diag-* en crm.css)
  // ---------------------------------------------------------------------------
  const ESC = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fechaES = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');
  const enlace = (u, t) => (/^https:\/\/www\.boe\.es\//.test(u || '') ? `<a href="${ESC(u)}" target="_blank" rel="noopener noreferrer">${ESC(t)}</a>` : ESC(t));

  /** Totales del ejercicio, estrategias y noticias relacionadas. */
  function htmlAnalisis(decl, cliente, hoy, ejercicio, noticias) {
    const r = resumenAnual(decl, ejercicio);
    const c = comparativa(decl, ejercicio);
    let h = `<section class="diag"><h3>Tus impuestos de ${ESC(ejercicio)}</h3>`;
    h += `<p>Entre todos tus impuestos has pagado <strong>${eur(r.neto_propio)}</strong> netos (lo ingresado menos lo devuelto)` +
      `${c ? `. ${c.parcial ? `Comparando solo las declaraciones que hay en los dos años, son` : 'Son'} ${eur(Math.abs(c.diferencia))} ${c.diferencia >= 0 ? 'más' : 'menos'} que en ${ejercicio - 1}` : ''}.` +
      `${r.retenciones ? ` Además ingresaste ${eur(r.retenciones)} de retenciones por cuenta de otros (trabajadores, profesionales o el casero): no es un coste tuyo, es dinero que adelantas por ellos.` : ''}</p>`;
    h += '<div class="imp-tarjetas">' + r.por_impuesto.map((x) => `<div class="imp-tarjeta"><div class="t">${ESC(x.impuesto)}</div><div class="v">${eur(x.ingresado - x.devuelto)}</div>` +
      `<div class="s">Ingresado ${eur(x.ingresado)}${x.devuelto ? ` · devuelto ${eur(x.devuelto)}` : ''}${x.a_compensar ? ` · a compensar ${eur(x.a_compensar)}` : ''}</div></div>`).join('') + '</div>';
    const G = typeof globalThis !== 'undefined' && globalThis.Graficos;
    const pagados = r.por_impuesto.filter((x) => x.propio && x.ingresado - x.devuelto > 0);
    if (G && pagados.length > 1) h += G.dona(pagados.map((x) => ({ nombre: x.impuesto, valor: x.ingresado - x.devuelto,
      lineas: [`Neto pagado: ${eur(x.ingresado - x.devuelto)}`, `Ingresado ${eur(x.ingresado)}`, x.devuelto ? `Devuelto ${eur(x.devuelto)}` : null, x.a_compensar ? `A compensar ${eur(x.a_compensar)}` : null].filter(Boolean) })),
    { titulo: 'Cómo se reparten tus impuestos', sub: 'netos', total: 'de lo que has pagado' });
    h += '</section>';
    const es = estrategias(decl, cliente, hoy);
    h += `<section class="diag"><h3>Ideas para pagar menos impuestos</h3>` + (es.length
      ? es.map((e) => `<div class="imp-estrategia"><h4>${ESC(e.titulo)}${e.plazo ? ` <span class="etiqueta aviso">antes del ${fechaES(e.plazo)}</span>` : ''}</h4><p>${ESC(e.texto)}</p>` +
        `<p class="meta"><strong>Por qué te lo decimos:</strong> ${ESC(e.por_que)}${e.fuente ? ` · Fuente: ${enlace(e.fuente.url, e.fuente.nombre + ', ' + e.fuente.articulo)} (texto consolidado en el BOE)` : ''}</p>` +
        `<p class="orientativa">${ESC(e.aviso)}</p></div>`).join('')
      : '<p>Con las declaraciones que hay ahora no vemos ninguna idea clara. Cuantas más declaraciones subamos, mejor podremos orientarte.</p>') + '</section>';
    const rel = noticiasRelacionadas(noticias, decl);
    if (rel.length) h += `<section class="diag"><h3>Cambios recientes que tocan tus impuestos</h3><ul>` + rel.slice(0, 8).map((x) => `<li><strong>${ESC(x.impuestos.join(', '))}:</strong> <span data-auto>${ESC(x.titulo)}</span>` +
      `${x.fuente_url ? ` · ${/^https:\/\//.test(x.fuente_url) ? `<a href="${ESC(x.fuente_url)}" target="_blank" rel="noopener noreferrer">fuente oficial</a>` : ''}` : ''}${x.fuente_fecha ? ` (${fechaES(x.fuente_fecha)})` : ''}</li>`).join('') +
      '</ul><p class="campo ayuda">Si alguno te afecta, tu asesora te lo explicará antes de que entre en vigor.</p></section>';
    return h;
  }

  function eur(v) { return n(v).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' }); }

  return { htmlAnalisis, AVISO, LEY, MODELOS, IMPUESTOS, RESULTADOS, PERIODOS, validar, resumenAnual, comparativa, ejercicios, estrategias, noticiasRelacionadas, comoTexto };
});
