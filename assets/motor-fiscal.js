/*
 * Motor Fiscal y Financiero · Negocios con Claridad
 * -------------------------------------------------
 * Lógica de cálculo pura (sin DOM). Se usa en:
 *   - el panel web (navegador): window.MotorFiscal
 *   - la API serverless (Netlify Functions): require('./motor-fiscal.js')
 *   - los tests (node --test)
 *
 * Normativa incorporada (revisar cada ejercicio):
 *   - Ley 35/2006 IRPF y RD 439/2007 (Reglamento IRPF).
 *   - Ley 27/2014 IS, con los tipos transitorios de la Ley 7/2024 (DT 44ª).
 *   - Real Decreto-ley 43/2026, de 24 de noviembre (BOE 25/11/2026, BOE-A-2026-24701):
 *       · Gastos de difícil justificación 2026: 10 % (máx. 3.000 €).
 *       · Pagos fraccionados 2027: 19 % si INCN < 250.000 €, opción tipo medio.
 *       · Exoneración del modelo 130 (INCN < 85.000 € y cuota diferencial negativa).
 *       · Régimen especial de declaración anual del IVA (REDA) desde 2027.
 *       · Prórroga límites módulos 2026–2027 y reducción del rendimiento 2026.
 *       · Ampliación del plazo VERI*FACTU (SIF) hasta el 6/10/2028.
 *
 * Todas las cifras son estimaciones orientativas. No sustituyen al asesoramiento
 * profesional ni a la normativa vigente en cada momento.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MotorFiscal = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ===========================================================================
  // PARÁMETROS NORMATIVOS
  // ===========================================================================
  const PARAMETROS = {
    version: '2026.12.01',
    fuentes: [
      'Real Decreto-ley 43/2026, de 24 de noviembre (BOE núm. 293, 25/11/2026, BOE-A-2026-24701)',
      'Ley 35/2006 del IRPF y Reglamento (RD 439/2007)',
      'Ley 27/2014 del Impuesto sobre Sociedades y Ley 7/2024 (tipos transitorios)',
      'Código del Trabajo Autónomo (BOE, edición 11/11/2026)'
    ],
    irpf: {
      // Escala general (estatal + autonómica de referencia). Cada comunidad autónoma
      // aplica su propia escala: el resultado es orientativo.
      escalaGeneral: [
        { hasta: 12450, tipo: 0.19 },
        { hasta: 20200, tipo: 0.24 },
        { hasta: 35200, tipo: 0.30 },
        { hasta: 60000, tipo: 0.37 },
        { hasta: 300000, tipo: 0.45 },
        { hasta: Infinity, tipo: 0.47 }
      ],
      // Escala del ahorro (dividendos, intereses, ganancias) vigente desde 2025.
      escalaAhorro: [
        { hasta: 6000, tipo: 0.19 },
        { hasta: 50000, tipo: 0.21 },
        { hasta: 200000, tipo: 0.23 },
        { hasta: 300000, tipo: 0.27 },
        { hasta: Infinity, tipo: 0.30 }
      ],
      minimoPersonal: 5550,
      // Estimación directa simplificada: provisiones y gastos de difícil justificación.
      dificilJustificacion: {
        2025: { pct: 0.05, max: 2000 },
        2026: { pct: 0.10, max: 3000 }, // RDL 43/2026, art. 2.Dos (DA 67ª LIRPF)
        2027: { pct: 0.05, max: 2000 }  // el incremento solo rige para 2026
      },
      ppesLimiteAutonomo: 5750, // 1.500 € general + 4.250 € planes de empleo simplificados
      pagosFraccionados: {
        general: 0.20,
        reducido: 0.19,              // RDL 43/2026, art. 2.Uno (art. 101.11 LIRPF), desde 2027
        limiteINCNReducido: 250000,
        limiteINCNExoneracion: 85000, // RDL 43/2026, art. 2.Cuatro (art. 109.2 RIRPF)
        pctRetencionProfesionales: 0.70,
        reduccionCeutaMelilla: 0.60
      }
    },
    is: {
      // Tipos por ejercicio (Ley 7/2024, DT 44ª LIS).
      2026: {
        micro: [{ hasta: 50000, tipo: 0.19 }, { hasta: Infinity, tipo: 0.21 }], // INCN < 1 M€
        erd: 0.23,     // empresa de reducida dimensión (INCN < 10 M€)
        general: 0.25,
        nueva: 0.15    // entidades de nueva creación: 2 primeros ejercicios con base positiva
      },
      2027: {
        micro: [{ hasta: 50000, tipo: 0.17 }, { hasta: Infinity, tipo: 0.20 }],
        erd: 0.22,
        general: 0.25,
        nueva: 0.15
      },
      reservaCapitalizacion: { pct: 0.20, limiteBase: 0.20, limiteBaseMicro: 0.25 },
      reservaNivelacion: { pct: 0.10, max: 1000000 }
    },
    modulos: {
      // Límites prorrogados para 2026 y 2027 (RDL 43/2026, art. 2.Tres y 3.Tres).
      limiteRendimientosIntegros: 250000,
      limiteFacturacionEmpresarios: 125000,
      limiteCompras: 250000,
      reduccion2026: { general: 0.10, agraria: 0.15, ceuta: 0.15 },
      plazoRenuncia: '26/11/2026 – 31/12/2026'
    },
    reda: {
      // Régimen especial de declaración anual del IVA (RDL 43/2026, art. 3) desde 1/1/2027.
      limiteVolumenOperaciones: 85000,
      mesesPagos: ['abril', 'julio', 'octubre'],
      diaCargo: 20,
      declaracionAnual: 'enero del año siguiente',
      opcionExtraordinaria2027: 'marzo de 2027',
      renunciaMinimaAnios: 3
    },
    verifactu: { fechaLimiteAdaptacion: '2028-10-06' }
  };

  // ===========================================================================
  // UTILIDADES
  // ===========================================================================
  const num = (v) => {
    const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : Number(v);
    return isFinite(n) ? n : 0;
  };
  const redondear = (v, dec = 2) => {
    const f = Math.pow(10, dec);
    return Math.round((v + Number.EPSILON) * f) / f;
  };
  const ejercicioValido = (ej, tabla) => {
    const anios = Object.keys(tabla).map(Number).filter((n) => !isNaN(n)).sort();
    if (tabla[ej]) return ej;
    return ej < anios[0] ? anios[0] : anios[anios.length - 1];
  };

  function aplicarEscala(base, escala) {
    if (!(base > 0)) return 0;
    let cuota = 0;
    let anterior = 0;
    for (const t of escala) {
      if (base <= anterior) break;
      cuota += (Math.min(base, t.hasta) - anterior) * t.tipo;
      anterior = t.hasta;
    }
    return cuota;
  }

  // ===========================================================================
  // IRPF
  // ===========================================================================

  /** Cuota íntegra de la base general: tarifa(base) − tarifa(mínimo personal y familiar). */
  function cuotaIRPFGeneral(base, minimo = PARAMETROS.irpf.minimoPersonal) {
    base = Math.max(0, num(base));
    const cuotaBase = aplicarEscala(base, PARAMETROS.irpf.escalaGeneral);
    const cuotaMinimo = aplicarEscala(Math.min(base, num(minimo)), PARAMETROS.irpf.escalaGeneral);
    return Math.max(0, cuotaBase - cuotaMinimo);
  }

  function cuotaIRPFAhorro(base) {
    return aplicarEscala(Math.max(0, num(base)), PARAMETROS.irpf.escalaAhorro);
  }

  function tipoMarginalIRPF(base) {
    for (const t of PARAMETROS.irpf.escalaGeneral) if (base <= t.hasta) return t.tipo;
    return PARAMETROS.irpf.escalaGeneral[PARAMETROS.irpf.escalaGeneral.length - 1].tipo;
  }

  /**
   * Rendimiento neto de actividad en estimación directa.
   * modalidad: 'simplificada' (aplica gastos de difícil justificación) | 'normal'.
   */
  function rendimientoNetoActividad({ rendimientoPrevio, ejercicio = 2026, modalidad = 'simplificada' }) {
    const previo = num(rendimientoPrevio);
    const ej = ejercicioValido(ejercicio, PARAMETROS.irpf.dificilJustificacion);
    const p = PARAMETROS.irpf.dificilJustificacion[ej];
    const dificil = modalidad === 'simplificada' && previo > 0 ? Math.min(previo * p.pct, p.max) : 0;
    return { previo, dificilJustificacion: dificil, pct: p.pct, max: p.max, neto: previo - dificil };
  }

  /** IRPF estimado de un autónomo (solo rendimientos de actividad). */
  function irpfAutonomo({ rendimientoPrevio, ejercicio = 2026, modalidad = 'simplificada', reduccionesBase = 0, minimo }) {
    const rn = rendimientoNetoActividad({ rendimientoPrevio, ejercicio, modalidad });
    const base = Math.max(0, rn.neto - num(reduccionesBase));
    const cuota = cuotaIRPFGeneral(base, minimo);
    return {
      ...rn,
      baseLiquidable: base,
      cuota,
      tipoMedio: base > 0 ? cuota / base : 0,
      tipoMarginal: base > 0 ? tipoMarginalIRPF(base) : 0
    };
  }

  // ===========================================================================
  // IMPUESTO SOBRE SOCIEDADES
  // ===========================================================================
  /** tipoEntidad: 'micro' | 'erd' | 'general' | 'nueva' */
  function cuotaIS(base, tipoEntidad = 'micro', ejercicio = 2026) {
    base = Math.max(0, num(base));
    const ej = ejercicioValido(ejercicio, PARAMETROS.is);
    const t = PARAMETROS.is[ej][tipoEntidad] ?? PARAMETROS.is[ej].general;
    return Array.isArray(t) ? aplicarEscala(base, t) : base * t;
  }

  function tipoEfectivoIS(base, tipoEntidad, ejercicio) {
    return base > 0 ? cuotaIS(base, tipoEntidad, ejercicio) / base : 0;
  }

  /** Planificación de cierre de una S.L.: reserva de capitalización, nivelación y deducciones. */
  function planCierreSL({ baseImponible, tipoEntidad = 'micro', ejercicio = 2026, incrementoFondosPropios = 0, aplicarNivelacion = false, deducciones = 0 }) {
    const bai = num(baseImponible);
    const rc = PARAMETROS.is.reservaCapitalizacion;
    const limite = tipoEntidad === 'micro' ? rc.limiteBaseMicro : rc.limiteBase;
    const redCapitalizacion = bai > 0 ? Math.min(num(incrementoFondosPropios) * rc.pct, bai * limite) : 0;
    const baseTrasCap = Math.max(0, bai - redCapitalizacion);
    // La reserva de nivelación solo es aplicable a empresas de reducida dimensión.
    const puedeNivelar = aplicarNivelacion && tipoEntidad !== 'general';
    const redNivelacion = puedeNivelar ? Math.min(baseTrasCap * PARAMETROS.is.reservaNivelacion.pct, PARAMETROS.is.reservaNivelacion.max) : 0;
    const baseFinal = Math.max(0, baseTrasCap - redNivelacion);
    const cuotaSin = cuotaIS(bai, tipoEntidad, ejercicio);
    const cuotaCon = Math.max(0, cuotaIS(baseFinal, tipoEntidad, ejercicio) - num(deducciones));
    return {
      cuotaSin, cuotaCon, ahorro: Math.max(0, cuotaSin - cuotaCon),
      redCapitalizacion, redNivelacion, baseFinal,
      avisos: aplicarNivelacion && !puedeNivelar ? ['La reserva de nivelación solo la pueden aplicar empresas de reducida dimensión (INCN < 10 M€).'] : []
    };
  }

  /** Planificación de cierre de un autónomo: PPES, inversiones anticipadas y gastos afectos. */
  function planCierreAutonomo({ rendimientoPrevio, ejercicio = 2026, modalidad = 'simplificada', ppes = 0, inversionAnticipada = 0, gastosAfectos = 0 }) {
    const ppesAplicado = Math.min(num(ppes), PARAMETROS.irpf.ppesLimiteAutonomo);
    const sin = irpfAutonomo({ rendimientoPrevio, ejercicio, modalidad });
    const con = irpfAutonomo({
      rendimientoPrevio: Math.max(0, num(rendimientoPrevio) - num(inversionAnticipada) - num(gastosAfectos)),
      ejercicio, modalidad, reduccionesBase: ppesAplicado
    });
    return { sin, con, ppesAplicado, ahorro: Math.max(0, sin.cuota - con.cuota) };
  }

  /**
   * Extracción de liquidez del socio de una S.L.
   * Compara 100 % nómina frente a mix nómina + dividendos, incluyendo el IS que soporta
   * la parte que se reparte como dividendo (la nómina es gasto deducible; el dividendo no).
   */
  function extraccionSocio({ importe, pctNominaMix = 0.6, tipoEntidad = 'micro', ejercicio = 2026, baseISRestoSociedad = 0 }) {
    const total = Math.max(0, num(importe));
    const irpfNomina100 = cuotaIRPFGeneral(total);
    const nomina = total * pctNominaMix;
    const dividendo = total - nomina;
    // Beneficio antes de IS necesario para repartir `dividendo` neto (punto fijo:
    // P − [IS(resto + P) − IS(resto)] = dividendo).
    const baseResto = Math.max(0, num(baseISRestoSociedad));
    const isIncremental = (p) => cuotaIS(baseResto + p, tipoEntidad, ejercicio) - cuotaIS(baseResto, tipoEntidad, ejercicio);
    let beneficioNecesario = dividendo;
    for (let i = 0; i < 30; i++) beneficioNecesario = dividendo + isIncremental(beneficioNecesario);
    const isDividendo = beneficioNecesario - dividendo;
    const irpfMix = cuotaIRPFGeneral(nomina) + cuotaIRPFAhorro(dividendo);
    const costeMix = irpfMix + isDividendo;
    return {
      nomina100: { coste: irpfNomina100, irpf: irpfNomina100 },
      mix: { nomina, dividendo, irpf: irpfMix, isSociedad: isDividendo, coste: costeMix },
      ahorroMix: irpfNomina100 - costeMix
    };
  }

  /**
   * ¿Autónomo o S.L.? Compara la carga fiscal anual de un mismo beneficio.
   * S.L.: el titular cobra `sueldo` (deducible) y el resto tributa en IS; si se reparte,
   * tributa además como dividendo. Se añade un coste de estructura anual de la S.L.
   */
  function comparativaAutonomoVsSL({ beneficio, sueldoDeseado, ejercicio = 2027, tipoEntidad = 'micro', repartirResto = false, costeEstructuraSL = 1800, modalidad = 'simplificada' }) {
    const b = Math.max(0, num(beneficio));
    const aut = irpfAutonomo({ rendimientoPrevio: b, ejercicio, modalidad });
    const sueldo = Math.min(Math.max(0, num(sueldoDeseado)), Math.max(0, b - costeEstructuraSL));
    const baseIS = Math.max(0, b - sueldo - costeEstructuraSL);
    const is = cuotaIS(baseIS, tipoEntidad, ejercicio);
    const irpfSueldo = cuotaIRPFGeneral(sueldo);
    const dividendo = repartirResto ? baseIS - is : 0;
    const irpfDiv = cuotaIRPFAhorro(dividendo);
    const totalSL = is + irpfSueldo + irpfDiv + costeEstructuraSL;
    const diferencia = aut.cuota - totalSL;
    return {
      autonomo: { cuota: aut.cuota, tipoMarginal: aut.tipoMarginal },
      sl: { sueldo, baseIS, is, irpfSueldo, irpfDividendo: irpfDiv, costeEstructura: costeEstructuraSL, total: totalSL, retenidoEnSociedad: repartirResto ? 0 : baseIS - is },
      diferencia,
      recomendacion: diferencia > 3000 ? 'sl' : diferencia > 0 ? 'estudiar' : 'autonomo'
    };
  }

  // ===========================================================================
  // RDL 43/2026: PAGOS FRACCIONADOS (MODELO 130) DESDE 2027
  // ===========================================================================
  /**
   * @param incnReferencia       INCN del período de referencia (para 2027 es 2025), elevado al año si se inició.
   * @param cuotaDiferencialRef  Cuota diferencial de la Renta del período de referencia (negativa = a devolver).
   * @param pagosFraccionadosRef Pagos fraccionados ingresados en ese período por la actividad.
   * @param pctIngresosConRetencion  % de ingresos sometidos a retención el año anterior (profesionales).
   * @param esProfesional        true si la actividad es profesional.
   * @param tipoMedioReferencia  Tipo medio estatal + autonómico del período de referencia (0–1).
   * @param rendimientoNetoAcumulado  Rendimiento neto acumulado del año hasta el trimestre (cálculo general).
   * @param pagosAnterioresAnio  Pagos fraccionados ya ingresados en el año.
   * @param rendimientoNetoReferencia Rendimiento neto del período de referencia (para la modalidad de tipo medio).
   */
  function pagosFraccionados2027({ incnReferencia, cuotaDiferencialRef, pagosFraccionadosRef, pctIngresosConRetencion = 0, esProfesional = false, tipoMedioReferencia = 0, rendimientoNetoAcumulado = 0, pagosAnterioresAnio = 0, rendimientoNetoReferencia = 0, sinActividadEnReferencia = false, ceutaMelilla = false }) {
    const P = PARAMETROS.irpf.pagosFraccionados;
    const incn = num(incnReferencia);
    const cuotaDif = num(cuotaDiferencialRef);
    const pagosRef = num(pagosFraccionadosRef);
    const motivos = [];

    // 1) Exoneración por retenciones (profesionales, ≥ 70 %).
    const exentoRetenciones = esProfesional && num(pctIngresosConRetencion) >= P.pctRetencionProfesionales;
    if (exentoRetenciones) motivos.push('Actividad profesional con al menos el 70 % de ingresos sometidos a retención el año anterior.');

    // 2) Nueva exoneración RDL 43/2026: INCN < 85.000 € y cuota diferencial negativa ≥ pagos fraccionados.
    const exentoRDL = !sinActividadEnReferencia && incn < P.limiteINCNExoneracion && cuotaDif < 0 && Math.abs(cuotaDif) >= pagosRef;
    if (exentoRDL) motivos.push(`INCN de referencia inferior a ${P.limiteINCNExoneracion.toLocaleString('es-ES')} € y la Renta salió a devolver al menos todo lo adelantado en pagos fraccionados (RDL 43/2026).`);

    const obligado = !(exentoRetenciones || exentoRDL);

    // 3) Porcentaje aplicable.
    const porcentaje = sinActividadEnReferencia || incn < P.limiteINCNReducido ? P.reducido : P.general;

    // 4) Opción por el tipo medio (requiere INCN < 250.000 € y cuota diferencial negativa con pagos realizados).
    const puedeOptarTipoMedio = incn < P.limiteINCNReducido && cuotaDif < 0 && pagosRef > 0;
    const factor = ceutaMelilla ? 1 - P.reduccionCeutaMelilla : 1;
    const pagoGeneral = Math.max(0, num(rendimientoNetoAcumulado) * porcentaje - num(pagosAnterioresAnio)) * factor;
    const pagoTipoMedio = puedeOptarTipoMedio ? 0.25 * num(rendimientoNetoReferencia) * num(tipoMedioReferencia) * factor : null;

    return {
      obligado,
      motivosExoneracion: motivos,
      porcentaje,
      pagoTrimestralGeneral: obligado ? pagoGeneral : 0,
      opcionTipoMedio: {
        disponible: obligado && puedeOptarTipoMedio,
        pagoTrimestral: obligado && puedeOptarTipoMedio ? pagoTipoMedio : null,
        plazo: 'Modelo 036 en diciembre (para 2027: también en marzo de 2027). Domiciliación automática el último día del plazo.'
      }
    };
  }

  // ===========================================================================
  // RDL 43/2026: RÉGIMEN ESPECIAL DE DECLARACIÓN ANUAL DEL IVA (REDA) DESDE 2027
  // ===========================================================================
  function reda({ esPersonaFisicaOAtribucion = true, volumenOperacionesAnterior = 0, inicioActividad = false, diasActividadAnioAnterior = 365, regimenSimplificado = false, criterioCaja = false, grupoEntidades = false, liquidacionMensual = false, soloPorREDEME = false, cuentaCorrienteTributaria = false, cuotaIVAAnualAnterior = 0 }) {
    const R = PARAMETROS.reda;
    let volumen = num(volumenOperacionesAnterior);
    const dias = Math.max(1, Math.min(365, num(diasActividadAnioAnterior) || 365));
    if (dias < 365) volumen = (volumen / dias) * 365; // elevación al año
    const impedimentos = [];
    if (!esPersonaFisicaOAtribucion) impedimentos.push('Solo pueden optar personas físicas o entidades en atribución de rentas con todos sus socios personas físicas.');
    if (!inicioActividad && volumen > R.limiteVolumenOperaciones) impedimentos.push(`El volumen de operaciones del año anterior (${Math.round(volumen).toLocaleString('es-ES')} €) supera ${R.limiteVolumenOperaciones.toLocaleString('es-ES')} €.`);
    if (regimenSimplificado) impedimentos.push('Incompatible con el régimen simplificado (módulos) del IVA.');
    if (criterioCaja) impedimentos.push('Incompatible con el régimen especial del criterio de caja (se puede renunciar al optar).');
    if (grupoEntidades) impedimentos.push('Incompatible con el régimen de grupo de entidades.');
    if (liquidacionMensual && !soloPorREDEME) impedimentos.push('Incompatible con la liquidación mensual (salvo si es solo por estar en el REDEME, que se abandona al optar).');
    if (cuentaCorrienteTributaria) impedimentos.push('Incompatible con el sistema de cuenta corriente tributaria.');

    const base = inicioActividad ? 0 : Math.max(0, num(cuotaIVAAnualAnterior));
    const pago = base / 4;
    const pagos = R.mesesPagos.map((mes) => ({ mes, importe: pago, cargo: `${R.diaCargo} de ${mes}` }));
    return {
      puedeOptar: impedimentos.length === 0,
      impedimentos,
      volumenComputado: volumen,
      pagosACuenta: pagos,
      totalAdelantado: pago * 3,
      pendienteDeclaracionAnual: base - pago * 3,
      notas: [
        'Opción en el modelo 036 en diciembre del año anterior o al iniciar la actividad. Para 2027, plazo extraordinario en marzo de 2027.',
        'La AEAT informa del importe entre el 1 y el 5 de abril, julio y octubre y lo carga el día 20. No se puede aplazar ni fraccionar.',
        'La declaración anual se presenta en enero del año siguiente. La renuncia obliga a permanecer fuera al menos 3 años.',
        'Si el resultado del año anterior no fue positivo, o se inicia la actividad, los pagos a cuenta son cero.'
      ]
    };
  }

  // ===========================================================================
  // MÓDULOS (ESTIMACIÓN OBJETIVA) 2026–2027
  // ===========================================================================
  function limitesModulos({ rendimientosIntegros = 0, facturacionAEmpresarios = 0, compras = 0 }) {
    const M = PARAMETROS.modulos;
    const excesos = [];
    if (num(rendimientosIntegros) > M.limiteRendimientosIntegros) excesos.push(`Rendimientos íntegros > ${M.limiteRendimientosIntegros.toLocaleString('es-ES')} €`);
    if (num(facturacionAEmpresarios) > M.limiteFacturacionEmpresarios) excesos.push(`Facturación a empresarios > ${M.limiteFacturacionEmpresarios.toLocaleString('es-ES')} €`);
    if (num(compras) > M.limiteCompras) excesos.push(`Compras (sin inmovilizado) > ${M.limiteCompras.toLocaleString('es-ES')} €`);
    return { puedeSeguir: excesos.length === 0, excesos, plazoRenuncia: M.plazoRenuncia, reduccion2026: M.reduccion2026 };
  }

  // ===========================================================================
  // DIAGNÓSTICO FINANCIERO INTEGRAL (PGC)
  // ===========================================================================
  const CAMPOS = [
    'ventas', 'compras', 'subcontratas', 'personal', 'retribucionSocio', 'alquiler', 'otrosFijos',
    'amortizacion', 'intereses', 'pagosCuenta', 'anc', 'existencias', 'clientes', 'tesoreria',
    'pn', 'pnc', 'pcBancario', 'pcOperativo', 'diasStock', 'diasCobro', 'diasPago',
    'capex2026', 'amortDeuda', 'retiradasTitular', 'metaCrecimiento', 'metaAhorroFijos', 'capex2027', 'metaCaja', 'metaSueldo'
  ];

  function normalizarEntrada(e = {}) {
    const d = { perfil: e.perfil === 'autonomo' ? 'autonomo' : 'sl' };
    for (const c of CAMPOS) d[c] = num(e[c]);
    d.nombreEmpresa = String(e.nombreEmpresa || 'Tu negocio').slice(0, 120);
    d.modalidad = e.modalidad === 'normal' ? 'normal' : 'simplificada';
    d.tipoEntidad = ['micro', 'erd', 'general', 'nueva'].includes(e.tipoEntidad) ? e.tipoEntidad : 'micro';
    d.metodoPresupuesto = ['pbc', 'flexible', 'incremental'].includes(e.metodoPresupuesto) ? e.metodoPresupuesto : 'pbc';
    d.fiscal = e.fiscal || {};
    return d;
  }

  function impuestoBeneficio(d, bai, ejercicio) {
    if (d.perfil === 'autonomo') {
      const r = irpfAutonomo({ rendimientoPrevio: bai, ejercicio, modalidad: d.modalidad });
      return { impuesto: r.cuota, detalle: r };
    }
    return { impuesto: cuotaIS(bai, d.tipoEntidad, ejercicio), detalle: null };
  }

  function diagnostico(entrada) {
    const d = normalizarEntrada(entrada);
    const costesVariables = d.compras + d.subcontratas;
    const costesFijosDesembolsables = d.personal + d.retribucionSocio + d.alquiler + d.otrosFijos;
    const costesFijosTotales = costesFijosDesembolsables + d.amortizacion;
    const margenBruto = d.ventas - costesVariables;
    const ebitda = margenBruto - costesFijosDesembolsables;
    const baii = ebitda - d.amortizacion;
    const bai = baii - d.intereses;
    const imp = impuestoBeneficio(d, bai, 2026);
    const impuesto = imp.impuesto;
    const beneficioNeto = bai - impuesto;
    const cuotaDiferencial = impuesto - d.pagosCuenta; // + a pagar / − a devolver

    const ac = d.existencias + d.clientes + d.tesoreria;
    const activoTotal = d.anc + ac;
    // En autónomos, lo que el titular retira para sí reduce el capital del negocio.
    const pnTotal = d.pn + beneficioNeto - (d.perfil === 'autonomo' ? d.retiradasTitular : 0);
    const pcTotal = d.pcBancario + d.pcOperativo;
    const pasivoExigible = d.pnc + pcTotal;
    const deudaFinanciera = d.pnc + d.pcBancario;

    const cashFlowOperativo = beneficioNeto + d.amortizacion;
    const freeCashFlow = cashFlowOperativo - d.capex2026 - d.amortDeuda;

    const ratioMC = d.ventas > 0 ? margenBruto / d.ventas : 0;
    const puntoEquilibrio = ratioMC > 0 ? costesFijosTotales / ratioMC : 0;
    const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
    const div = (a, b) => (b > 0 ? a / b : 0);

    const fondoManiobra = pnTotal + d.pnc - d.anc;
    const nof = ac - d.pcOperativo;
    const cicloCaja = d.diasStock + d.diasCobro - d.diasPago;
    const deudaNetaEbitda = ebitda > 0 ? (deudaFinanciera - d.tesoreria) / ebitda : null;

    const r = {
      perfil: d.perfil, nombreEmpresa: d.nombreEmpresa,
      ventas: d.ventas, costesVariables, margenBruto, margenBrutoPct: pct(margenBruto, d.ventas),
      costesFijosDesembolsables, costesFijosTotales, amortizacion: d.amortizacion,
      ebitda, ebitdaPct: pct(ebitda, d.ventas), baii, margenOperativoPct: pct(baii, d.ventas),
      intereses: d.intereses, bai, impuesto, tipoEfectivo: pct(impuesto, bai), beneficioNeto,
      margenNetoPct: pct(beneficioNeto, d.ventas), pagosCuenta: d.pagosCuenta, cuotaDiferencial,
      detalleIRPF: imp.detalle,
      anc: d.anc, ac, activoTotal, pnTotal, pnc: d.pnc, pcBancario: d.pcBancario, pcOperativo: d.pcOperativo,
      pcTotal, pasivoExigible, deudaFinanciera, tesoreria: d.tesoreria,
      cashFlowOperativo, freeCashFlow,
      puntoEquilibrio, margenSeguridadPct: pct(d.ventas - puntoEquilibrio, d.ventas),
      apalancamientoOperativo: baii > 0 ? margenBruto / baii : 0,
      coberturaIntereses: d.intereses > 0 ? baii / d.intereses : null,
      rotacionActivo: div(d.ventas, activoTotal),
      rentabilidadEconomica: pct(baii, activoTotal),
      apalancamientoFinanciero: div(activoTotal, pnTotal),
      rentabilidadFinanciera: pct(beneficioNeto, pnTotal),
      costeDeudaPct: pct(d.intereses, deudaFinanciera),
      fondoManiobra, nof, diffFmNof: fondoManiobra - nof,
      diasStock: d.diasStock, diasCobro: d.diasCobro, diasPago: d.diasPago, cicloCaja,
      cajaLiberada10DiasCobro: (d.ventas * 1.21 / 365) * 10,
      deudaNetaEbitda,
      ratios: {
        liquidezInmediata: div(d.tesoreria, pcTotal),
        acidTest: div(d.tesoreria + d.clientes, pcTotal),
        solvenciaTecnica: div(ac, pcTotal),
        garantia: div(activoTotal, pasivoExigible),
        endeudamiento: div(pasivoExigible, pnTotal),
        dependenciaFinanciera: div(pasivoExigible, activoTotal)
      }
    };
    r.alertas = alertas(r, d);
    r.escenarios2027 = escenarios2027(d, r);
    r.fiscal = analisisFiscal(d, r);
    return r;
  }

  function alertas(r, d) {
    const a = [];
    if (r.ventas <= 0) return a;
    if (r.freeCashFlow < 0) a.push({ nivel: 'alto', texto: 'El cash flow libre es negativo: el negocio consume más caja de la que genera tras inversiones y deuda.' });
    if (r.fondoManiobra < 0) a.push({ nivel: 'alto', texto: 'Fondo de maniobra negativo: parte del inmovilizado se financia con deuda a corto plazo.' });
    else if (r.diffFmNof < 0) a.push({ nivel: 'medio', texto: 'Las necesidades operativas de fondos superan el fondo de maniobra: dependes de pólizas o crédito a corto.' });
    if (r.margenSeguridadPct < 15) a.push({ nivel: 'medio', texto: 'Margen de seguridad inferior al 15 %: una caída moderada de ventas te llevaría a pérdidas.' });
    if (r.deudaFinanciera > 0 && r.rentabilidadEconomica < r.costeDeudaPct) a.push({ nivel: 'medio', texto: 'La deuda cuesta más de lo que rinden tus activos (apalancamiento negativo).' });
    if (r.deudaNetaEbitda !== null && r.deudaNetaEbitda > 3) a.push({ nivel: 'medio', texto: 'Deuda financiera neta superior a 3 veces el EBITDA: nivel de endeudamiento alto para la banca.' });
    if (r.cuotaDiferencial > 0 && r.impuesto > 0 && r.cuotaDiferencial / r.impuesto > 0.5) a.push({ nivel: 'info', texto: 'Más de la mitad del impuesto quedará pendiente para la declaración anual: reserva tesorería.' });
    if (d.perfil === 'autonomo' && r.ventas < 85000) a.push({ nivel: 'info', texto: 'Con menos de 85.000 € de facturación puedes beneficiarte del nuevo IVA anual (REDA) y, si la Renta sale a devolver, de no presentar el modelo 130 (RDL 43/2026). Revisa la pestaña de novedades.' });
    return a;
  }

  function escenarios2027(d, r) {
    const crec = d.metaCrecimiento / 100;
    const ahorroF = d.metaAhorroFijos / 100;
    const ratioCV = d.ventas > 0 ? r.costesVariables / d.ventas : 0.3;
    // En autónomos, la retribución objetivo del titular no es gasto deducible: se mantiene la cuota RETA.
    const fijosSinTitular = (d.personal + d.alquiler + d.otrosFijos) * (1 - ahorroF);
    const retribucion = d.perfil === 'autonomo' ? d.retribucionSocio : d.metaSueldo;
    const fijos2027 = Math.max(0, fijosSinTitular) + retribucion;
    const amort2027 = d.amortizacion + d.capex2027 * 0.2;
    const sim = (c) => {
      const v = d.ventas * (1 + c);
      const cv = v * ratioCV;
      const mb = v - cv;
      const ebitda = mb - fijos2027;
      const baii = ebitda - amort2027;
      const bai = baii - d.intereses * 0.85;
      const imp = impuestoBeneficio(d, bai, 2027).impuesto;
      const bn = bai - imp;
      const extraccionAutonomo = d.perfil === 'autonomo' ? Math.min(d.metaSueldo, Math.max(0, bn)) : 0;
      const caja = d.tesoreria + bn + amort2027 - d.capex2027 - d.amortDeuda - extraccionAutonomo;
      return { ventas: v, costesVariables: cv, margenBruto: mb, costesFijos: fijos2027, ebitda, impuesto: imp, beneficioNeto: bn, caja, cumpleMetaCaja: caja >= d.metaCaja };
    };
    const objetivo = sim(crec);
    const pesos = [
      { q: 'T1 2027 (ene–mar)', peso: 0.21, hito: 'Cierre fiscal 2026, opción REDA / tipo medio (marzo) y arranque del presupuesto' },
      { q: 'T2 2027 (abr–jun)', peso: 0.26, hito: 'Renta / Sociedades 2026 y primer pago a cuenta del IVA anual (20 de abril)' },
      { q: 'T3 2027 (jul–sep)', peso: 0.24, hito: 'Control de desviaciones y segundo pago a cuenta del IVA (20 de julio)' },
      { q: 'T4 2027 (oct–dic)', peso: 0.29, hito: 'Tercer pago a cuenta del IVA (20 de octubre) y precierre fiscal 2027' }
    ];
    let cajaAcum = d.tesoreria;
    const trimestres = pesos.map((t) => {
      const ventas = objetivo.ventas * t.peso;
      const ebitda = objetivo.margenBruto * t.peso - objetivo.costesFijos * 0.25;
      const flujo = objetivo.beneficioNeto * t.peso + amort2027 * 0.25 - d.capex2027 * 0.25 - d.amortDeuda * 0.25 - (d.perfil === 'autonomo' ? Math.min(d.metaSueldo, Math.max(0, objetivo.beneficioNeto)) * 0.25 : 0);
      cajaAcum += flujo;
      return { trimestre: t.q, peso: t.peso, ventas, ebitda, cajaAcumulada: cajaAcum, hito: t.hito };
    });
    return { conservador: sim(crec * 0.5), objetivo, expansivo: sim(crec + 0.1), trimestres, metaCaja: d.metaCaja };
  }

  function analisisFiscal(d, r) {
    const f = d.fiscal || {};
    if (d.perfil === 'autonomo') {
      const plan = planCierreAutonomo({
        rendimientoPrevio: r.bai, ejercicio: 2026, modalidad: d.modalidad,
        ppes: f.ppes ?? 0, inversionAnticipada: f.inversion ?? 0, gastosAfectos: f.gastos ?? 0
      });
      const comparativa = comparativaAutonomoVsSL({ beneficio: r.bai, sueldoDeseado: d.metaSueldo || 30000, ejercicio: 2027, modalidad: d.modalidad });
      const pf = pagosFraccionados2027({
        incnReferencia: d.ventas, cuotaDiferencialRef: r.cuotaDiferencial, pagosFraccionadosRef: d.pagosCuenta,
        tipoMedioReferencia: r.detalleIRPF ? r.detalleIRPF.tipoMedio : 0,
        rendimientoNetoAcumulado: r.bai / 4, rendimientoNetoReferencia: r.bai
      });
      return { tipo: 'autonomo', plan, comparativa, pagosFraccionados2027: pf, ahorro: plan.ahorro };
    }
    const plan = planCierreSL({
      baseImponible: r.bai, tipoEntidad: d.tipoEntidad, ejercicio: 2026,
      incrementoFondosPropios: f.incrementoFondosPropios ?? 0, aplicarNivelacion: !!f.nivelacion, deducciones: f.deducciones ?? 0
    });
    const extraccion = extraccionSocio({ importe: Math.max(d.retribucionSocio, d.metaSueldo, 1), tipoEntidad: d.tipoEntidad, ejercicio: 2026, baseISRestoSociedad: Math.max(0, r.bai) });
    return { tipo: 'sl', plan, extraccion, ahorro: plan.ahorro };
  }

  // ===========================================================================
  // CALENDARIO FISCAL CLAVE (RDL 43/2026)
  // ===========================================================================
  const CALENDARIO = [
    { fecha: '2026-12-31', titulo: 'Último día para renunciar o revocar módulos (IRPF) y régimen simplificado/REAGP (IVA) para 2027', ambito: 'Módulos' },
    { fecha: '2026-12-31', titulo: 'Cierre del ejercicio 2026: gastos de difícil justificación al 10 % (máx. 3.000 €) y reducción de módulos del 10 %', ambito: 'IRPF' },
    { fecha: '2027-01-01', titulo: 'Entran en vigor el REDA, el pago fraccionado al 19 % y la exoneración del modelo 130', ambito: 'IVA / IRPF' },
    { fecha: '2027-03-31', titulo: 'Plazo extraordinario (marzo 2027) para optar al REDA y al pago fraccionado por tipo medio', ambito: 'IVA / IRPF' },
    { fecha: '2027-04-20', titulo: 'Primer pago a cuenta del IVA anual (REDA), cargo automático', ambito: 'IVA' },
    { fecha: '2027-07-20', titulo: 'Segundo pago a cuenta del IVA anual (REDA)', ambito: 'IVA' },
    { fecha: '2027-10-20', titulo: 'Tercer pago a cuenta del IVA anual (REDA)', ambito: 'IVA' },
    { fecha: '2027-12-31', titulo: 'Plazo para optar o renunciar al REDA y a la modalidad de tipo medio para 2028 (modelo 036 en diciembre)', ambito: 'IVA / IRPF' },
    { fecha: '2028-01-31', titulo: 'Declaración anual del IVA 2027 para quienes estén en el REDA', ambito: 'IVA' },
    { fecha: '2028-10-06', titulo: 'Fecha límite de adaptación de los sistemas de facturación (VERI*FACTU)', ambito: 'Facturación' }
  ];

  return {
    PARAMETROS, CALENDARIO, CAMPOS,
    aplicarEscala, cuotaIRPFGeneral, cuotaIRPFAhorro, tipoMarginalIRPF,
    rendimientoNetoActividad, irpfAutonomo,
    cuotaIS, tipoEfectivoIS, planCierreSL, planCierreAutonomo,
    extraccionSocio, comparativaAutonomoVsSL,
    pagosFraccionados2027, reda, limitesModulos,
    normalizarEntrada, diagnostico, redondear
  };
});
