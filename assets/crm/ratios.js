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

  const VERSION = 'pgc2007-v2';
  const TOLERANCIA = 1; // euros de diferencia admitidos por redondeos

  const FUENTE = {
    pgc: 'Plan General de Contabilidad (RD 1514/2007, BOE-A-2007-19884) y PGC de PYMES (RD 1515/2007, BOE-A-2007-19966), modelos de balance y PyG',
    bde: 'Banco de España, Central de Balances: definiciones de ratios',
    morosidad: 'Ley 3/2004 de lucha contra la morosidad, art. 4 (BOE-A-2004-21614): plazo máximo legal de pago de 60 días',
    lsc: 'Ley de Sociedades de Capital, RDLeg 1/2010, art. 363.1.e (BOE-A-2010-10544)',
    despacho: 'Umbral orientativo del despacho (no es una norma)',
    // Bibliografía de la asesora (copias en la carpeta del proyecto: referencias/analisis-financiero)
    cef: (pag) => `Llorente Olier, J. I., Análisis de estados económico-financieros (CEF), p. ${pag}`,
    upf: (pag) => `De Falguera, J., Análisis de empresas (UPF Barcelona School of Management, sobre Amat, Análisis integral de empresas), p. ${pag}`,
    uoc3: (pag) => `Campa Planas, F., Análisis de la cuenta de pérdidas y ganancias (UOC, PID_00200309), p. ${pag}`,
    uoc6: (pag) => `Campa Planas, F., Análisis de la rentabilidad de la empresa (UOC, PID_00215008), p. ${pag}`,
    amat: 'Amat, O. y Soldevila, P., Contabilidad y gestión de costes, cap. 2 (umbral de rentabilidad)'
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
    let cDesc = col(/descrip|nombre|titulo|concepto/);
    const cCuenta = col(/cuenta|codigo|^cta/, [cDesc]);
    // Shine: «Deudor» y «Acreedor» (saldos) sin la palabra «saldo»
    const cSD = col(/saldo.*deud|^deudor$/);
    const cSA = col(/saldo.*acre|^acreedor$/);
    const cSaldo = (() => { const f = col(/saldo.*(final|actual|cierre)/); return f >= 0 ? f : col(/^saldo$|^saldo\s*\(|^saldo total/); })();
    const cSaldoIni = col(/saldo.*(inicial|anterior|apertura)/);
    const cDebe = col(/debe/, [cSD, cSA, cSaldo, cSaldoIni]);
    const cHaber = col(/haber/, [cSD, cSA, cSaldo, cSaldoIni]);
    const cDH = col(/^d\/h$|^signo$|^dh$/);

    // Sin título de descripción (Shine deja la columna sin nombre): la columna con más textos.
    if (cDesc < 0) {
      const datos = filas.slice(h + 1, h + 41);
      let mejor = 0;
      for (let c = 0; c < cab.length + 3; c++) {
        if (c === cCuenta) continue;
        const n = datos.filter((f) => f && typeof f[c] === 'string' && /[a-záéíóúñ]{3}/i.test(f[c])).length;
        if (n > mejor) { mejor = n; cDesc = c; }
      }
    }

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
    otros_ac: ['A', 'Periodificaciones a corto plazo'], anc_venta: ['A', 'Activos no corrientes mantenidos para la venta'], tesoreria: ['A', 'Efectivo y otros activos líquidos'],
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
    ['57', 'tesoreria'], ['58', 'anc_venta'], ['585', 'pc_otros'], ['586', 'pc_otros'], ['587', 'pc_otros'], ['588', 'pc_otros'], ['589', 'pc_otros'],
    ['59', 'ifcp'], ['599', 'anc_venta'],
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

  // Ingresos y gastos de explotación que no son cobros ni pagos (EBITDA estricto, CEF p. 213):
  // trabajos para el inmovilizado, subvenciones traspasadas, excesos de provisiones y
  // deterioros de existencias y créditos comerciales (y sus reversiones).
  const NO_CAJA = ['73', '746', '795', '693', '793', '694', '695', '794'];
  const esNoCaja = (c) => NO_CAJA.some((p) => c.startsWith(p));

  function partidaDe(cuenta, saldo, asignacion) {
    if (asignacion && /^[67]/.test(cuenta)) {
      const k = Object.keys(asignacion).filter((p) => cuenta.startsWith(p)).sort((a, b) => b.length - a.length)[0];
      if (k && EPIGRAFE_PYG[asignacion[k]]) return EPIGRAFE_PYG[asignacion[k]];
    }
    for (const [p, deudor, acreedor] of SEGUN_SALDO) if (cuenta.startsWith(p)) return saldo >= 0 ? deudor : acreedor;
    for (const [p, partida] of MAPA) if (cuenta.startsWith(p)) return partida;
    return null;
  }

  const red = (n) => Math.round(n * 100) / 100;

  // Epígrafes del modelo de PyG del PGC / PGC PYMES → partidas del motor.
  const EPIGRAFE_PYG = { 1: 'incn', 2: 'otros_expl', 3: 'otros_expl', 4: 'aprov', 5: 'otros_ing_expl', 6: 'personal',
    7: 'otros_gastos_expl', 8: 'amort', 9: 'otros_expl', 10: 'otros_expl', 11: 'det_inmov', 12: 'otros_expl',
    13: 'ing_fin', 14: 'gast_fin', 15: 'otros_fin', 16: 'otros_fin', 17: 'otros_fin', 18: 'otros_fin', 19: 'impuesto' };

  /**
   * Lee la cuenta de pérdidas y ganancias exportada de Shine (modelo PYMES o normal):
   * líneas «1. Importe neto de la cifra de negocios» seguidas de «705 PRESTACIONES…».
   * Sirve para clasificar cada cuenta exactamente como la ha clasificado la asesora en
   * Shine (p. ej. arrendamientos dentro de la cifra de negocios cuando son la actividad
   * principal) y para comprobar que el resultado coincide con las sumas y saldos.
   */
  function leerPyG(filas) {
    const asignacion = {}, importes = {}, totales = {};
    let epigrafe = null, desde = null, hasta = null;
    const fecha = (d, m, a) => `${a}-${m}-${d}`;
    for (const f of filas) {
      for (const c of f || []) {
        const m = String(c == null ? '' : c).match(/del\s+(\d{2})\/(\d{2})\/(\d{4})\s+al\s+(\d{2})\/(\d{2})\/(\d{4})/i);
        if (m) { desde = fecha(m[1], m[2], m[3]); hasta = fecha(m[4], m[5], m[6]); }
      }
      const etiqueta = String((f || [])[0] == null ? '' : f[0]).trim();
      const valor = (f || []).slice(1).find((x) => typeof x === 'number' || (typeof x === 'string' && /^-?[\d.,]+$/.test(x.trim())));
      const v = valor == null ? 0 : importe(valor);
      let m;
      if ((m = etiqueta.match(/^([A-D])\)\s/))) { totales[m[1]] = v; epigrafe = null; }
      else if ((m = etiqueta.match(/^(\d{1,2})\.\s/))) epigrafe = Number(m[1]);
      else if ((m = etiqueta.match(/^(\d{3,10})\s+\S/)) && epigrafe) { asignacion[m[1]] = epigrafe; importes[m[1]] = red((importes[m[1]] || 0) + v); }
    }
    const n = Object.keys(asignacion).length;
    return {
      asignacion, importes, desde, hasta,
      resultado_explotacion: totales.A ?? null, resultado_antes_impuestos: totales.C ?? null, resultado_ejercicio: totales.D ?? null,
      avisos: n ? [] : ['No he encontrado líneas de cuentas en la cuenta de pérdidas y ganancias (esperaba «1. Importe neto…» seguido de «705 …»).']
    };
  }

  /** Compara la PyG de Shine con las cuentas 6 y 7 de las sumas y saldos, cuenta a cuenta. */
  function compararConPyG(cuentas, pyg) {
    const sumas = {};
    for (const c of cuentas) {
      if (!/^[67]/.test(c.cuenta)) continue;
      const k = Object.keys(pyg.importes).filter((p) => c.cuenta.startsWith(p)).sort((a, b) => b.length - a.length)[0] || c.cuenta.slice(0, 3);
      sumas[k] = (sumas[k] || 0) - (Number(c.saldo) || 0); // en la PyG los ingresos van en positivo
    }
    const claves = new Set([...Object.keys(sumas), ...Object.keys(pyg.importes)]);
    const diferencias = [];
    for (const k of claves) {
      const a = red(sumas[k] || 0), b = red(pyg.importes[k] || 0);
      if (Math.abs(a - b) > 0.01) diferencias.push({ cuenta: k, sumas_y_saldos: a, pyg: b, diferencia: red(a - b) });
    }
    return diferencias.sort((x, y) => x.cuenta.localeCompare(y.cuenta));
  }

  /**
   * cuentas: [{cuenta, saldo, debe?, haber?}] (saldo = debe − haber).
   * Devuelve { agregados, partidas, cuadre, sin_clasificar, tiene_balance, tiene_pyg }.
   */
  function agrupar(cuentas, opciones = {}) {
    const p = Object.fromEntries(Object.keys(PARTIDA).map((k) => [k, 0]));
    const sinClasificar = [];
    let sumaDebe = 0, sumaHaber = 0, sumaSaldos = 0, hayDebeHaber = false, noCaja = 0;
    for (const c of cuentas) {
      const s = Number(c.saldo) || 0;
      sumaSaldos += s;
      if (c.debe || c.haber) { hayDebeHaber = true; sumaDebe += Number(c.debe) || 0; sumaHaber += Number(c.haber) || 0; }
      let partida = partidaDe(String(c.cuenta), s, opciones.asignacion);
      if (!partida) {
        if (!s) continue;
        partida = /^[67]/.test(c.cuenta) ? (s > 0 ? 'otros_gastos_expl' : 'otros_ing_expl') : (s > 0 ? 'deudores_otros' : 'pc_otros');
        sinClasificar.push({ cuenta: c.cuenta, descripcion: c.descripcion || '', saldo: s, enviada_a: PARTIDA[partida][1] });
      }
      if (esNoCaja(String(c.cuenta))) noCaja -= s;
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
    g.ebitda = red(g.resultado_explotacion - p.amort - p.det_inmov - noCaja);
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
    g.activos_mantenidos_venta = p.anc_venta;
    g.tesoreria = p.tesoreria;
    g.activo_corriente = red(p.existencias + p.clientes + p.deudores_otros + p.ifcp + p.otros_ac + p.anc_venta + p.tesoreria);
    g.activo_total = red(g.activo_no_corriente + g.activo_corriente);
    g.capital_social = p.capital;
    g.patrimonio_neto = red(p.capital + p.pn_otros + g.resultado_ejercicio);
    g.pasivo_no_corriente = red(p.pnc_fin + p.pnc_otros);
    g.proveedores_comerciales = p.proveedores;
    g.pasivo_corriente = red(p.pc_fin + p.proveedores + p.pc_otros);
    g.deuda_financiera = red(p.pnc_fin + p.pc_fin);
    g.deuda_financiera_cp = p.pc_fin;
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
  const F = FUENTE;

  /** Necesidades operativas de fondos: activo corriente operativo − pasivo corriente operativo (CEF p. 352-354). */
  const nof = (g) => (g.activo_corriente - (g.inversiones_financieras_cp || 0)) - (g.pasivo_corriente - (g.deuda_financiera_cp || 0));

  /**
   * agregados: salida de agrupar().agregados (o una fila de estados_financieros).
   * opciones: { dias, iva (0,21 por defecto), forma_juridica, tiene_balance,
   *             anterior: agregados del periodo anterior, dias_anterior }
   * Devuelve [{grupo, clave, nombre, valor, unidad, semaforo, formula, explicacion, fuente, umbral, anterior, variacion}]
   */
  function calcular(g, opciones = {}) {
    const dias = opciones.dias || 365;
    const anual = 365 / dias; // los datos de un trimestre se pasan a base anual cuando se comparan con el balance
    const iva = opciones.iva == null ? 0.21 : Number(opciones.iva);
    const conBalance = opciones.tiene_balance !== false && Boolean(g.activo_total || g.pasivo_total || g.patrimonio_neto);
    const ventas = g.importe_neto_cifra_negocios;
    const a = opciones.anterior || null;
    const comparables = a && (!opciones.dias_anterior || Math.abs(opciones.dias_anterior - dias) <= 5);
    // Saldos medios de balance cuando hay balance anterior (CEF p. 383); si no, saldos finales.
    const media = (k) => (a && a[k] != null ? ((Number(g[k]) || 0) + (Number(a[k]) || 0)) / 2 : Number(g[k]) || 0);
    const sufijoMedia = a ? ' (saldo medio entre los dos balances)' : ' (saldo final; con el balance anterior se usa el saldo medio)';
    const lista = [];
    let grupo = '';
    const r = (clave, nombre, valor, unidad, semaforo, formula, explicacion, fuente, umbral) =>
      lista.push({ grupo, clave, nombre, valor: valor == null || !isFinite(valor) ? null : Math.round(valor * 10000) / 10000, unidad, semaforo, formula, explicacion, fuente, umbral });
    const anu = (v) => (v == null ? null : v * anual);
    const txtAnual = anual !== 1 ? ' × 365 ÷ días del periodo' : '';

    // ---------------- Márgenes y resultados ----------------
    grupo = 'Márgenes y resultados';
    r('margen_bruto', 'Margen bruto', div(ventas - g.aprovisionamientos, ventas), '%', null, '(Cifra de negocios − Aprovisionamientos) ÷ Cifra de negocios',
      'De cada 100 € que vendes, lo que queda después de pagar la mercancía y materiales.', F.cef('240-241') + '; ' + F.pgc);
    r('ebitda', 'EBITDA', g.ebitda, '€', g.ebitda == null ? null : g.ebitda < 0 ? 'rojo' : 'verde',
      'Resultado de explotación + Amortizaciones + Deterioros y resultados del inmovilizado + Otros gastos que no son pagos − Ingresos que no son cobros (trabajos para el inmovilizado, subvenciones traspasadas, excesos de provisiones)',
      'Lo que genera la actividad antes de amortizaciones, intereses e impuestos, sin contar apuntes que no mueven dinero.', F.cef('213-214'), 'Rojo si es negativo');
    r('margen_ebitda', 'Margen EBITDA', div(g.ebitda, ventas), '%', tramo(div(g.ebitda, ventas), 0, 0.10), 'EBITDA ÷ Cifra de negocios',
      'Qué parte de las ventas se convierte en resultado de la actividad antes de amortizar e intereses.', F.cef(241), 'Rojo < 0 %, ámbar < 10 % (orientativo del despacho)');
    r('margen_explotacion', 'Margen de explotación (BAII ÷ ventas)', div(g.resultado_explotacion, ventas), '%', tramo(div(g.resultado_explotacion, ventas), 0, 0.05),
      'Resultado de explotación ÷ Cifra de negocios', 'Beneficio de la actividad por cada euro vendido, sin contar cómo se financia el negocio.', F.cef(241) + '; ' + F.uoc6(13), 'Rojo < 0 %, ámbar < 5 % (orientativo del despacho)');
    r('margen_neto', 'Margen neto', div(g.resultado_ejercicio, ventas), '%', tramo(div(g.resultado_ejercicio, ventas), 0, 0.03),
      'Resultado del ejercicio ÷ Cifra de negocios', 'Beneficio final, después de intereses e impuestos, por cada euro vendido.', F.cef(242) + '; ' + F.upf(54), 'Rojo < 0 %, ámbar < 3 % (en el libro, las empresas de éxito del sector informático superan el 3 %)');
    r('peso_personal', 'Peso de los gastos de personal', div(g.gastos_personal, ventas), '%', null, 'Gastos de personal ÷ Cifra de negocios',
      'Cuánto de cada euro vendido se destina a sueldos y Seguridad Social.', F.cef(241));
    const gfv = div(g.gastos_financieros, ventas);
    r('gastos_financieros_ventas', 'Gastos financieros sobre ventas', gfv, '%', tramoInverso(gfv, 0.03, 0.05), 'Gastos financieros ÷ Cifra de negocios',
      'Cuánto de cada euro vendido se va en intereses.', F.upf('22 y 54'), 'Verde < 3 % (ideal del libro), ámbar ≤ 5 %');
    // Punto muerto: sin contabilidad de costes, se toman como variables los aprovisionamientos.
    const cv = g.aprovisionamientos, cf = g.gastos_personal + g.otros_gastos_explotacion + g.amortizaciones;
    const pe = ventas > 0 && cv < ventas ? cf / (1 - cv / ventas) : null;
    r('punto_equilibrio', 'Punto de equilibrio (umbral de rentabilidad)', pe, '€', pe == null ? null : ventas >= pe ? 'verde' : 'rojo',
      'Costes fijos ÷ (1 − Costes variables ÷ Ventas). Estimación: variables = aprovisionamientos; fijos = personal + otros gastos de explotación + amortizaciones',
      'Las ventas del periodo necesarias para no ganar ni perder. Es una estimación: si el cliente tiene otros costes variables (comisiones, transportes…), el punto real es más alto.',
      F.uoc3(35) + '; ' + F.amat, 'Rojo si las ventas no llegan al punto de equilibrio');
    const ms = pe != null ? div(ventas - pe, ventas) : null;
    r('margen_seguridad', 'Margen de seguridad', ms, '%', tramo(ms, 0, 0.10), '(Ventas − Punto de equilibrio) ÷ Ventas',
      'Cuánto podrían caer las ventas antes de entrar en pérdidas.', F.uoc3(35), 'Rojo < 0 %, ámbar < 10 % (orientativo del despacho)');

    if (conBalance) {
      // ---------------- Rentabilidad ----------------
      grupo = 'Rentabilidad';
      const re = anu(div(g.resultado_explotacion, g.activo_total));
      r('roa', 'Rentabilidad económica (ROA)' + (anual !== 1 ? ' anualizada' : ''), re, '%', tramo(re, 0, 0.05),
        'Resultado de explotación (BAII) ÷ Activo total' + txtAnual, 'Lo que rinden todos los bienes y derechos del negocio, se financien como se financien.',
        F.uoc6(13) + '; ' + F.bde, 'Rojo < 0 %, ámbar < 5 % (orientativo del despacho; compárala con su sector)');
      const rf = g.patrimonio_neto > 0 ? anu(div(g.resultado_ejercicio, g.patrimonio_neto)) : null;
      r('roe', 'Rentabilidad financiera (ROE)' + (anual !== 1 ? ' anualizada' : ''), rf, '%', tramo(rf, 0, 0.05),
        'Resultado del ejercicio ÷ Patrimonio neto' + txtAnual + ' (solo si el patrimonio neto es positivo)', 'Lo que rinde el dinero que han puesto los propietarios.',
        F.uoc6(15), 'Rojo < 0 %, ámbar < 5 % (orientativo del despacho)');
      r('rotacion_activo', 'Rotación del activo', anu(div(ventas, g.activo_total)), 'x', null, 'Cifra de negocios ÷ Activo total' + txtAnual,
        'Cuántos euros se venden al año por cada euro invertido en el negocio. ROA = margen × rotación.', F.uoc6(13) + '; ' + F.upf(53));
      const apal = g.patrimonio_neto > 0 && g.resultado_explotacion ? (g.activo_total / g.patrimonio_neto) * (g.resultado_antes_impuestos / g.resultado_explotacion) : null;
      r('apalancamiento_financiero', 'Apalancamiento financiero', apal, 'x', apal == null ? null : apal > 1 ? 'verde' : apal < 1 ? 'rojo' : 'ambar',
        '(Activo ÷ Patrimonio neto) × (Resultado antes de impuestos ÷ Resultado de explotación)',
        'Si es mayor que 1, endeudarse está mejorando la rentabilidad de los propietarios; si es menor, la está empeorando.', F.uoc6('16-18'), 'Verde > 1, rojo < 1');
      r('efecto_fiscal', 'Efecto fiscal', g.resultado_antes_impuestos > 0 ? g.resultado_ejercicio / g.resultado_antes_impuestos : null, 'x', null,
        'Resultado del ejercicio ÷ Resultado antes de impuestos', 'Qué parte del beneficio queda después del impuesto (1 − tipo efectivo).', F.uoc6(16) + '; ' + F.cef(242));
      const costeDeuda = media('deuda_financiera') > 0 ? anu(g.gastos_financieros / media('deuda_financiera')) : null;
      r('coste_deuda', 'Coste medio de la deuda financiera', costeDeuda, '%', null, 'Gastos financieros ÷ Deuda financiera' + sufijoMedia + txtAnual,
        'El tipo de interés medio que se está pagando a bancos y financieras.', F.cef(242) + '; ' + F.upf(22));
      const dif = re != null && costeDeuda != null ? re - costeDeuda : null;
      r('diferencial_rentabilidad', 'Rentabilidad económica − coste de la deuda', dif, '%', dif == null ? null : dif >= 0 ? 'verde' : 'rojo',
        'ROA − Coste medio de la deuda', 'Si es positivo, cada euro prestado rinde más de lo que cuesta.', F.uoc6(18), 'Rojo si es negativo');

      // ---------------- Liquidez ----------------
      grupo = 'Liquidez';
      const liq = div(g.activo_corriente, g.pasivo_corriente);
      r('liquidez', 'Liquidez general', liq, 'x', tramo(liq, 1, 1.5), 'Activo corriente ÷ Pasivo corriente',
        'Por cada euro que hay que pagar en menos de un año, cuántos euros hay para cobrar o vender en ese plazo. Muy por encima de 2 puede indicar dinero ocioso.',
        F.cef(342) + '; ' + F.upf(22), 'Rojo < 1, ámbar < 1,5 (ideal del libro: 1,5 a 2)');
      const acida = div(g.activo_corriente - g.existencias - (g.activos_mantenidos_venta || 0), g.pasivo_corriente);
      r('prueba_acida', 'Test ácido (tesorería)', acida, 'x', tramo(acida, 0.7, 1), '(Activo corriente − Existencias − Activos no corrientes mantenidos para la venta) ÷ Pasivo corriente',
        'Lo mismo que la liquidez, pero sin contar el almacén ni lo que está a la venta, que tardan más en convertirse en dinero.',
        F.cef('342-343') + '; ' + F.upf(22), 'Rojo < 0,7, ámbar < 1 (ideal del libro: 1)');
      const disp = div(g.tesoreria + (g.inversiones_financieras_cp || 0), g.pasivo_corriente);
      r('disponibilidad', 'Disponibilidad inmediata', disp, 'x', tramo(disp, 0.1, 0.3), '(Tesorería + Inversiones financieras a corto) ÷ Pasivo corriente',
        'Qué parte de las deudas a corto se podría pagar hoy con el dinero del banco y depósitos.', F.cef(160) + '; ' + F.upf(22), 'Rojo < 0,1, ámbar < 0,3 (ideal del libro: 0,3)');
      const fm = g.activo_corriente - g.pasivo_corriente;
      r('fondo_maniobra', 'Fondo de maniobra', fm, '€', fm < 0 ? 'rojo' : 'verde', 'Activo corriente − Pasivo corriente',
        'El colchón que queda tras atender las deudas a corto con lo que se cobra a corto. Si es negativo, hay tensión de caja.', F.cef(353) + '; ' + F.upf(38), 'Rojo si es negativo');
      const fmpc = div(fm, g.pasivo_corriente);
      r('fondo_maniobra_pc', 'Fondo de maniobra sobre pasivo corriente', fmpc, 'x', tramo(fmpc, 0, 0.5), 'Fondo de maniobra ÷ Pasivo corriente',
        'El tamaño del colchón en relación con las deudas a corto.', F.upf(22), 'Rojo < 0, ámbar < 0,5 (ideal del libro: 0,5 a 1)');
      const nofv = nof(g);
      r('nof', 'Necesidades operativas de fondos (fondo de maniobra necesario)', nofv, '€', null,
        '(Activo corriente − Inversiones financieras a corto) − (Pasivo corriente − Deudas con bancos a corto)',
        'El dinero que la actividad necesita tener inmovilizado en almacén y clientes, descontado lo que financian proveedores, Hacienda y Seguridad Social.',
        F.cef('348-354') + '; ' + F.upf(39));
      const exc = fm - nofv;
      r('fm_menos_nof', 'Fondo de maniobra − necesidades operativas', exc, '€', exc < 0 ? 'rojo' : 'verde', 'Fondo de maniobra − NOF',
        'Si es negativo (déficit), la actividad se está sosteniendo con crédito bancario a corto; si es positivo, con recursos estables.',
        F.cef('357-358'), 'Rojo si hay déficit');

      // ---------------- Endeudamiento y solvencia ----------------
      grupo = 'Endeudamiento y solvencia';
      const end = div(g.pasivo_total, g.patrimonio_neto + g.pasivo_total);
      r('endeudamiento', 'Endeudamiento', end, '%', tramoInverso(end, 0.6, 0.7), 'Pasivo exigible ÷ (Patrimonio neto + Pasivo exigible)',
        'Qué parte del negocio se financia con deudas y no con dinero propio. Por debajo de 40 % el libro habla de exceso de capitales propios.',
        F.cef(159) + '; ' + F.upf('22 y 54'), 'Verde ≤ 60 %, ámbar ≤ 70 % (ideal del libro: 40-60 %)');
      const aut = div(g.patrimonio_neto, g.pasivo_total);
      r('autonomia', 'Autonomía financiera', aut, 'x', tramo(aut, 0.43, 0.67), 'Patrimonio neto ÷ Pasivo exigible',
        'Cuántos euros propios hay por cada euro de deuda.', F.cef(160) + '; ' + F.upf(22), 'Rojo < 0,43, ámbar < 0,67 (equivalen a endeudamiento del 70 % y 60 %; ideal del libro 0,7-1,5)');
      const gar = div(g.activo_total, g.pasivo_total);
      r('solvencia', 'Garantía (solvencia)', gar, 'x', tramo(gar, 1, 1.5), 'Activo total ÷ Pasivo exigible',
        'Cuántas veces cubren los bienes del negocio todas sus deudas. Por debajo de 1 hay más deudas que bienes.',
        F.cef(344) + '; ' + F.upf(22), 'Rojo < 1 (libro), ámbar < 1,5 (orientativo del despacho)');
      const cal = div(g.pasivo_corriente, g.pasivo_total);
      r('calidad_deuda', 'Calidad de la deuda', cal, '%', tramoInverso(cal, 0.6, 0.8), 'Pasivo corriente ÷ Pasivo exigible',
        'Qué parte de la deuda vence en menos de un año. Cuanto menor, más cómoda es la deuda.', F.upf('22 y 54'), 'Verde ≤ 60 % (referencia del libro para empresas de éxito del sector informático), ámbar ≤ 80 % (orientativo del despacho)');
      const cob = g.activo_no_corriente > 0 ? (g.patrimonio_neto + g.pasivo_no_corriente) / g.activo_no_corriente : null;
      r('cobertura_inmovilizado', 'Cobertura del inmovilizado', cob, 'x', cob == null ? null : cob < 1 ? 'rojo' : 'verde',
        '(Patrimonio neto + Pasivo no corriente) ÷ Activo no corriente', 'Si es mayor que 1, el inmovilizado está financiado con recursos estables y sobra para el circulante.',
        F.cef(344), 'Rojo < 1');
      const cobInt = g.gastos_financieros > 0 ? g.resultado_explotacion / g.gastos_financieros : null;
      r('cobertura_intereses', 'Cobertura de gastos financieros', cobInt, 'x', tramo(cobInt, 1.5, 3), 'Resultado de explotación (BAII) ÷ Gastos financieros',
        'Cuántas veces cubre el resultado de la actividad los intereses.', F.cef(242) + '; ' + F.upf(22), 'Rojo < 1,5, ámbar < 3 (orientativo del despacho; el libro: «elevado»)');
      const dfn = g.deuda_financiera - g.tesoreria - (g.inversiones_financieras_cp || 0);
      const dfnEbitda = g.ebitda > 0 ? dfn / (g.ebitda * anual) : null;
      r('deuda_neta_ebitda', 'Deuda financiera neta ÷ EBITDA', dfnEbitda, 'x', g.ebitda > 0 ? tramoInverso(dfnEbitda, 3, 4.5) : (dfn > 0 ? 'rojo' : null),
        '(Deudas con bancos y financieras − Tesorería − Inversiones financieras a corto) ÷ EBITDA anual',
        'Cuántos años de resultado bruto harían falta para devolver la deuda bancaria neta.', F.bde + '; ' + F.uoc6(15) + ' (deuda financiera neta)',
        'Verde ≤ 3, ámbar ≤ 4,5 (orientativo del despacho); rojo si hay deuda y el EBITDA no es positivo');

      // ---------------- Ciclo de explotación ----------------
      grupo = 'Ciclo de explotación';
      const pma = g.aprovisionamientos > 0 && media('existencias') > 0 ? (media('existencias') / g.aprovisionamientos) * dias : null;
      r('periodo_almacen', 'Periodo medio de almacenamiento', pma, 'días', null, 'Existencias' + sufijoMedia + ' ÷ Aprovisionamientos × días',
        'Días que pasa de media la mercancía en el almacén hasta que se consume o vende.', F.cef('382-384'));
      r('rotacion_existencias', 'Rotación de existencias', pma ? 365 / pma : null, 'x', null, 'Aprovisionamientos ÷ Existencias (anual)',
        'Cuántas veces al año se renueva el almacén.', F.upf(22));
      const pmc = ventas > 0 ? (media('clientes_comerciales') / (ventas * (1 + iva))) * dias : null;
      r('periodo_cobro', 'Periodo medio de cobro', pmc, 'días', tramoInverso(pmc, 60, 90),
        `Clientes${sufijoMedia} ÷ (Cifra de negocios × ${(1 + iva).toLocaleString('es-ES')}) × días`,
        'Días que tardan de media los clientes en pagar. Las ventas se multiplican por el IVA porque el saldo de clientes lo incluye.',
        F.cef(382) + '; ' + F.upf(22) + '; ' + F.morosidad, 'Verde ≤ 60 días (plazo legal), ámbar ≤ 90');
      const compras = g.aprovisionamientos + g.otros_gastos_explotacion;
      const pmp = compras > 0 ? (media('proveedores_comerciales') / (compras * (1 + iva))) * dias : null;
      r('periodo_pago', 'Periodo medio de pago', pmp, 'días', tramoInverso(pmp, 60, 90),
        `Proveedores y acreedores${sufijoMedia} ÷ ((Aprovisionamientos + Otros gastos de explotación) × ${(1 + iva).toLocaleString('es-ES')}) × días`,
        'Días que se tarda de media en pagar a proveedores. El libro usa solo las compras; aquí se suman los servicios porque el saldo incluye a los acreedores (cuenta 41). No es el cálculo oficial de la memoria (Resolución ICAC de 29-1-2016).',
        F.cef(382) + '; ' + F.upf(22) + '; ' + F.morosidad, 'Verde ≤ 60 días (plazo legal), ámbar ≤ 90');
      const madur = pmc != null ? (pma || 0) + pmc : null;
      r('ciclo_maduracion', 'Ciclo de maduración', madur, 'días', null, 'Periodo de almacenamiento + Periodo de cobro',
        'Días que pasan desde que entra la mercancía hasta que se cobra la venta.', F.upf(38) + '; ' + F.cef(379));
      const caja = madur != null && pmp != null ? madur - pmp : null;
      r('ciclo_caja', 'Ciclo de caja', caja, 'días', null, 'Almacenamiento + Cobro − Pago',
        'Días que el negocio tiene que financiar por su cuenta entre que paga a proveedores y cobra a clientes. Si es negativo, los proveedores financian la actividad.',
        F.cef(379) + '; ' + F.upf(53));
    }

    // ---------------- Autofinanciación y flujos ----------------
    grupo = 'Autofinanciación y flujos de caja';
    const cfl = g.resultado_ejercicio + g.amortizaciones;
    r('cash_flow', 'Cash flow (autofinanciación generada)', cfl, '€', cfl < 0 ? 'rojo' : 'verde', 'Resultado del ejercicio + Amortizaciones',
      'Recursos que genera el negocio en el periodo para devolver deudas, invertir o repartir.', F.upf('47 y 53'), 'Rojo si es negativo');
    const cfv = div(cfl, ventas);
    r('cash_flow_ventas', 'Cash flow sobre ventas', cfv, '%', tramo(cfv, 0, 0.05), 'Cash flow ÷ Cifra de negocios',
      'Recursos generados por cada euro vendido.', F.upf(54), 'Rojo < 0 %, ámbar < 5 % (en el libro, las empresas de éxito del sector informático superan el 5 %)');
    if (conBalance) r('cash_flow_activo', 'Cash flow sobre activo', anu(div(cfl, g.activo_total)), '%', null, 'Cash flow ÷ Activo total' + txtAnual,
      'Recursos generados por cada euro invertido.', F.upf(53));
    if (conBalance && a && a.activo_corriente != null && a.deuda_financiera_cp != null) {
      const bai = g.resultado_antes_impuestos;
      const t = bai > 0 ? Math.min(Math.max(g.impuesto_beneficios / bai, 0), 1) : 0;
      const dAnc = g.activo_no_corriente - (Number(a.activo_no_corriente) || 0);
      const dNof = nof(g) - nof(Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Number(v) || 0])));
      const fcl = g.resultado_explotacion * (1 - t) + g.amortizaciones - (dAnc + g.amortizaciones) - dNof;
      r('flujo_caja_libre', 'Flujo de caja libre (estimado)', fcl, '€', null,
        'BAII × (1 − tipo efectivo) + Amortizaciones − Inversión en inmovilizado − Aumento de NOF. Inversión en inmovilizado = variación del activo no corriente neto + amortizaciones',
        'El dinero que deja la actividad después de invertir en inmovilizado y en circulante; con él se pagan deudas e intereses y se reparten dividendos.',
        F.cef('222-223'));
    }

    // ---------------- Crecimiento ----------------
    if (comparables) {
      grupo = 'Crecimiento';
      const crec = (act, ant) => (ant && ant > 0 ? act / ant - 1 : null);
      const cvta = crec(ventas, Number(a.importe_neto_cifra_negocios));
      r('crecimiento_ventas', 'Evolución de las ventas', cvta, '%', cvta == null ? null : cvta < 0 ? 'rojo' : 'verde',
        '(Ventas del periodo − Ventas del periodo anterior) ÷ Ventas del periodo anterior', 'Cuánto han subido o bajado las ventas.', F.cef(240), 'Rojo si bajan');
      r('crecimiento_ebitda', 'Evolución del EBITDA', crec(g.ebitda, Number(a.ebitda)), '%', null, '(EBITDA actual − EBITDA anterior) ÷ EBITDA anterior',
        'Cuánto ha mejorado o empeorado el resultado de la actividad. Solo si el EBITDA anterior era positivo.', F.cef(241));
      if (conBalance) r('crecimiento_activo', 'Evolución del activo', crec(g.activo_total, Number(a.activo_total)), '%', null,
        '(Activo actual − Activo anterior) ÷ Activo anterior', 'Cuánto ha crecido el tamaño del negocio.', F.cef(159));
      const dv = ventas - Number(a.importe_neto_cifra_negocios);
      const ao = dv ? (g.resultado_explotacion - Number(a.resultado_explotacion)) / dv : null;
      r('apalancamiento_operativo', 'Apalancamiento operativo', ao, '%', null, 'Variación del resultado de explotación ÷ Variación de las ventas',
        'Qué parte del aumento (o caída) de ventas ha llegado al resultado. Alto = los costes fijos se están diluyendo.', F.uoc3('36-37'));
    }

    // ---------------- Riesgo ----------------
    if (conBalance && g.patrimonio_neto > 0 && g.activo_total > 0 && g.pasivo_corriente > 0) {
      grupo = 'Riesgo de insolvencia';
      const bn = g.resultado_ejercicio * anual;
      const z = -3.9 + 1.28 * (g.activo_corriente / g.pasivo_corriente) + 6.1 * (g.patrimonio_neto / (g.patrimonio_neto + g.pasivo_total))
        + 6.5 * (bn / g.activo_total) + 4.8 * (bn / g.patrimonio_neto);
      r('z_amat', 'Indicador Z para empresas españolas', z, 'x', z < 0 ? 'rojo' : 'verde',
        '−3,9 + 1,28 × Activo corriente ÷ Pasivo corriente + 6,1 × Patrimonio neto ÷ (PN + Pasivo) + 6,5 × Beneficio neto ÷ Activo + 4,8 × Beneficio neto ÷ Patrimonio neto',
        'Indicador estadístico de riesgo: negativo anticipa posibles problemas graves si no se toman medidas. Es orientativo, no un diagnóstico.',
        F.upf(23) + ' (Amat, Análisis integral de empresas, apdo. 8.4)', 'Rojo si es negativo');
    }

    // Comparativa ratio a ratio con el periodo anterior
    if (comparables) {
      const previos = new Map(calcular(a, { dias: opciones.dias_anterior || dias, iva, forma_juridica: opciones.forma_juridica }).map((x) => [x.clave, x.valor]));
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


  // Campos de la tabla estados_financieros que forman los agregados (mismos nombres).
  const CAMPOS_ESTADO = ['activo_no_corriente', 'existencias', 'clientes_comerciales', 'deudores', 'inversiones_financieras_cp', 'otros_activos_corrientes',
    'tesoreria', 'activos_mantenidos_venta', 'deuda_financiera_cp', 'activo_corriente', 'activo_total', 'capital_social', 'patrimonio_neto', 'pasivo_no_corriente', 'proveedores_comerciales',
    'deuda_financiera', 'pasivo_corriente', 'pasivo_total', 'importe_neto_cifra_negocios', 'aprovisionamientos', 'otros_ingresos_explotacion',
    'gastos_personal', 'otros_gastos_explotacion', 'amortizaciones', 'deterioro_enajenaciones_inmovilizado', 'otros_resultados_explotacion',
    'resultado_explotacion', 'ebitda', 'ingresos_financieros', 'gastos_financieros', 'otros_resultados_financieros', 'resultado_financiero',
    'resultado_antes_impuestos', 'impuesto_beneficios', 'resultado_ejercicio'];
  // Convierte una fila guardada en los agregados que usa calcular(). deuda_financiera_cp
  // queda vacía en periodos guardados antes de existir, para no estimar el flujo de caja
  // libre con datos incompletos.
  function desdeEstado(f) {
    return Object.fromEntries(CAMPOS_ESTADO.map((k) => [k, k === 'deuda_financiera_cp' && f[k] == null ? null : Number(f[k]) || 0]));
  }

  const eur = (n) => Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

  return { VERSION, FUENTE, PARTIDA, leerSumasYSaldos, leerPyG, compararConPyG, agrupar, calcular, alertasLegales, CAMPOS_ESTADO, desdeEstado, _util: { importe, codigoCuenta, partidaDe } };
});
