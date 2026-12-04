/*
 * Diagnóstico financiero · Negocios con Claridad (Fase 3, ampliación)
 * -------------------------------------------------------------------
 * Lógica pura (sin red ni DOM). Toma la lista de Ratios.calcular() y añade, para
 * cada indicador:
 *   · el rango recomendable, con las mismas fronteras que el semáforo de ratios.js
 *     (así el texto y el color nunca se contradicen);
 *   · el veredicto («bien», «a vigilar», «a mejorar») frente a ese rango;
 *   · qué permite decidir cuando va bien y qué acciones concretas lo mejoran.
 * Y monta tres resúmenes en verde y rojo: por bloque, del balance y de la cuenta
 * de pérdidas y ganancias. Todo por reglas, sin IA y sin coste.
 *
 * Las acciones son orientaciones generales de gestión (bibliografía de ratios.js);
 * no sustituyen el consejo personal de la asesora.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Diagnostico = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SIN_RANGO = 'No hay un rango general: depende del sector. Compáralo con tus periodos anteriores.';

  /*
   * ref:     el rango recomendable, en palabras (mismas fronteras que el semáforo de ratios.js)
   * bien:    qué significa y qué permite decidir cuando está en verde
   * acciones: cómo mejorarlo cuando está en ámbar o rojo
   * nota:    lectura extra cuando el valor se sale por el otro lado (p. ej. demasiada liquidez)
   */
  const GUIA = {
    // ---------------- Márgenes y resultados ----------------
    margen_bruto: { ref: SIN_RANGO },
    ebitda: {
      ref: 'Positivo.',
      bien: 'La actividad genera recursos antes de amortizaciones, intereses e impuestos: el negocio se sostiene por sí mismo.',
      acciones: ['Revisa los precios de los productos o servicios con menos margen.', 'Recorta o renegocia los gastos fijos que no aportan ventas (alquileres, suscripciones, seguros).', 'Céntrate en los clientes y productos más rentables.']
    },
    margen_ebitda: {
      ref: 'A partir del 10 %.',
      bien: 'Buen margen de la actividad: tienes recursos para invertir, devolver deuda o soportar una bajada de ventas.',
      acciones: ['Sube precios donde el cliente valora más tu servicio, aunque sea un poco: cada punto va directo al margen.', 'Negocia con proveedores (volumen, pronto pago, otro proveedor).', 'Revisa los gastos de explotación uno a uno y elimina los que no son necesarios.']
    },
    margen_explotacion: {
      ref: 'A partir del 5 %.',
      bien: 'La actividad deja beneficio después de amortizar: el modelo de negocio funciona.',
      acciones: ['Mejora el margen por precio o por coste de compra.', 'Aprovecha mejor lo que ya tienes (maquinaria, local, vehículos) antes de invertir más.', 'Revisa si hay líneas de negocio que pierden dinero.']
    },
    margen_neto: {
      ref: 'A partir del 3 %.',
      bien: 'Te queda beneficio final después de intereses e impuestos: puedes reinvertir o retribuir al propietario.',
      acciones: ['Primero mejora el margen de la actividad (precios y costes).', 'Si pagas muchos intereses, estudia refinanciar la deuda a un tipo menor.', 'Revisa con tu asesora la planificación fiscal del ejercicio.']
    },
    peso_personal: { ref: SIN_RANGO },
    gastos_financieros_ventas: {
      ref: 'Por debajo del 3 % (hasta el 5 % es vigilable).',
      bien: 'Los intereses pesan poco en tus ventas: la deuda no está ahogando el negocio.',
      acciones: ['Compara ofertas de otros bancos y negocia el tipo de interés.', 'Amortiza primero la deuda más cara si tienes caja de sobra.', 'Evita financiar el día a día con pólizas o descubiertos, que son lo más caro.']
    },
    punto_equilibrio: {
      ref: 'Que tus ventas lo superen.',
      etiqueta: 'Tu punto de equilibrio',
      bien: 'Vendes por encima de lo necesario para cubrir todos los costes: cada euro extra de venta deja beneficio.',
      acciones: ['Calcula cuántas ventas más necesitas para cubrirlo y ponte un objetivo mensual.', 'Baja costes fijos para que el punto de equilibrio baje.', 'Sube precios o mejora el margen de cada venta.']
    },
    margen_seguridad: {
      ref: 'A partir del 10 %.',
      bien: 'Tus ventas podrían caer bastante sin entrar en pérdidas: tienes colchón ante un mal trimestre.',
      acciones: ['Aumenta ventas con los clientes actuales (más servicios, renovaciones).', 'Convierte costes fijos en variables cuando se pueda (colaboradores en lugar de estructura fija).', 'Mejora el margen de cada venta.']
    },
    // ---------------- Rentabilidad ----------------
    roa: {
      ref: 'A partir del 5 % (compárala con tu sector).',
      bien: 'Lo invertido en el negocio rinde bien: es una buena base para decidir nuevas inversiones.',
      acciones: ['Mejora el margen de explotación (precios y costes).', 'Vende o pon a trabajar los bienes que no se usan (vehículos, maquinaria, local de más).', 'Reduce el dinero parado en clientes y almacén.']
    },
    roe: {
      ref: 'A partir del 5 %.',
      bien: 'El dinero de los propietarios rinde más que muchas inversiones sin riesgo.',
      acciones: ['Mejora primero la rentabilidad de la actividad (ROA).', 'Si la deuda cuesta menos de lo que rinde el negocio, financiar parte con deuda puede mejorarla, con prudencia.', 'Revisa si hay fondos propios ociosos que podrían rendir más.']
    },
    rotacion_activo: { ref: SIN_RANGO },
    apalancamiento_financiero: {
      ref: 'Mayor que 1.',
      bien: 'La deuda está aumentando la rentabilidad de los propietarios.',
      acciones: ['La deuda cuesta más de lo que rinde el negocio: no te endeudes más por ahora.', 'Renegocia el tipo de interés o amortiza la deuda más cara.', 'Mejora la rentabilidad de la actividad antes de pedir más financiación.']
    },
    efecto_fiscal: { ref: SIN_RANGO },
    coste_deuda: { ref: SIN_RANGO },
    diferencial_rentabilidad: {
      ref: 'Positivo.',
      bien: 'Cada euro prestado rinde más de lo que cuesta: endeudarse para invertir puede tener sentido.',
      acciones: ['Renegocia o refinancia la deuda a un tipo menor.', 'No pidas más financiación hasta que la actividad rinda más de lo que cuesta.', 'Mejora el margen de explotación.']
    },
    // ---------------- Liquidez ----------------
    liquidez: {
      ref: 'Entre 1,5 y 2 (por debajo de 1 hay riesgo de no llegar a los pagos).',
      bien: 'Puedes atender los pagos del año con lo que cobrarás y venderás: buen momento para pedir descuentos por pronto pago a proveedores.',
      acciones: ['Pasa deuda de corto a largo plazo (préstamo a varios años en lugar de póliza).', 'Cobra antes a tus clientes: factura al momento y reclama los vencidos.', 'Si eres sociedad, valora una aportación de los socios o no repartir dividendos este año.'],
      nota: (v) => (v > 2 ? 'Está por encima de 2: puede haber dinero ocioso que podría rendir más (invertir, amortizar deuda cara o negociar descuentos por pronto pago).' : null)
    },
    prueba_acida: {
      ref: 'Alrededor de 1 (por debajo de 0,7, riesgo).',
      bien: 'Puedes pagar las deudas a corto sin depender de vender el almacén.',
      acciones: ['Reduce el almacén: liquida el material que no rota.', 'Cobra antes a tus clientes.', 'Alarga los plazos de las deudas a corto.']
    },
    disponibilidad: {
      ref: 'Alrededor de 0,3 (por debajo de 0,1, riesgo).',
      bien: 'Tienes dinero en el banco para imprevistos sin tener que pedir crédito.',
      acciones: ['Haz una previsión de cobros y pagos de los próximos 3 meses.', 'Reclama los cobros pendientes y ofrece pago con tarjeta o domiciliación.', 'Ten una póliza de crédito pactada solo como reserva, no para el día a día.']
    },
    fondo_maniobra: {
      ref: 'Positivo.',
      bien: 'Tienes colchón: lo que vas a cobrar a corto supera lo que debes pagar a corto.',
      acciones: ['Convierte deuda a corto en préstamo a largo plazo.', 'No pagues inversiones (vehículos, maquinaria) con dinero del día a día: usa financiación a largo.', 'Refuerza los fondos propios (no repartir beneficios, aportación de socios).']
    },
    fondo_maniobra_pc: {
      ref: 'Entre 0,5 y 1.',
      bien: 'El colchón es proporcionado a tus deudas a corto.',
      acciones: ['Alarga los plazos de la deuda.', 'Mejora el cobro a clientes.', 'Reinvierte beneficios en el negocio en lugar de repartirlos.']
    },
    nof: { ref: SIN_RANGO },
    fm_menos_nof: {
      ref: 'Positivo.',
      bien: 'La actividad diaria se financia con recursos estables, no con crédito a corto.',
      acciones: ['Reduce lo que necesita la actividad: cobra antes y ten menos almacén.', 'Pide financiación a largo plazo para cubrir el hueco en lugar de pólizas.', 'Negocia con proveedores pagar a 60 días (el máximo legal).']
    },
    // ---------------- Endeudamiento y solvencia ----------------
    endeudamiento: {
      ref: 'Entre el 40 % y el 60 % (por encima del 70 %, riesgo).',
      bien: 'La deuda está en una proporción sana respecto a tus fondos propios: los bancos lo verán bien si necesitas financiación.',
      acciones: ['No asumas deuda nueva hasta bajar la actual.', 'Destina parte del beneficio a devolver deuda y a reforzar fondos propios.', 'Si eres sociedad, valora una ampliación de capital o una aportación de socios.'],
      nota: (v) => (v < 0.4 ? 'Por debajo del 40 %: casi todo se financia con dinero propio. Es seguro, pero quizá podrías crecer con algo de deuda barata.' : null)
    },
    autonomia: {
      ref: 'A partir de 0,67 (el ideal del libro está entre 0,7 y 1,5).',
      bien: 'Dependes poco de los acreedores: tienes margen para negociar con bancos.',
      acciones: ['Reinvierte beneficios en lugar de repartirlos.', 'Reduce la deuda con lo que genera el negocio.', 'Si eres sociedad, refuerza el capital.']
    },
    solvencia: {
      ref: 'A partir de 1,5 (nunca por debajo de 1).',
      bien: 'Los bienes del negocio cubren con holgura todas sus deudas.',
      acciones: ['Reduce deudas antes de asumir otras nuevas.', 'Refuerza los fondos propios.', 'Revisa si hay pérdidas acumuladas que compensar.']
    },
    calidad_deuda: {
      ref: 'Hasta el 60 % de la deuda a corto plazo.',
      bien: 'La mayor parte de tu deuda vence a largo plazo: menos presión de pagos en el año.',
      acciones: ['Refinancia la deuda a corto en un préstamo a largo.', 'Evita usar pólizas y tarjetas para financiar inversiones.', 'Negocia aplazamientos con proveedores y acreedores.']
    },
    cobertura_inmovilizado: {
      ref: '1 o más.',
      bien: 'Tus bienes duraderos están financiados con dinero estable, como debe ser.',
      acciones: ['Pasa a largo plazo la financiación de las inversiones que hiciste con dinero a corto.', 'Refuerza los fondos propios.', 'Vende el inmovilizado que no usas.']
    },
    cobertura_intereses: {
      ref: 'A partir de 3 (por debajo de 1,5, riesgo).',
      bien: 'La actividad cubre los intereses con holgura.',
      acciones: ['Renegocia el tipo de interés o cambia de entidad.', 'Amortiza anticipadamente la deuda más cara.', 'Mejora el resultado de la actividad.']
    },
    deuda_neta_ebitda: {
      ref: 'Hasta 3 años (más de 4,5, riesgo).',
      bien: 'Podrías devolver tu deuda bancaria en pocos años con lo que genera el negocio: tienes capacidad para financiarte si lo necesitas.',
      acciones: ['No pidas más financiación hasta reducir la actual.', 'Destina el excedente de caja a devolver deuda.', 'Mejora el EBITDA (precios, costes).']
    },
    // ---------------- Ciclo de explotación ----------------
    periodo_almacen: { ref: SIN_RANGO },
    rotacion_existencias: { ref: SIN_RANGO },
    periodo_cobro: {
      ref: 'Hasta 60 días (plazo máximo legal entre empresas).',
      bien: 'Cobras a tiempo: tu dinero no se queda parado en los clientes.',
      acciones: ['Factura en cuanto entregas y pon la fecha de vencimiento en la factura.', 'Ofrece domiciliación, tarjeta o un pequeño descuento por pronto pago.', 'Reclama los vencidos a los pocos días y valora pedir anticipos en trabajos grandes.']
    },
    periodo_pago: {
      ref: 'Hasta 60 días (plazo máximo legal entre empresas).',
      bien: 'Pagas en plazo: buena relación con proveedores y margen para negociar.',
      acciones: ['Haz una previsión de pagos para no retrasarte: pasar de 60 días incumple la ley de morosidad.', 'Negocia calendarios de pago con los proveedores a los que debes más.', 'Si te falta caja, busca financiación a largo en lugar de retrasar pagos.']
    },
    ciclo_maduracion: { ref: SIN_RANGO },
    ciclo_caja: { ref: SIN_RANGO },
    // ---------------- Autofinanciación y flujos ----------------
    cash_flow: {
      ref: 'Positivo.',
      bien: 'El negocio genera recursos para devolver deuda, invertir o repartir.',
      acciones: ['Mejora el margen de la actividad.', 'Reduce gastos que no aportan ventas.', 'Revisa si conviene aplazar inversiones hasta recuperar la generación de caja.']
    },
    cash_flow_ventas: {
      ref: 'A partir del 5 %.',
      bien: 'Cada euro vendido deja recursos suficientes para crecer con fondos propios.',
      acciones: ['Sube márgenes por precio o compras.', 'Controla los gastos generales.', 'Evita ventas con margen negativo.']
    },
    cash_flow_activo: { ref: SIN_RANGO },
    flujo_caja_libre: { ref: SIN_RANGO },
    // ---------------- Crecimiento ----------------
    crecimiento_ventas: {
      ref: 'Que crezcan respecto al periodo anterior.',
      bien: 'Las ventas crecen: es buen momento para consolidar clientes y revisar precios.',
      acciones: ['Analiza qué clientes o productos han caído y por qué.', 'Contacta con clientes antiguos y ofrece servicios complementarios a los actuales.', 'Revisa tu presencia comercial (web, redes, recomendaciones).']
    },
    crecimiento_ebitda: { ref: SIN_RANGO },
    crecimiento_activo: { ref: SIN_RANGO },
    apalancamiento_operativo: { ref: SIN_RANGO },
    // ---------------- Riesgo ----------------
    z_amat: {
      ref: 'Positivo.',
      bien: 'El indicador estadístico no anticipa problemas graves.',
      acciones: ['Habla con tu asesora cuanto antes para revisar liquidez, deuda y resultados.', 'Prepara un plan de tesorería a 6 meses.', 'Refuerza los fondos propios y reduce la deuda a corto.']
    }
  };

  const VEREDICTO = { verde: 'bien', ambar: 'a vigilar', rojo: 'a mejorar' };

  function fmt(v, u) {
    if (v == null || !isFinite(v)) return '—';
    if (u === '%') return (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %';
    if (u === '€') return Number(v).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
    if (u === 'días') return Math.round(v) + ' días';
    return Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2, useGrouping: 'always' });
  }

  const minus = (t) => t.charAt(0).toLowerCase() + t.slice(1);

  /** Rango, veredicto y acciones de un indicador de Ratios.calcular(). */
  function evaluar(r) {
    const gu = GUIA[r.clave] || { ref: SIN_RANGO };
    const veredicto = r.valor == null ? null : VEREDICTO[r.semaforo] || null;
    const nota = r.valor != null && gu.nota ? gu.nota(r.valor) : null;
    const tuyo = fmt(r.valor, r.unidad);
    return {
      clave: r.clave, nombre: r.nombre, grupo: r.grupo, valor: r.valor, unidad: r.unidad, semaforo: r.semaforo,
      referencia: gu.ref,
      veredicto,
      frase: veredicto ? `Lo recomendable: ${minus(gu.ref).replace(/\.$/, '')}. ${gu.etiqueta || 'El tuyo'}: ${tuyo} → ${veredicto}.` : `${gu.ref} ${gu.etiqueta || 'El tuyo'}: ${tuyo}.`,
      bien: r.semaforo === 'verde' ? gu.bien || null : null,
      acciones: r.semaforo === 'rojo' || r.semaforo === 'ambar' ? gu.acciones || [] : [],
      nota
    };
  }

  // Bloques de cada resumen
  const BLOQUES_BALANCE = ['Liquidez', 'Endeudamiento y solvencia', 'Ciclo de explotación', 'Riesgo de insolvencia'];
  const BLOQUES_PYG = ['Márgenes y resultados', 'Rentabilidad', 'Autofinanciación y flujos de caja', 'Crecimiento'];

  function separar(evaluados) {
    const bien = [], mejorar = [];
    evaluados.forEach((e) => {
      if (e.semaforo === 'verde') bien.push(e);
      else if (e.semaforo === 'rojo' || e.semaforo === 'ambar') mejorar.push(e);
    });
    mejorar.sort((a, b) => (a.semaforo === b.semaforo ? 0 : a.semaforo === 'rojo' ? -1 : 1));   // primero lo rojo
    return { bien, mejorar };
  }

  /** Un resumen verde/rojo por cada bloque de indicadores. */
  function porBloque(lista) {
    const salida = [];
    lista.filter((r) => r.valor != null).forEach((r) => {
      let b = salida.find((x) => x.grupo === r.grupo);
      if (!b) salida.push(b = { grupo: r.grupo, indicadores: [] });
      b.indicadores.push(evaluar(r));
    });
    return salida.map((b) => ({ ...b, ...separar(b.indicadores) }));
  }

  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

  /** Resumen del balance: cómo está financiado el negocio y si llega a los pagos. */
  function resumenBalance(g, lista) {
    const ev = lista.filter((r) => r.valor != null && BLOQUES_BALANCE.includes(r.grupo)).map(evaluar);
    if (!ev.length || !g.activo_total) return null;
    const total = g.patrimonio_neto + g.pasivo_total;
    const frases = [
      `Tu negocio tiene ${fmt(g.activo_total, '€')} en bienes y derechos: ${pct(g.activo_no_corriente, g.activo_total)} % duraderos (inmovilizado) y ${pct(g.activo_corriente, g.activo_total)} % a corto plazo (almacén, clientes y bancos).`,
      `Se financia en un ${pct(g.patrimonio_neto, total)} % con dinero propio, un ${pct(g.pasivo_no_corriente, total)} % con deuda a largo plazo y un ${pct(g.pasivo_corriente, total)} % con deuda a corto plazo.`
    ];
    const graficos = [];
    if (g.activo_no_corriente >= 0 && g.activo_corriente >= 0) graficos.push({ titulo: 'Lo que tiene tu negocio', partes: [
      { nombre: 'Inmovilizado (duradero)', valor: (g.activo_no_corriente / g.activo_total) * 100, lineas: [fmt(g.activo_no_corriente, '€'), 'Locales, maquinaria, vehículos, equipos…'] },
      { nombre: 'Corto plazo (almacén, clientes y bancos)', valor: (g.activo_corriente / g.activo_total) * 100, lineas: [fmt(g.activo_corriente, '€'), 'Se convierte en dinero en menos de un año'] }] });
    if (total > 0 && g.patrimonio_neto >= 0) graficos.push({ titulo: 'Cómo se financia', partes: [
      { nombre: 'Dinero propio', valor: (g.patrimonio_neto / total) * 100, lineas: [fmt(g.patrimonio_neto, '€'), 'Capital, reservas y beneficios no repartidos'] },
      { nombre: 'Deuda a largo plazo', valor: (g.pasivo_no_corriente / total) * 100, lineas: [fmt(g.pasivo_no_corriente, '€'), 'Se devuelve en más de un año'] },
      { nombre: 'Deuda a corto plazo', valor: (g.pasivo_corriente / total) * 100, lineas: [fmt(g.pasivo_corriente, '€'), 'Se paga en menos de un año'] }] });
    return { titulo: 'Resumen del balance', frases, graficos, ...separar(ev) };
  }

  /** Resumen de la cuenta de pérdidas y ganancias: cuánto se vende, cuánto se gasta y qué queda. */
  function resumenPyG(g, lista) {
    const ev = lista.filter((r) => r.valor != null && BLOQUES_PYG.includes(r.grupo)).map(evaluar);
    const v = g.importe_neto_cifra_negocios;
    if (!ev.length || !v) return null;
    const p = (x) => pct(x, v);
    const frases = [
      `De cada 100 € que vendes, ${p(g.aprovisionamientos)} € se van en compras y materiales, ${p(g.gastos_personal)} € en personal y ${p(g.otros_gastos_explotacion)} € en otros gastos (alquileres, suministros, servicios…).`,
      g.resultado_ejercicio >= 0
        ? `Al final te quedan ${p(g.resultado_ejercicio)} € de beneficio por cada 100 € vendidos (${fmt(g.resultado_ejercicio, '€')} en total).`
        : `Al final pierdes ${Math.abs(p(g.resultado_ejercicio))} € por cada 100 € vendidos (${fmt(g.resultado_ejercicio, '€')} en total).`
    ];
    const graficos = [];
    const c = { compras: g.aprovisionamientos || 0, personal: g.gastos_personal || 0, otros: g.otros_gastos_explotacion || 0, beneficio: g.resultado_ejercicio || 0 };
    const resto = v - c.compras - c.personal - c.otros - c.beneficio;
    if (v > 0 && c.compras >= 0 && c.personal >= 0 && c.otros >= 0 && c.beneficio >= 0 && resto >= -0.01 * v) graficos.push({ titulo: 'De cada 100 € que vendes', unidad: '€', partes: [
      { nombre: 'Compras y materiales', valor: (c.compras / v) * 100, lineas: [fmt(c.compras, '€') + ' en el periodo'] },
      { nombre: 'Personal', valor: (c.personal / v) * 100, lineas: [fmt(c.personal, '€') + ' en el periodo'] },
      { nombre: 'Otros gastos', valor: (c.otros / v) * 100, lineas: [fmt(c.otros, '€') + ' en el periodo', 'Alquileres, suministros, servicios…'] },
      { nombre: 'Amortizaciones, intereses e impuestos', valor: (Math.max(0, resto) / v) * 100, lineas: [fmt(Math.max(0, resto), '€') + ' en el periodo'] },
      { nombre: 'Beneficio', valor: (c.beneficio / v) * 100, color: '#16a34a', lineas: [fmt(c.beneficio, '€') + ' en el periodo', 'Lo que te queda al final'] }] });
    return { titulo: 'Resumen de la cuenta de pérdidas y ganancias', frases, graficos, ...separar(ev) };
  }

  /** Todo junto, para pintar y para el asistente. */
  function diagnosticar(g, lista) {
    return { balance: resumenBalance(g, lista), pyg: resumenPyG(g, lista), bloques: porBloque(lista) };
  }

  /** Texto plano del diagnóstico (contexto del asistente o copia para la asesora). */
  function comoTexto(d) {
    const l = [];
    const sec = (r) => {
      if (!r) return;
      l.push(`${r.titulo}:`);
      r.frases.forEach((f) => l.push('  ' + f));
      r.bien.forEach((e) => l.push(`  ✔ ${e.nombre}: ${e.frase}`));
      r.mejorar.forEach((e) => l.push(`  ✘ ${e.nombre}: ${e.frase} Cómo mejorarlo: ${e.acciones.join(' ')}`));
    };
    sec(d.pyg);
    sec(d.balance);
    return l.join('\n');
  }

  // ---------------------------------------------------------------------------
  // HTML compartido por el CRM y el portal (clases diag-* en crm.css y portal.css)
  // ---------------------------------------------------------------------------
  const ESC = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Rangos numéricos de cada indicador (los mismos cortes que usa ratios.js con tramo/tramoInverso).
  // [corte rojo/verde, corte ámbar, true si «cuanto menos, mejor»]
  const RANGOS = {
    margen_ebitda: [0, 0.10], margen_explotacion: [0, 0.05], margen_neto: [0, 0.03], margen_seguridad: [0, 0.10],
    roa: [0, 0.05], roe: [0, 0.05], cash_flow_ventas: [0, 0.05],
    liquidez: [1, 1.5], prueba_acida: [0.7, 1], disponibilidad: [0.1, 0.3], fondo_maniobra_pc: [0, 0.5],
    autonomia: [0.43, 0.67], solvencia: [1, 1.5], cobertura_intereses: [1.5, 3],
    gastos_financieros_ventas: [0.03, 0.05, true], endeudamiento: [0.6, 0.7, true], calidad_deuda: [0.6, 0.8, true],
    deuda_neta_ebitda: [3, 4.5, true], periodo_cobro: [60, 90, true], periodo_pago: [60, 90, true]
  };

  /** Escala de colores rojo-ámbar-verde con una marca donde está el valor del cliente. */
  function medidor(e) {
    const rg = RANGOS[e.clave];
    if (!rg || e.valor == null || !isFinite(e.valor)) return '';
    const [a, b, inverso] = rg;
    const paso = Math.max(b - a, Math.abs(b) * 0.3);
    const lo = inverso ? 0 : (a > 0 ? 0 : a - paso), hi = b + paso;
    const pos = (v) => Math.min(97, Math.max(3, ((v - lo) / (hi - lo)) * 100));
    const pa = pos(a), pb = pos(b), pv = pos(e.valor);
    const zonas = inverso ? [['verde', pa], ['ambar', pb - pa], ['rojo', 100 - pb]] : [['rojo', pa], ['ambar', pb - pa], ['verde', 100 - pb]];
    const G = typeof globalThis !== 'undefined' && globalThis.Graficos;
    const tip = G ? G.tip(e.nombre, inverso
      ? [`Zona verde: hasta ${fmt(a, e.unidad)}`, `Zona ámbar: de ${fmt(a, e.unidad)} a ${fmt(b, e.unidad)}`, `Zona roja: más de ${fmt(b, e.unidad)}`, `El tuyo: ${fmt(e.valor, e.unidad)}`]
      : [`Zona roja: menos de ${fmt(a, e.unidad)}`, `Zona ámbar: de ${fmt(a, e.unidad)} a ${fmt(b, e.unidad)}`, `Zona verde: desde ${fmt(b, e.unidad)}`, `El tuyo: ${fmt(e.valor, e.unidad)}`]) : '';
    return `<div class="medidor"${tip} role="img" aria-label="${ESC(e.nombre)}: ${ESC(fmt(e.valor, e.unidad))}">` +
      `<div class="medidor-zonas">${zonas.map(([c, w]) => `<span class="z-${c}" style="width:${w.toFixed(1)}%"></span>`).join('')}</div>` +
      `<span class="medidor-marca m-${ESC(e.semaforo || 'gris')}" style="left:${pv.toFixed(1)}%"></span>` +
      `<div class="medidor-cortes"><span style="left:${pa.toFixed(1)}%">${ESC(fmt(a, e.unidad))}</span><span style="left:${pb.toFixed(1)}%">${ESC(fmt(b, e.unidad))}</span></div></div>`;
  }

  /** Tarjeta de un indicador: valor grande, veredicto, escala y explicación (el texto es el mismo de siempre). */
  function tarjeta(e, conAcciones) {
    return `<li class="ind ind-${ESC(e.semaforo || 'gris')}"><div class="ind-cab"><strong class="ind-nombre">${ESC(e.nombre)}.</strong>` +
      (e.veredicto ? `<span class="ind-pildora">${ESC(e.veredicto)}</span>` : '') + '</div>' +
      `<div class="ind-valor">${ESC(fmt(e.valor, e.unidad))}</div>${medidor(e)}` +
      `<p class="ind-frase">${ESC(e.frase)}${e.bien ? ` <span class="diag-uso">${ESC(e.bien)}</span>` : ''}${e.nota ? ` <em>${ESC(e.nota)}</em>` : ''}</p>` +
      (conAcciones && e.acciones.length ? `<details class="diag-detalle"><summary class="diag-como">Cómo mejorarlo:</summary><ul class="diag-acciones">${e.acciones.map((a) => `<li>${ESC(a)}</li>`).join('')}</ul></details>` : '') + '</li>';
  }

  /** Marcador del bloque: cuántos indicadores van bien, a vigilar y a mejorar. */
  function marcador(r) {
    const n = { verde: r.bien.length, ambar: r.mejorar.filter((e) => e.semaforo === 'ambar').length, rojo: r.mejorar.filter((e) => e.semaforo === 'rojo').length };
    const total = n.verde + n.ambar + n.rojo;
    if (!total) return '';
    const G = typeof globalThis !== 'undefined' && globalThis.Graficos;
    const nombres = { verde: 'Van bien', ambar: 'A vigilar', rojo: 'A mejorar' };
    const lista = (k) => (k === 'verde' ? r.bien : r.mejorar.filter((e) => e.semaforo === k)).map((e) => `${e.nombre}: ${fmt(e.valor, e.unidad)}`);
    return `<div class="marcador">${['verde', 'ambar', 'rojo'].filter((k) => n[k]).map((k) =>
      `<span class="mc-${k}" style="flex:${n[k]} 1 0"${G ? G.tip(`${nombres[k]}: ${n[k]} de ${total}`, lista(k)) : ''}><b>${n[k]}</b> ${ESC(nombres[k].toLowerCase())}</span>`).join('')}</div>`;
  }

  function htmlListas(r, vacioBien, vacioMejorar) {
    return marcador(r) + `<div class="diag-cols"><div class="diag-bien"><h4>Lo que va bien</h4>${r.bien.length ? `<ul class="ind-lista">${r.bien.map((e) => tarjeta(e, false)).join('')}</ul>` : `<p>${ESC(vacioBien)}</p>`}</div>` +
      `<div class="diag-mejorar"><h4>Lo que conviene mejorar</h4>${r.mejorar.length ? `<ul class="ind-lista">${r.mejorar.map((e) => tarjeta(e, true)).join('')}</ul>` : `<p>${ESC(vacioMejorar)}</p>`}</div></div>`;
  }

  /** Tarjeta de resumen del balance o de la cuenta de resultados. */
  function htmlResumen(r) {
    if (!r) return '';
    const G = typeof globalThis !== 'undefined' && globalThis.Graficos;
    const graf = G && r.graficos && r.graficos.length ? `<div class="diag-graficos">${r.graficos.map((x) => G.pila(x.partes, { titulo: x.titulo, unidad: x.unidad || '%' })).join('')}</div>` : '';
    return `<section class="diag diag-resumen"><div class="diag-intro"><div class="diag-textos"><h3>${ESC(r.titulo)}</h3>${r.frases.map((f) => `<p>${ESC(f)}</p>`).join('')}</div>${graf}</div>` +
      htmlListas(r, 'Ningún indicador de este bloque está en verde todavía.', 'Ningún indicador de este bloque está fuera de su rango recomendable.') + '</section>';
  }

  /** Resumen corto de un bloque (se pinta encima de sus indicadores). */
  function htmlBloque(b) {
    if (!b.bien.length && !b.mejorar.length) return '';
    // Compacto: los detalles de cada indicador ya están en sus tarjetas, justo debajo.
    const G = typeof globalThis !== 'undefined' && globalThis.Graficos;
    const ficha = (e) => `<li class="chip-ind ind-${ESC(e.semaforo)}"${G ? G.tip(e.nombre, [e.frase, ...(e.bien ? [e.bien] : [])]) : ''}><span>${ESC(e.nombre)}</span><b>${ESC(fmt(e.valor, e.unidad))}</b></li>`;
    return `<div class="diag diag-bloque">${marcador(b)}<div class="diag-cols">` +
      (b.bien.length ? `<div class="diag-bien"><h4>Lo que va bien</h4><ul class="chips-ind">${b.bien.map(ficha).join('')}</ul></div>` : '') +
      `<div class="diag-mejorar"><h4>Lo que conviene mejorar</h4>${b.mejorar.length ? `<ul class="ind-lista">${b.mejorar.map((e) => tarjeta(e, true)).join('')}</ul>` : '<p>Todo lo que tiene rango está dentro de lo recomendable.</p>'}</div></div></div>`;
  }

  return { htmlResumen, htmlBloque, RANGOS, medidor, GUIA, SIN_RANGO, evaluar, porBloque, resumenBalance, resumenPyG, diagnosticar, comoTexto, BLOQUES_BALANCE, BLOQUES_PYG };
});
