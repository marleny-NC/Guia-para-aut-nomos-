/*
 * Motor de ratios financieros · Negocios con Claridad (Fase 3)
 * -----------------------------------------------------------
 * Lógica pura (sin red ni DOM): se usa en el CRM (navegador) y en los tests.
 *
 *   1. leerSumasYSaldos(filas)  → lee la exportación de sumas y saldos (Shine u otro)
 *   2. agrupar(cuentas)         → agrupa cada cuenta en las partidas del balance y de
 *                                 la cuenta de pérdidas y ganancias del PGC y comprueba
 *                                 que todo cuadra
 *   3. calcular(agregados, ...) → ratios con fórmula, fuente y semáforo
 *
 * Criterio de signos: saldo = debe − haber (deudor positivo, acreedor negativo).
 * Fuentes de la clasificación: Plan General de Contabilidad, RD 1514/2007
 * (BOE-A-2007-19884) y PGC de PYMES, RD 1515/2007 (BOE-A-2007-19966): cuadro de
 * cuentas (4ª parte) y modelos de balance y PyG (3ª parte), texto consolidado.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Ratios = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 'pgc2007-v1';
  const TOLERANCIA = 1; // euros de diferencia admitidos por redondeos

  const FUENTE = {
    pgc: 'Plan General de Contabilidad (RD 1514/2007, BOE-A-2007-19884) y PGC de PYMES (RD 1515/2007, BOE-A-2007-19966), modelos de balance y PyG',
    bde: 'Banco de España, Central de Balances: definiciones de ratios',
    morosidad: 'Ley 3/2004 de lucha contra la morosidad, art. 4 (BOE-A-2004-21614): plazo máximo legal de pago de 60 días',
    lsc: 'Ley de Sociedades de Capital, RDLeg 1/2010, art. 363.1.e (BOE-A-2010-10544)',
    despacho: 'Umbral orientativo del despacho (no es una norma)'
  };

  // ---------------------------------------------------------------------------
  // 1. LECTURA DE LA EXPORTACIÓN DE SUMAS Y SALDOS
  // ---------------------------------------------------------------------------
  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

  /** Convierte "1.234,56", "-1.234,56", "(1.234,56)", 1234.56 o "1234.56" en número. */
  function importe(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    let s = String(v).trim().replace(/[€\s]/g, '');
    let signo = 1;
    if (/^\(.*\)$/.test(s)) { signo = -1; s = s.slice(1, -1); }
    if (/-$/.test(s)) { signo = -signo; s = s.slice(0, -1); }
    if (/^-/.test(s)) { signo = -signo; s = s.slice(1); }
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^\d+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    const n = Number(s);
    return isFinite(n) ? signo * n : NaN;
  }

  /** Extrae el código de cuenta del principio de la celda ("4300001 Cliente X" → "4300001"). */
  function codigoCuenta(v) {
    if (v == null) return null;
    let s = String(v).trim();
    if (/^\d+(\.\d+)+$/.test(s) && typeof v === 'string') s = s.replace(/\./g, ''); // 430.0.001
    const m = s.match(/^(\d{1,15})(?:\s+|$|[-–·.]\s*)(.*)$/);
    return m ? { codigo: m[1], resto: m[2].trim() } : null;
  }

  function buscarCabecera(filas) {
    for (let i = 0; i < Math.min(filas.length, 40); i++) {
      const c = (filas[i] || []).map(norm);
      if (c.some((x) => /cuenta|codigo|^cta/.test(x)) && c.some((x) => /saldo|debe|haber/.test(x))) return i;
    }
    return -1;
  }

  /**
   * filas: matriz de celdas (como XLSX.utils.sheet_to_json(hoja, {header: 1})).
   * Devuelve { cuentas: [{cuenta, descripcion, debe, haber, saldo}], avisos, metodo }.
   */
  function leerSumasYSaldos(filas) {
    const avisos = [];
    const h = buscarCabecera(filas);
    if (h < 0) return { cuentas: [], avisos: ['No encuentro la fila de títulos (debe tener una columna «Cuenta» y otra de «Saldo» o «Debe/Haber»).'], metodo: null };
    const cab = filas[h].map(norm);
    const col = (re, excluir) => cab.findIndex((x, i) => re.test(x) && !(excluir || []).includes(i));
    const cDesc = col(/descrip|nombre|titulo|concepto/);
    const cCuenta = col(/cuenta|codigo|^cta/, [cDesc]);
    const cSD = col(/saldo.*deud/);
    const cSA = col(/saldo.*acre/);
    const cSaldo = (() => { const f = col(/saldo.*(final|actual|cierre)/); return f >= 0 ? f : col(/^saldo$|^saldo\s*\(|^saldo total/); })();
    const cSaldoIni = col(/saldo.*(inicial|anterior|apertura)/);
    const cDebe = col(/debe/, [cSD, cSA, cSaldo, cSaldoIni]);
    const cHaber = col(/haber/, [cSD, cSA, cSaldo, cSaldoIni]);
    const cDH = col(/^d\/h$|^signo$|^dh$/);

    let metodo;
    if (cSD >= 0 && cSA >= 0) metodo = 'saldo_deudor_acreedor';
    else if (cSaldo >= 0) metodo = cDH >= 0 ? 'saldo_con_dh' : 'saldo';
    else if (cDebe >= 0 && cHaber >= 0) metodo = cSaldoIni >= 0 ? 'inicial_mas_movimientos' : 'debe_menos_haber';
    else return { cuentas: [], avisos: ['No encuentro columnas de saldo ni de debe/haber.'], metodo: null };

    const leidas = [];
    for (let i = h + 1; i < filas.length; i++) {
      const f = filas[i] || [];
      const cc = codigoCuenta(f[cCuenta]);
      if (!cc) continue; // totales, líneas en blanco, títulos
      const num = (c) => (c >= 0 ? importe(f[c]) : 0);
      const debe = num(cDebe), haber = num(cHaber);
      let saldo;
      if (metodo === 'saldo_deudor_acreedor') saldo = Math.abs(num(cSD)) - Math.abs(num(cSA));
      else if (metodo === 'saldo_con_dh') saldo = Math.abs(num(cSaldo)) * (/^h|acre/i.test(String(f[cDH] || '').trim()) ? -1 : 1);
      else if (metodo === 'saldo') saldo = num(cSaldo);
      else if (metodo === 'inicial_mas_movimientos') saldo = num(cSaldoIni) + debe - haber;
      else saldo = debe - haber;
      if ([debe, haber, saldo].some(Number.isNaN)) { avisos.push(`Fila ${i + 1}: importe ilegible en la cuenta ${cc.codigo}.`); continue; }
      leidas.push({ cuenta: cc.codigo, descripcion: (cDesc >= 0 ? String(f[cDesc] || '').trim() : '') || cc.resto, debe, haber, saldo, fila: i + 1 });
    }

    // Una sola columna «Saldo»: averiguar si el programa pone el acreedor en positivo.
    if (metodo === 'saldo') {
      const conDH = leidas.filter((c) => c.debe || c.haber);
      let invertir;
      if (conDH.length) {
        const directo = conDH.filter((c) => Math.abs(c.saldo - (c.debe - c.haber)) < 0.01).length;
        const inverso = conDH.filter((c) => Math.abs(c.saldo + (c.debe - c.haber)) < 0.01).length;
        invertir = inverso > directo;
      } else {
        // Sin debe/haber: las cuentas de los grupos 1 y 7 son normalmente acreedoras.
        const acreedoras = leidas.filter((c) => /^[17]/.test(c.cuenta) && c.saldo);
        invertir = acreedoras.length > 0 && acreedoras.filter((c) => c.saldo > 0).length > acreedoras.length / 2;
        avisos.push('El archivo solo trae la columna «Saldo»: he deducido el signo por las cuentas de los grupos 1 y 7. Revisa que el balance cuadre.');
      }
      if (invertir) leidas.forEach((c) => { c.saldo = -c.saldo; });
    }

    // Quedarse solo con las cuentas de último nivel (si vienen el grupo «430» y la
    // subcuenta «4300001», sumar las dos contaría el saldo dos veces).
    const prefijos = new Set();
    leidas.forEach((c) => { for (let n = 1; n < c.cuenta.length; n++) prefijos.add(c.cuenta.slice(0, n)); });
    const porCodigo = new Map();
    let descartadas = 0;
    for (const c of leidas) {
      if (prefijos.has(c.cuenta)) { descartadas++; continue; }
      if (porCodigo.has(c.cuenta)) {
        const p = porCodigo.get(c.cuenta);
        p.debe += c.debe; p.haber += c.haber; p.saldo += c.saldo;
        avisos.push(`La cuenta ${c.cuenta} aparece más de una vez: he sumado sus importes.`);
      } else porCodigo.set(c.cuenta, { ...c });
    }
    if (descartadas) avisos.push(`${descartadas} líneas eran totales de grupo o subgrupo y no se han sumado (se usan sus subcuentas).`);
    const cuentas = [...porCodigo.values()].map((c) => ({ ...c, debe: red(c.debe), haber: red(c.haber), saldo: red(c.saldo) }));
    return { cuentas, avisos, metodo };
  }

  // ---------------------------------------------------------------------------
  // 2. CLASIFICACIÓN DE CUENTAS SEGÚN EL PGC
  // ---------------------------------------------------------------------------
  // Partidas del balance (A = activo, N = patrimonio neto, P = pasivo) y de la
  // cuenta de pérdidas y ganancias (R). Se aplica el prefijo más largo.
  const PARTIDA = {
    anc: ['A', 'Activo no corriente'], existencias: ['A', 'Existencias'], clientes: ['A', 'Clientes por ventas y prestación de servicios'],
    deudores_otros: ['A', 'Otros deudores'], ifcp: ['A', 'Inversiones financieras a corto plazo'],
    otros_ac: ['A', 'Periodificaciones y activos mantenidos para la venta'], tesoreria: ['A', 'Efectivo y otros activos líquidos'],
    capital: ['N', 'Capital'], pn_otros: ['N', 'Reservas y otras partidas de patrimonio neto'],
    pnc_fin: ['P', 'Deudas financieras a largo plazo'], pnc_otros: ['P', 'Otros pasivos a largo plazo'],
    pc_fin: ['P', 'Deudas financieras a corto plazo'], proveedores: ['P', 'Proveedores y acreedores comerciales'],
    pc_otros: ['P', 'Otros pasivos a corto plazo'],
    incn: ['R', 'Importe neto de la cifra de negocios'], aprov: ['R', 'Aprovisionamientos'],
    otros_ing_expl: ['R', 'Otros ingresos de explotación'], personal: ['R', 'Gastos de personal'],
    otros_gastos_expl: ['R', 'Otros gastos de explotación'], amort: ['R', 'Amortización del inmovilizado'],
    det_inmov: ['R', 'Deterioro y resultado por enajenaciones del inmovilizado'], otros_expl: ['R', 'Otros resultados de explotación'],
    ing_fin: ['R', 'Ingresos financieros'], gast_fin: ['R', 'Gastos financieros'], otros_fin: ['R', 'Otros resultados financieros'],
    impuesto: ['R', 'Impuesto sobre beneficios']
  };

  const MAPA = [
    // Grupo 1: financiación básica
    ['100', 'capital'], ['101', 'capital'], ['102', 'capital'], ['10', 'pn_otros'], ['11', 'pn_otros'], ['12', 'pn_otros'],
    ['13', 'pn_otros'], ['14', 'pnc_otros'], ['15', 'pnc_fin'], ['16', 'pnc_fin'], ['17', 'pnc_fin'], ['173', 'pnc_otros'],
    ['18', 'pnc_otros'], ['19', 'pn_otros'],
    // Grupos 2 y 3: inmovilizado (amortizaciones y deterioros restan) y existencias
    ['2', 'anc'], ['3', 'existencias'],
    // Grupo 4: acreedores y deudores comerciales
    ['40', 'proveedores'], ['407', 'existencias'], ['41', 'proveedores'],
    ['43', 'clientes'], ['438', 'pc_otros'], ['44', 'deudores_otros'],
    ['460', 'deudores_otros'], ['465', 'pc_otros'], ['466', 'pc_otros'],
    ['470', 'deudores_otros'], ['471', 'deudores_otros'], ['472', 'deudores_otros'], ['473', 'deudores_otros'],
    ['474', 'anc'], ['475', 'pc_otros'], ['476', 'pc_otros'], ['477', 'pc_otros'], ['479', 'pnc_otros'],
    ['480', 'otros_ac'], ['485', 'pc_otros'], ['490', 'clientes'], ['493', 'deudores_otros'], ['499', 'pc_otros'],
    // Grupo 5: cuentas financieras
    ['50', 'pc_fin'], ['51', 'pc_fin'], ['52', 'pc_fin'], ['523', 'pc_otros'], ['526', 'pc_otros'], ['529', 'pc_otros'],
    ['53', 'ifcp'], ['54', 'ifcp'], ['550', 'pn_otros'], ['556', 'pc_otros'], ['557', 'pn_otros'], ['558', 'deudores_otros'],
    ['560', 'pc_otros'], ['561', 'pc_otros'], ['565', 'ifcp'], ['566', 'ifcp'], ['567', 'otros_ac'], ['568', 'pc_otros'], ['569', 'pc_otros'],
    ['57', 'tesoreria'], ['58', 'otros_ac'], ['585', 'pc_otros'], ['586', 'pc_otros'], ['587', 'pc_otros'], ['588', 'pc_otros'], ['589', 'pc_otros'],
    ['59', 'ifcp'], ['599', 'otros_ac'],
    // Grupo 6: compras y gastos
    ['60', 'aprov'], ['61', 'aprov'], ['62', 'otros_gastos_expl'], ['63', 'otros_gastos_expl'],
    ['630', 'impuesto'], ['633', 'impuesto'], ['638', 'impuesto'], ['64', 'personal'], ['65', 'otros_gastos_expl'],
    ['66', 'gast_fin'], ['663', 'otros_fin'], ['666', 'otros_fin'], ['667', 'otros_fin'], ['668', 'otros_fin'],
    ['670', 'det_inmov'], ['671', 'det_inmov'], ['672', 'det_inmov'], ['673', 'otros_fin'], ['675', 'otros_fin'], ['678', 'otros_expl'],
    ['68', 'amort'], ['690', 'det_inmov'], ['691', 'det_inmov'], ['692', 'det_inmov'], ['693', 'aprov'],
    ['694', 'otros_gastos_expl'], ['695', 'otros_gastos_expl'], ['696', 'otros_fin'], ['697', 'otros_fin'], ['698', 'otros_fin'], ['699', 'otros_fin'],
    // Grupo 7: ventas e ingresos
    ['70', 'incn'], ['71', 'otros_expl'], ['73', 'otros_expl'], ['74', 'otros_ing_expl'], ['746', 'otros_expl'], ['75', 'otros_ing_expl'],
    ['76', 'ing_fin'], ['763', 'otros_fin'], ['766', 'otros_fin'], ['768', 'otros_fin'],
    ['770', 'det_inmov'], ['771', 'det_inmov'], ['772', 'det_inmov'], ['773', 'otros_fin'], ['775', 'otros_fin'], ['778', 'otros_expl'],
    ['790', 'det_inmov'], ['791', 'det_inmov'], ['792', 'det_inmov'], ['793', 'aprov'], ['794', 'otros_gastos_expl'],
    ['795', 'otros_expl'], ['7954', 'otros_gastos_expl'], ['796', 'otros_fin'], ['797', 'otros_fin'], ['798', 'otros_fin'], ['799', 'otros_fin'],
    // Grupos 8 y 9: ingresos y gastos imputados directamente al patrimonio neto
    ['8', 'pn_otros'], ['9', 'pn_otros']
  ].sort((a, b) => b[0].length - a[0].length);

  // Cuentas que van al activo o al pasivo según su saldo (PGC, 4ª parte).
  const SEGUN_SALDO = [['57', 'tesoreria', 'pc_fin'], ['551', 'deudores_otros', 'pc_otros'], ['552', 'deudores_otros', 'pc_otros'],
    ['553', 'deudores_otros', 'pc_otros'], ['554', 'deudores_otros', 'pc_otros'], ['555', 'deudores_otros', 'pc_otros'],
    ['559', 'ifcp', 'pc_otros'], ['4709', 'deudores_otros', 'pc_otros']];

  function partidaDe(cuenta, saldo) {
    for (const [p, deudor, acreedor] of SEGUN_SALDO) if (cuenta.startsWith(p)) return saldo >= 0 ? deudor : acreedor;
    for (const [p, partida] of MAPA) if (cuenta.startsWith(p)) return partida;
    return null;
  }

  const red = (n) => Math.round(n * 100) / 100;

  /**
   * cuentas: [{cuenta, saldo, debe?, haber?}] (saldo = debe − haber).
   * Devuelve { agregados, partidas, cuadre, sin_clasificar, tiene_balance, tiene_pyg }.
   */
  function agrupar(cuentas) {
    const p = Object.fromEntries(Object.keys(PARTIDA).map((k) => [k, 0]));
    const sinClasificar = [];
    let sumaDebe = 0, sumaHaber = 0, sumaSaldos = 0, hayDebeHaber = false;
    for (const c of cuentas) {
      const s = Number(c.saldo) || 0;
      sumaSaldos += s;
      if (c.debe || c.haber) { hayDebeHaber = true; sumaDebe += Number(c.debe) || 0; sumaHaber += Number(c.haber) || 0; }
      let partida = partidaDe(String(c.cuenta), s);
      if (!partida) {
        if (!s) continue;
        partida = /^[67]/.test(c.cuenta) ? (s > 0 ? 'otros_gastos_expl' : 'otros_ing_expl') : (s > 0 ? 'deudores_otros' : 'pc_otros');
        sinClasificar.push({ cuenta: c.cuenta, descripcion: c.descripcion || '', saldo: s, enviada_a: PARTIDA[partida][1] });
      }
      // Activo: saldo deudor suma. Patrimonio neto, pasivo y resultados: saldo acreedor suma.
      p[partida] += PARTIDA[partida][0] === 'A' ? s : -s;
    }
    Object.keys(p).forEach((k) => { p[k] = red(p[k]); });

    const g = {};
    // Cuenta de pérdidas y ganancias (modelo del PGC). Gastos en positivo.
    g.importe_neto_cifra_negocios = p.incn;
    g.aprovisionamientos = red(-p.aprov);
    g.otros_ingresos_explotacion = p.otros_ing_expl;
    g.gastos_personal = red(-p.personal);
    g.otros_gastos_explotacion = red(-p.otros_gastos_expl);
    g.amortizaciones = red(-p.amort);
    g.deterioro_enajenaciones_inmovilizado = p.det_inmov; // resultado: negativo = pérdida
    g.otros_resultados_explotacion = p.otros_expl;
    g.resultado_explotacion = red(p.incn + p.aprov + p.otros_ing_expl + p.personal + p.otros_gastos_expl + p.amort + p.det_inmov + p.otros_expl);
    g.ebitda = red(g.resultado_explotacion - p.amort - p.det_inmov);
    g.ingresos_financieros = p.ing_fin;
    g.gastos_financieros = red(-p.gast_fin);
    g.otros_resultados_financieros = p.otros_fin;
    g.resultado_financiero = red(p.ing_fin + p.gast_fin + p.otros_fin);
    g.resultado_antes_impuestos = red(g.resultado_explotacion + g.resultado_financiero);
    g.impuesto_beneficios = red(-p.impuesto);
    g.resultado_ejercicio = red(g.resultado_antes_impuestos + p.impuesto);

    // Balance. El resultado aún no traspasado a la cuenta 129 forma parte del patrimonio neto.
    g.activo_no_corriente = p.anc;
    g.existencias = p.existencias;
    g.clientes_comerciales = p.clientes;
    g.deudores = red(p.clientes + p.deudores_otros);
    g.inversiones_financieras_cp = p.ifcp;
    g.otros_activos_corrientes = p.otros_ac;
    g.tesoreria = p.tesoreria;
    g.activo_corriente = red(p.existencias + p.clientes + p.deudores_otros + p.ifcp + p.otros_ac + p.tesoreria);
    g.activo_total = red(g.activo_no_corriente + g.activo_corriente);
    g.capital_social = p.capital;
    g.patrimonio_neto = red(p.capital + p.pn_otros + g.resultado_ejercicio);
    g.pasivo_no_corriente = red(p.pnc_fin + p.pnc_otros);
    g.proveedores_comerciales = p.proveedores;
    g.pasivo_corriente = red(p.pc_fin + p.proveedores + p.pc_otros);
    g.deuda_financiera = red(p.pnc_fin + p.pc_fin);
    g.pasivo_total = red(g.pasivo_no_corriente + g.pasivo_corriente);

    const diferencia = red(g.activo_total - g.patrimonio_neto - g.pasivo_total);
    const cuadre = {
      cuadra: Math.abs(diferencia) <= TOLERANCIA && (!hayDebeHaber || Math.abs(sumaDebe - sumaHaber) <= TOLERANCIA),
      diferencia_balance: diferencia,
      suma_debe: hayDebeHaber ? red(sumaDebe) : null,
      suma_haber: hayDebeHaber ? red(sumaHaber) : null,
      suma_saldos: red(sumaSaldos)
    };
    const tieneBalance = cuentas.some((c) => /^[1-5]/.test(c.cuenta) && Number(c.saldo));
    const tienePyg = cuentas.some((c) => /^[67]/.test(c.cuenta) && Number(c.saldo));
    return { agregados: g, partidas: p, cuadre, sin_clasificar: sinClasificar, tiene_balance: tieneBalance, tiene_pyg: tienePyg };
  }

  // ---------------------------------------------------------------------------
  // 3. RATIOS
  // ---------------------------------------------------------------------------
  const div = (a, b) => (b && isFinite(a) && isFinite(b) ? a / b : null);
  const tramo = (v, rojoHasta, ambarHasta) => (v == null ? null : v < rojoHasta ? 'rojo' : v < ambarHasta ? 'ambar' : 'verde');
  const tramoInverso = (v, verdeHasta, ambarHasta) => (v == null ? null : v <= verdeHasta ? 'verde' : v <= ambarHasta ? 'ambar' : 'rojo');

  /**
   * agregados: salida de agrupar().agregados (o una fila de estados_financieros).
   * opciones: { dias, forma_juridica, anterior: agregados del periodo anterior, dias_anterior }
   * Devuelve [{clave, nombre, valor, unidad, semaforo, formula, explicacion, fuente, umbral, anterior, variacion}]
   */
  function calcular(g, opciones = {}) {
    const dias = opciones.dias || 365;
    const anual = 365 / dias; // las rentabilidades de un trimestre se pasan a base anual
    const conBalance = opciones.tiene_balance !== false && (g.activo_total || g.pasivo_total || g.patrimonio_neto);
    const ventas = g.importe_neto_cifra_negocios;
    const lista = [];
    const r = (clave, nombre, valor, unidad, semaforo, formula, explicacion, fuente, umbral) =>
      lista.push({ clave, nombre, valor: valor == null || !isFinite(valor) ? null : Math.round(valor * 10000) / 10000, unidad, semaforo, formula, explicacion, fuente, umbral });

    // Márgenes (cuenta de pérdidas y ganancias)
    const mb = div(ventas - g.aprovisionamientos, ventas);
    r('margen_bruto', 'Margen bruto', mb, '%', null, '(Cifra de negocios − Aprovisionamientos) ÷ Cifra de negocios',
      'De cada 100 € que vendes, lo que queda después de pagar la mercancía y materiales.', FUENTE.pgc);
    r('ebitda', 'EBITDA (resultado bruto de explotación)', g.ebitda, '€', g.ebitda == null ? null : g.ebitda < 0 ? 'rojo' : 'verde',
      'Resultado de explotación + Amortizaciones + Deterioro y resultado por enajenación del inmovilizado',
      'Lo que genera el negocio con su actividad antes de amortizaciones, intereses e impuestos.', FUENTE.bde);
    r('margen_ebitda', 'Margen EBITDA', div(g.ebitda, ventas), '%', tramo(div(g.ebitda, ventas), 0, 0.10), 'EBITDA ÷ Cifra de negocios',
      'Qué parte de las ventas se convierte en beneficio de la actividad, antes de amortizar e intereses.', FUENTE.bde, 'Rojo < 0 %, ámbar < 10 %');
    r('margen_explotacion', 'Margen de explotación', div(g.resultado_explotacion, ventas), '%', tramo(div(g.resultado_explotacion, ventas), 0, 0.05),
      'Resultado de explotación ÷ Cifra de negocios', 'Beneficio de la actividad por cada euro vendido.', FUENTE.pgc, 'Rojo < 0 %, ámbar < 5 %');
    r('margen_neto', 'Margen neto', div(g.resultado_ejercicio, ventas), '%', tramo(div(g.resultado_ejercicio, ventas), 0, 0.05),
      'Resultado del ejercicio ÷ Cifra de negocios', 'Beneficio final, después de intereses e impuestos, por cada euro vendido.', FUENTE.pgc, 'Rojo < 0 %, ámbar < 5 %');
    r('peso_personal', 'Peso de los gastos de personal', div(g.gastos_personal, ventas), '%', null, 'Gastos de personal ÷ Cifra de negocios',
      'Cuánto de cada euro vendido se destina a sueldos y Seguridad Social.', FUENTE.bde);

    if (conBalance) {
      // Rentabilidad
      const roa = div(g.resultado_explotacion, g.activo_total);
      r('roa', 'Rentabilidad económica (ROA)' + (anual !== 1 ? ' anualizada' : ''), roa == null ? null : roa * anual, '%', tramo(roa == null ? null : roa * anual, 0, 0.05),
        'Resultado de explotación ÷ Activo total' + (anual !== 1 ? ' × 365 ÷ días del periodo' : ''),
        'Lo que rinden todos los bienes y derechos del negocio, se financien como se financien.', FUENTE.bde, 'Rojo < 0 %, ámbar < 5 %');
      const roe = g.patrimonio_neto > 0 ? div(g.resultado_ejercicio, g.patrimonio_neto) : null;
      r('roe', 'Rentabilidad financiera (ROE)' + (anual !== 1 ? ' anualizada' : ''), roe == null ? null : roe * anual, '%', tramo(roe == null ? null : roe * anual, 0, 0.05),
        'Resultado del ejercicio ÷ Patrimonio neto' + (anual !== 1 ? ' × 365 ÷ días del periodo' : '') + ' (solo si el patrimonio neto es positivo)',
        'Lo que rinde el dinero que han puesto los propietarios.', FUENTE.bde, 'Rojo < 0 %, ámbar < 5 %');

      // Liquidez
      const liq = div(g.activo_corriente, g.pasivo_corriente);
      r('liquidez', 'Liquidez general', liq, 'x', tramo(liq, 1, 1.5), 'Activo corriente ÷ Pasivo corriente',
        'Por cada euro que hay que pagar en menos de un año, cuántos euros hay para cobrar o vender en ese plazo.', FUENTE.bde, 'Rojo < 1, ámbar < 1,5');
      const acida = div(g.activo_corriente - g.existencias, g.pasivo_corriente);
      r('prueba_acida', 'Prueba ácida', acida, 'x', tramo(acida, 0.7, 1), '(Activo corriente − Existencias) ÷ Pasivo corriente',
        'Lo mismo que la liquidez, pero sin contar el almacén, que tarda más en convertirse en dinero.', FUENTE.bde, 'Rojo < 0,7, ámbar < 1');
      const disp = div(g.tesoreria, g.pasivo_corriente);
      r('disponibilidad', 'Disponibilidad inmediata', disp, 'x', tramo(disp, 0.1, 0.2), 'Tesorería ÷ Pasivo corriente',
        'Qué parte de las deudas a corto se podría pagar hoy con el dinero del banco.', FUENTE.bde, 'Rojo < 0,1, ámbar < 0,2');
      const fm = g.activo_corriente - g.pasivo_corriente;
      r('fondo_maniobra', 'Fondo de maniobra', fm, '€', fm < 0 ? 'rojo' : 'verde', 'Activo corriente − Pasivo corriente',
        'El colchón que queda tras atender las deudas a corto con lo que se cobra a corto. Si es negativo, hay tensión de caja.', FUENTE.pgc, 'Rojo si es negativo');

      // Endeudamiento y solvencia
      const end = div(g.pasivo_total, g.patrimonio_neto + g.pasivo_total);
      r('endeudamiento', 'Endeudamiento', end, '%', tramoInverso(end, 0.6, 0.75), 'Pasivo total ÷ (Patrimonio neto + Pasivo total)',
        'Qué parte del negocio se financia con deudas y no con dinero propio.', FUENTE.bde, 'Verde ≤ 60 %, ámbar ≤ 75 %');
      const solv = div(g.activo_total, g.pasivo_total);
      r('solvencia', 'Solvencia (garantía)', solv, 'x', tramo(solv, 1, 1.5), 'Activo total ÷ Pasivo total',
        'Cuántas veces cubren los bienes del negocio todas sus deudas.', FUENTE.bde, 'Rojo < 1, ámbar < 1,5');
      const dfn = g.deuda_financiera - g.tesoreria - (g.inversiones_financieras_cp || 0);
      const dfnEbitda = g.ebitda > 0 ? dfn / (g.ebitda * anual) : null;
      r('deuda_neta_ebitda', 'Deuda financiera neta ÷ EBITDA', dfnEbitda, 'x',
        g.ebitda > 0 ? tramoInverso(dfnEbitda, 3, 4.5) : (dfn > 0 ? 'rojo' : null),
        '(Deudas con bancos y financieras − Tesorería − Inversiones financieras a corto) ÷ EBITDA anual',
        'Cuántos años de resultado bruto harían falta para devolver la deuda bancaria neta.', FUENTE.bde, 'Verde ≤ 3, ámbar ≤ 4,5; rojo si hay deuda y el EBITDA no es positivo');
      r('coste_deuda', 'Coste medio de la deuda financiera', g.deuda_financiera > 0 ? (g.gastos_financieros / g.deuda_financiera) * anual : null, '%', null,
        'Gastos financieros ÷ Deuda financiera (anualizado)', 'El tipo de interés medio que se está pagando.', FUENTE.bde);

      // Ciclo de cobros y pagos
      const pmc = ventas > 0 ? (g.clientes_comerciales / ventas) * dias : null;
      r('periodo_cobro', 'Periodo medio de cobro', pmc, 'días', tramoInverso(pmc, 60, 90), 'Clientes ÷ Cifra de negocios × días del periodo',
        'Días que tardan de media los clientes en pagar. Los saldos de clientes incluyen IVA y las ventas no, así que el dato sale algo alto.',
        FUENTE.morosidad, 'Verde ≤ 60 días, ámbar ≤ 90');
      const compras = g.aprovisionamientos + g.otros_gastos_explotacion;
      const pmp = compras > 0 ? (g.proveedores_comerciales / compras) * dias : null;
      r('periodo_pago', 'Periodo medio de pago', pmp, 'días', tramoInverso(pmp, 60, 90), 'Proveedores y acreedores ÷ (Aprovisionamientos + Otros gastos de explotación) × días',
        'Días que se tarda de media en pagar a proveedores. Es una aproximación de balance, no el cálculo oficial de la memoria (Resolución ICAC de 29-1-2016).',
        FUENTE.morosidad, 'Verde ≤ 60 días, ámbar ≤ 90');
    }

    // Crecimiento frente al periodo anterior (solo si los periodos son comparables)
    const a = opciones.anterior;
    const comparables = a && (!opciones.dias_anterior || Math.abs(opciones.dias_anterior - dias) <= 5);
    if (a && comparables) {
      const crec = (act, ant) => (ant && ant > 0 ? act / ant - 1 : null);
      const cv = crec(ventas, a.importe_neto_cifra_negocios);
      r('crecimiento_ventas', 'Crecimiento de las ventas', cv, '%', cv == null ? null : cv < 0 ? 'rojo' : 'verde',
        '(Cifra de negocios actual ÷ Cifra de negocios anterior) − 1', 'Cuánto han subido o bajado las ventas respecto al periodo anterior.', FUENTE.pgc, 'Rojo si bajan');
      r('crecimiento_ebitda', 'Crecimiento del EBITDA', crec(g.ebitda, a.ebitda), '%', null, '(EBITDA actual ÷ EBITDA anterior) − 1',
        'Cuánto ha mejorado o empeorado el resultado de la actividad. Solo se calcula si el EBITDA anterior era positivo.', FUENTE.pgc);
      if (conBalance) r('crecimiento_activo', 'Crecimiento del activo', crec(g.activo_total, a.activo_total), '%', null,
        '(Activo total actual ÷ Activo total anterior) − 1', 'Cuánto ha crecido el tamaño del negocio.', FUENTE.pgc);
    }

    // Comparativa ratio a ratio
    if (a && comparables) {
      const previos = new Map(calcular(a, { dias: opciones.dias_anterior || dias, forma_juridica: opciones.forma_juridica }).map((x) => [x.clave, x.valor]));
      lista.forEach((x) => {
        x.anterior = previos.has(x.clave) ? previos.get(x.clave) : null;
        x.variacion = x.valor != null && x.anterior != null ? Math.round((x.valor - x.anterior) * 10000) / 10000 : null;
      });
    }
    return lista;
  }

  /** Alertas legales que se derivan del balance. */
  function alertasLegales(g, formaJuridica) {
    const alertas = [];
    if (['sl', 'slu'].includes(formaJuridica) && g.capital_social > 0) {
      if (g.patrimonio_neto < g.capital_social / 2) {
        alertas.push({ nivel: 'rojo', titulo: 'Posible causa de disolución',
          texto: `El patrimonio neto (${eur(g.patrimonio_neto)}) es inferior a la mitad del capital social (${eur(g.capital_social / 2)}). ` +
            'Si no se aumenta o reduce el capital, la junta debe convocarse en dos meses. A estos efectos el patrimonio neto se calcula según el ' +
            'art. 36.1.c del Código de Comercio y los préstamos participativos cuentan como patrimonio (RDL 7/1996, art. 20): revísalo antes de avisar al cliente.',
          fuente: FUENTE.lsc });
      }
    }
    if (g.patrimonio_neto < 0) alertas.push({ nivel: 'rojo', titulo: 'Patrimonio neto negativo', texto: 'Las deudas superan a todos los bienes y derechos del negocio.', fuente: FUENTE.pgc });
    if (g.tesoreria < 0) alertas.push({ nivel: 'ambar', titulo: 'Bancos en descubierto', texto: 'Alguna cuenta bancaria tiene saldo acreedor (descubierto).', fuente: FUENTE.pgc });
    return alertas;
  }

  const eur = (n) => Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

  return { VERSION, FUENTE, PARTIDA, leerSumasYSaldos, agrupar, calcular, alertasLegales, _util: { importe, codigoCuenta, partidaDe } };
});
