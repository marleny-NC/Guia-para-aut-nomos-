/* Panel Negocios con Claridad · capa de interfaz (los cálculos viven en motor-fiscal.js) */
(function () {
  'use strict';
  const M = window.MotorFiscal;
  const $ = (id) => document.getElementById(id);
  const CLAVE_GUARDADO = 'ncc-dashboard-v2';

  const estado = { perfil: 'sl', tab: 1, ultimo: null };

  // ---------------------------------------------------------------- formato
  const fmtEUR = (v) => (isFinite(v) ? new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' }).format(v) : '0 €');
  const fmtPct = (v) => (isFinite(v) ? v.toFixed(1).replace('.', ',') + '%' : '0,0%');
  const fmtNum = (v, d = 2) => (isFinite(v) ? v.toFixed(d).replace('.', ',') : '0,00');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const setText = (id, t) => { const el = $(id); if (el) el.textContent = t; };
  const setHTML = (id, h) => { const el = $(id); if (el) el.innerHTML = h; };

  // ---------------------------------------------------------------- datos ejemplo
  const EJEMPLOS = {
    sl: {
      nombre: 'Innovación & Servicios Mediterráneo S.L.',
      campos: { ventas: 240000, compras: 62000, subcontratas: 18000, personal: 44000, retribucionSocio: 36000, alquiler: 16800, otrosFijos: 14200, amortizacion: 6500, intereses: 2800, pagosCuenta: 6500, anc: 48000, existencias: 14000, clientes: 38000, tesoreria: 22200, pn: 18000, retiradasTitular: 0, pnc: 32000, pcBancario: 12000, pcOperativo: 28000, diasStock: 25, diasCobro: 48, diasPago: 35, capex2026: 12000, amortDeuda: 9500, metaCrecimiento: 18, metaAhorroFijos: 5, capex2027: 15000, metaCaja: 40000, metaSueldo: 42000, tipoEntidad: 'micro', modalidad: 'simplificada', metodoPresupuesto: 'pbc' },
      fiscal: { incrementoFondosPropios: 18000, nivelacion: 'si', deducciones: 1500, ppes: 4250, inversion: 2500, gastos: 1800 }
    },
    autonomo: {
      nombre: 'Consultoría Estratégica Valencia (autónoma)',
      campos: { ventas: 76000, compras: 6500, subcontratas: 8500, personal: 0, retribucionSocio: 3600, alquiler: 6400, otrosFijos: 7200, amortizacion: 2200, intereses: 450, pagosCuenta: 9800, anc: 11000, existencias: 0, clientes: 12500, tesoreria: 14500, pn: 18500, retiradasTitular: 28000, pnc: 6000, pcBancario: 3000, pcOperativo: 6500, diasStock: 0, diasCobro: 42, diasPago: 25, capex2026: 3500, amortDeuda: 2400, metaCrecimiento: 15, metaAhorroFijos: 6, capex2027: 5000, metaCaja: 25000, metaSueldo: 30000, tipoEntidad: 'micro', modalidad: 'simplificada', metodoPresupuesto: 'pbc' },
      fiscal: { incrementoFondosPropios: 0, nivelacion: 'no', deducciones: 0, ppes: 4250, inversion: 1500, gastos: 1200 }
    }
  };

  // ---------------------------------------------------------------- lectura/escritura de formulario
  function leerEntrada() {
    const e = { perfil: estado.perfil, nombreEmpresa: $('inp-empresa-nombre').value, fiscal: {} };
    document.querySelectorAll('[data-campo]').forEach((el) => { e[el.dataset.campo] = el.tagName === 'SELECT' ? el.value : parseFloat(el.value) || 0; });
    document.querySelectorAll('[data-fiscal]').forEach((el) => {
      e.fiscal[el.dataset.fiscal] = el.tagName === 'SELECT' ? el.value === 'si' : parseFloat(el.value) || 0;
    });
    return e;
  }

  function escribirEntrada(nombre, campos, fiscal) {
    if (nombre != null) $('inp-empresa-nombre').value = nombre;
    document.querySelectorAll('[data-campo]').forEach((el) => { if (campos[el.dataset.campo] !== undefined) el.value = campos[el.dataset.campo]; });
    document.querySelectorAll('[data-fiscal]').forEach((el) => {
      const v = fiscal ? fiscal[el.dataset.fiscal] : undefined;
      if (v !== undefined) el.value = typeof v === 'boolean' ? (v ? 'si' : 'no') : v;
    });
  }

  function guardar() {
    try {
      const e = leerEntrada();
      e.fiscal.nivelacion = e.fiscal.nivelacion ? 'si' : 'no';
      localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(e));
      $('estado-guardado').classList.remove('hidden');
    } catch (err) { /* almacenamiento no disponible: no pasa nada */ }
  }
  function recuperar() {
    try { const s = localStorage.getItem(CLAVE_GUARDADO); return s ? JSON.parse(s) : null; } catch (err) { return null; }
  }

  // ---------------------------------------------------------------- navegación
  function switchTab(n) {
    estado.tab = n;
    for (let i = 1; i <= 5; i++) {
      $(`tab-panel-${i}`).classList.toggle('hidden', i !== n);
      const b = $(`tab-btn-${i}`);
      b.classList.toggle('tab-active', i === n);
      b.classList.toggle('tab-inactive', i !== n);
      b.setAttribute('aria-selected', i === n ? 'true' : 'false');
    }
    recalcularTodo();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setPerfil(perfil, { sinRecalcular } = {}) {
    estado.perfil = perfil === 'autonomo' ? 'autonomo' : 'sl';
    const aut = estado.perfil === 'autonomo';
    const activo = 'px-3 py-1.5 rounded-md text-xs font-bold bg-amber-400 text-slate-950 shadow transition';
    const inactivo = 'px-3 py-1.5 rounded-md text-xs font-semibold text-slate-300 hover:text-white transition';
    $('btn-perfil-autonomo').className = aut ? activo : inactivo;
    $('btn-perfil-sl').className = aut ? inactivo : activo;
    setText('badge-perfil-texto', aut ? 'Régimen: autónomo persona física (IRPF, estimación directa)' : 'Régimen: sociedad limitada (Impuesto sobre Sociedades)');
    setText('lbl-retribucion-titular', aut ? 'Cuota de autónomos RETA anual (€)' : 'Retribución administrador / socio + Seguridad Social (€)');
    setText('ayuda-retribucion', aut ? 'Solo la cuota RETA es gasto deducible. Lo que retiras para ti no es gasto: tributa como rendimiento.' : 'Deducible en IS si la retribución consta en estatutos y está aprobada.');
    setText('lbl-meta-sueldo', aut ? 'Lo que quieres retirar para ti en 2027 (€)' : 'Retribución objetivo del socio en 2027 (€)');
    $('campo-modalidad').classList.toggle('hidden', !aut);
    $('campo-retiradas').classList.toggle('hidden', !aut);
    $('campo-tipo-entidad').classList.toggle('hidden', aut);
    $('simulador-autonomo').classList.toggle('hidden', !aut);
    $('simulador-sl').classList.toggle('hidden', aut);
    setText('fiscal-titulo', aut ? 'Simulador de ahorro fiscal cierre 2026 · autónomos (IRPF)' : 'Ingeniería fiscal cierre 2026 · sociedades limitadas (IS)');
    if (!sinRecalcular) recalcularTodo();
  }

  function cargarEjemplo() {
    const ej = EJEMPLOS[estado.perfil];
    escribirEntrada(ej.nombre, ej.campos, ej.fiscal);
    sembrarCalculadorasRDL(true);
    recalcularTodo();
  }

  function limpiarDatos() {
    const ceros = {};
    M.CAMPOS.forEach((c) => (ceros[c] = 0));
    ceros.metaCrecimiento = 15; ceros.metaAhorroFijos = 5;
    escribirEntrada('Mi empresa / proyecto', ceros, { incrementoFondosPropios: 0, deducciones: 0, ppes: 0, inversion: 0, gastos: 0 });
    sembrarCalculadorasRDL(true);
    recalcularTodo();
    switchTab(1);
    $('inp-ventas').focus();
  }

  function exportarDatos() {
    const datos = { generado: new Date().toISOString(), version: M.PARAMETROS.version, entrada: leerEntrada(), resultado: estado.ultimo };
    const blob = new Blob([JSON.stringify(datos, (k, v) => (v === Infinity ? null : v), 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `diagnostico-${(datos.entrada.nombreEmpresa || 'negocio').toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------------------------------------------------------------- render principal
  function recalcularTodo() {
    const entrada = leerEntrada();
    const r = M.diagnostico(entrada);
    estado.ultimo = r;

    // Barra superior
    setText('top-ventas', fmtEUR(r.ventas));
    setText('top-ebitda', fmtEUR(r.ebitda));
    setText('top-fcf', fmtEUR(r.freeCashFlow));
    $('top-fcf').className = r.freeCashFlow >= 0 ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold';

    // Aviso de cuadre de balance
    const descuadre = r.activoTotal - (r.pnTotal + r.pasivoExigible);
    const aviso = $('aviso-balance');
    if (r.activoTotal > 0 && Math.abs(descuadre) > Math.max(1000, r.activoTotal * 0.05)) {
      aviso.className = 'text-[11px] rounded-lg p-2.5 bg-amber-50 border border-amber-200 text-amber-900';
      aviso.textContent = `El balance no cuadra: activo ${fmtEUR(r.activoTotal)} frente a patrimonio neto (con el resultado 2026${r.perfil === 'autonomo' ? ' y tus retiradas' : ''}) + pasivo ${fmtEUR(r.pnTotal + r.pasivoExigible)}. Diferencia ${fmtEUR(descuadre)}. Revisa las cifras para que los ratios sean fiables.`;
    } else aviso.className = 'hidden';

    renderDiagnostico(r);
    renderFiscal(r, entrada);
    renderEscenarios(r, entrada);
    renderRDL();
    guardar();
  }

  function renderDiagnostico(r) {
    setHTML('panel-alertas', r.alertas.map((a) => `<div class="alerta ${a.nivel}">${a.nivel === 'alto' ? '⚠️' : a.nivel === 'medio' ? '🟡' : 'ℹ️'} ${esc(a.texto)}</div>`).join(''));

    setText('kpi-margen-bruto', fmtEUR(r.margenBruto));
    setText('kpi-margen-bruto-pct', `${fmtPct(r.margenBrutoPct)} s/ventas`);
    setText('kpi-ebitda', fmtEUR(r.ebitda));
    setText('kpi-ebitda-pct', `${fmtPct(r.ebitdaPct)} margen`);
    setText('kpi-baii', fmtEUR(r.baii));
    setText('kpi-baii-pct', `${fmtPct(r.margenOperativoPct)} sobre ventas`);
    setText('kpi-bn', fmtEUR(r.beneficioNeto));
    setText('kpi-impuesto-est', `${r.perfil === 'autonomo' ? 'IRPF' : 'IS'} est.: ${fmtEUR(r.impuesto)} (${fmtPct(r.tipoEfectivo)})`);
    setText('kpi-fcf', fmtEUR(r.freeCashFlow));
    $('kpi-fcf').className = `kpi-valor ${r.freeCashFlow >= 0 ? '!text-emerald-700' : '!text-rose-700'}`;
    const dif = r.freeCashFlow - r.beneficioNeto;
    setText('kpi-fcf-diff', `${dif >= 0 ? '+' : ''}${fmtEUR(dif)} vs. beneficio`);
    setText('kpi-breakeven', fmtEUR(r.puntoEquilibrio));
    setText('kpi-margen-seguridad', `Seguridad: ${fmtPct(r.margenSeguridadPct)}`);
    $('kpi-margen-seguridad').className = `text-xs font-semibold ${r.margenSeguridadPct >= 15 ? 'text-emerald-700' : 'text-rose-700'}`;

    // DuPont
    setText('dupont-re-badge', fmtPct(r.rentabilidadEconomica));
    setText('dupont-margen', fmtPct(r.margenOperativoPct));
    setText('dupont-rotacion', `${fmtNum(r.rotacionActivo)}x`);
    let re;
    if (r.margenOperativoPct < 10 && r.rotacionActivo >= 1.5) re = `<strong>Diagnóstico de margen:</strong> buena rotación (${fmtNum(r.rotacionActivo)}x) pero margen operativo estrecho (${fmtPct(r.margenOperativoPct)}). Revisa precios y costes variables antes de buscar más volumen.`;
    else if (r.rotacionActivo < 1.2 && r.margenOperativoPct >= 12) re = `<strong>Diagnóstico de rotación:</strong> buen margen (${fmtPct(r.margenOperativoPct)}) pero los activos rotan lento (${fmtNum(r.rotacionActivo)}x). Vende más con la estructura actual o libera activos infrautilizados.`;
    else if (r.rentabilidadEconomica >= 12) re = `<strong>Equilibrio óptimo:</strong> tu activo rinde un sólido <strong>${fmtPct(r.rentabilidadEconomica)}</strong> (margen ${fmtPct(r.margenOperativoPct)} × rotación ${fmtNum(r.rotacionActivo)}x).`;
    else re = `<strong>Alerta de eficiencia:</strong> la rentabilidad económica (${fmtPct(r.rentabilidadEconomica)}) exige actuar a la vez sobre precios/costes y sobre la velocidad de cobro y rotación.`;
    setHTML('dupont-re-diagnostico', re);

    setText('dupont-rf-badge', fmtPct(r.rentabilidadFinanciera));
    setText('dupont-margen-neto', fmtPct(r.margenNetoPct));
    setText('dupont-rotacion-2', `${fmtNum(r.rotacionActivo)}x`);
    setText('dupont-apalancamiento', `${fmtNum(r.apalancamientoFinanciero)}x`);
    let rf;
    if (r.deudaFinanciera === 0) rf = `<strong>Sin apalancamiento financiero:</strong> operas solo con recursos propios. Riesgo mínimo, aunque podrías impulsar tu ROE (${fmtPct(r.rentabilidadFinanciera)}) financiando proyectos que rindan más que el coste bancario.`;
    else if (r.rentabilidadEconomica > r.costeDeudaPct) rf = `<strong>Apalancamiento positivo:</strong> tu activo rinde un <strong>${fmtPct(r.rentabilidadEconomica)}</strong>, por encima del coste de tu deuda (${fmtPct(r.costeDeudaPct)}). La deuda impulsa tu ROE hasta el <strong>${fmtPct(r.rentabilidadFinanciera)}</strong>.`;
    else rf = `<strong>Apalancamiento negativo:</strong> la deuda cuesta un ${fmtPct(r.costeDeudaPct)} y tus activos rinden un ${fmtPct(r.rentabilidadEconomica)}. Conviene amortizar la deuda más cara con excedentes de caja.`;
    setHTML('dupont-rf-diagnostico', rf);

    // FM vs NOF
    setText('val-fm', fmtEUR(r.fondoManiobra));
    setText('val-nof', fmtEUR(r.nof));
    setText('val-fm-nof-diff', fmtEUR(r.diffFmNof));
    $('val-fm-nof-diff').className = `text-base font-bold mt-0.5 ${r.diffFmNof >= 0 ? 'text-emerald-700' : 'text-rose-700'}`;
    const badge = $('badge-fm-nof');
    if (r.fondoManiobra < 0) {
      badge.className = 'text-xs font-bold px-2.5 py-1 rounded-full bg-rose-100 text-rose-800'; badge.textContent = 'Desequilibrio (FM negativo)';
      setHTML('txt-fm-nof', `⚠️ <strong>Alerta de liquidez:</strong> parte del inmovilizado se financia con deuda a corto plazo (${fmtEUR(r.fondoManiobra)}). Riesgo de tensión de tesorería.`);
    } else if (r.diffFmNof < 0) {
      badge.className = 'text-xs font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800'; badge.textContent = 'Déficit operativo (NOF > FM)';
      setHTML('txt-fm-nof', `Tus recursos permanentes cubren el inmovilizado, pero las necesidades operativas superan el fondo de maniobra en <strong>${fmtEUR(Math.abs(r.diffFmNof))}</strong>, que hoy cubres con pólizas o crédito a corto.`);
    } else {
      badge.className = 'text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800'; badge.textContent = 'Superávit financiero';
      setHTML('txt-fm-nof', `✅ <strong>Equilibrio sólido:</strong> tu fondo de maniobra (${fmtEUR(r.fondoManiobra)}) cubre tus necesidades operativas (${fmtEUR(r.nof)}) con un colchón de <strong>${fmtEUR(r.diffFmNof)}</strong>.`);
    }
    const maxMasa = Math.max(r.activoTotal, r.pnTotal + r.pasivoExigible, 1);
    const w = (v) => (Math.max(0, v) / maxMasa) * 100;
    setHTML('chart-balance-masas', `
      <div class="text-[11px] font-semibold text-slate-600 flex justify-between"><span>Activo: ${fmtEUR(r.activoTotal)}</span><span>No corriente ${fmtPct(w(r.anc))} · Corriente ${fmtPct(w(r.ac))}</span></div>
      <div class="w-full h-4 rounded overflow-hidden flex bg-slate-200"><div style="width:${w(r.anc)}%" class="bg-navy-dark"></div><div style="width:${w(r.ac)}%" class="bg-amber-400"></div></div>
      <div class="text-[11px] font-semibold text-slate-600 flex justify-between mt-1"><span>PN + pasivo: ${fmtEUR(r.pnTotal + r.pasivoExigible)}</span><span>PN ${fmtPct(w(r.pnTotal))} · Largo ${fmtPct(w(r.pnc))} · Corto ${fmtPct(w(r.pcTotal))}</span></div>
      <div class="w-full h-4 rounded overflow-hidden flex bg-slate-200"><div style="width:${w(r.pnTotal)}%" class="bg-emerald-600"></div><div style="width:${w(r.pnc)}%" class="bg-blue-700"></div><div style="width:${w(r.pcTotal)}%" class="bg-rose-500"></div></div>`);

    // PMM
    setText('val-pmm-dias', `${r.cicloCaja} días`);
    setText('pmm-d-stock', r.diasStock); setText('pmm-d-cobro', r.diasCobro); setText('pmm-d-pago', r.diasPago);
    const tot = Math.max(r.diasStock + r.diasCobro + r.diasPago, 1);
    $('bar-pmm-stock').style.width = `${(r.diasStock / tot) * 100}%`;
    $('bar-pmm-cobro').style.width = `${(r.diasCobro / tot) * 100}%`;
    $('bar-pmm-pago').style.width = `${(r.diasPago / tot) * 100}%`;
    setHTML('txt-palanca-caja', `Si reduces <strong>10 días</strong> el plazo medio de cobro, liberas unos <strong>${fmtEUR(r.cajaLiberada10DiasCobro)}</strong> de tesorería.`);
    setText('val-apalanc-op', `${fmtNum(r.apalancamientoOperativo)}x`);
    setText('val-cobertura-int', r.coberturaIntereses === null ? 'Sin deuda' : `${fmtNum(r.coberturaIntereses, 1)}x`);
    setText('val-dfn-ebitda', r.deudaNetaEbitda === null ? '–' : `${fmtNum(r.deudaNetaEbitda, 1)}x`);

    // Cascada
    const items = [
      ['Facturación neta', r.ventas, 'bg-navy-dark'], ['Margen bruto', r.margenBruto, 'bg-blue-800'], ['EBITDA', r.ebitda, 'bg-amber-500'],
      ['BAII (EBIT)', r.baii, 'bg-indigo-700'], ['Beneficio neto', r.beneficioNeto, 'bg-emerald-600'], ['Cash flow libre', r.freeCashFlow, r.freeCashFlow >= 0 ? 'bg-teal-600' : 'bg-rose-600']
    ];
    const maxC = Math.max(r.ventas, 1);
    setHTML('chart-waterfall', items.map(([l, v, c]) => `
      <div><div class="flex justify-between text-xs mb-1"><span class="font-semibold text-slate-700">${l}</span><span class="font-bold ${v < 0 ? 'text-rose-700' : 'text-navy-dark'}">${fmtEUR(v)}</span></div>
      <div class="w-full h-3 bg-slate-100 rounded-full overflow-hidden"><div class="${c} h-full rounded-full transition-all" style="width:${Math.max(2, Math.min(100, (Math.max(0, v) / maxC) * 100))}%"></div></div></div>`).join(''));

    // Ratios
    const R = r.ratios;
    const filas = [
      ['Liquidez inmediata (efectivo / PC)', R.liquidezInmediata, '0,10 – 0,30', R.liquidezInmediata >= 0.1 && R.liquidezInmediata <= 0.6, R.liquidezInmediata > 0.6, 'Óptimo', R.liquidezInmediata > 0.6 ? 'Exceso de caja ociosa' : 'Tesorería justa'],
      ['Test ácido ((efectivo + clientes) / PC)', R.acidTest, '0,80 – 1,20', R.acidTest >= 0.8, R.acidTest >= 0.5, 'Solvencia a corto sana', 'Vigilar cobros'],
      ['Solvencia técnica (AC / PC)', R.solvenciaTecnica, '1,50 – 1,80', R.solvenciaTecnica >= 1.3, R.solvenciaTecnica >= 1, 'Equilibrada', 'Margen estrecho'],
      ['Garantía (activo / pasivo)', R.garantia, '1,50 – 2,50', R.garantia >= 1.5, R.garantia >= 1.1, 'Garantía sólida', R.garantia < 1 ? 'Quiebra técnica' : 'Apalancada'],
      ['Endeudamiento (pasivo / PN)', R.endeudamiento, '0,50 – 1,00', R.endeudamiento <= 1.2 && R.endeudamiento >= 0, R.endeudamiento > 1.2 && R.endeudamiento <= 2, 'Deuda controlada', 'Alto endeudamiento'],
      ['Dependencia financiera (pasivo / activo)', R.dependenciaFinanciera, '0,40 – 0,60', R.dependenciaFinanciera >= 0.3 && R.dependenciaFinanciera <= 0.65, R.dependenciaFinanciera > 0.65 || R.dependenciaFinanciera < 0.3, 'Autonomía adecuada', R.dependenciaFinanciera > 0.65 ? 'Alta dependencia' : 'Muy capitalizada']
    ];
    setHTML('tabla-ratios-body', filas.map(([n, v, o, ok, warn, mOk, mWarn]) => `
      <tr class="border-b border-slate-100"><td class="py-2 pr-2 text-slate-700">${n}</td><td class="py-2 pr-2 font-bold text-navy-dark">${fmtNum(v)}</td><td class="py-2 pr-2 text-slate-500">${o}</td>
      <td class="py-2 text-xs font-semibold">${ok ? '🟢 ' + mOk : warn ? '🟡 ' + mWarn : '🔴 ' + mWarn}</td></tr>`).join(''));
  }

  function renderFiscal(r) {
    const f = r.fiscal;
    setText('fiscal-ahorro-total', fmtEUR(f.ahorro));
    if (f.tipo === 'autonomo') {
      setText('aut-rendimiento-previo', fmtEUR(r.bai));
      setText('aut-dificil-just', fmtEUR(f.plan.con.dificilJustificacion));
      setText('aut-irpf-sin', fmtEUR(f.plan.sin.cuota));
      setText('aut-irpf-con', fmtEUR(f.plan.con.cuota));
      const cd = r.cuotaDiferencial;
      setText('aut-cuota-diferencial', cd >= 0 ? `${fmtEUR(cd)} a pagar` : `${fmtEUR(-cd)} a devolver`);
      setText('aut-tipo-marginal', fmtPct(f.plan.sin.tipoMarginal * 100));
      const c = f.comparativa;
      const caja = $('aut-alerta-sl');
      if (c.recomendacion === 'sl') {
        caja.className = 'rounded-lg p-4 border bg-amber-50 border-amber-300';
        setHTML('aut-alerta-sl-texto', `🚨 <strong>Punto de inflexión superado.</strong> Con un rendimiento de <strong>${fmtEUR(r.bai)}</strong> tu tipo marginal es del ${fmtPct(c.autonomo.tipoMarginal * 100)}. Como S.L. en 2027 (IS micro 17 % / 20 %) cobrando ${fmtEUR(c.sl.sueldo)} de sueldo, la carga anual estimada bajaría unos <strong>${fmtEUR(c.diferencia)}</strong>, ya descontados ${fmtEUR(c.sl.costeEstructura)} de costes de estructura. Además limitas tu responsabilidad patrimonial.`);
      } else if (c.recomendacion === 'estudiar') {
        caja.className = 'rounded-lg p-4 border bg-blue-50 border-blue-200';
        setHTML('aut-alerta-sl-texto', `🔎 <strong>Zona gris.</strong> La S.L. te ahorraría solo unos ${fmtEUR(c.diferencia)} al año. Merece la pena estudiarlo si prevés crecer o quieres proteger tu patrimonio, pero no compensa solo por impuestos.`);
      } else {
        caja.className = 'rounded-lg p-4 border bg-emerald-50 border-emerald-200';
        setHTML('aut-alerta-sl-texto', `✅ Con un rendimiento de <strong>${fmtEUR(r.bai)}</strong>, seguir como autónomo es más eficiente (la S.L. costaría unos ${fmtEUR(-c.diferencia)} más al año, contando su estructura).`);
      }
      setHTML('aut-tabla-sl', `<table class="w-full text-xs"><tbody>
        <tr class="border-b"><td class="py-1.5">IRPF como autónomo (2027)</td><td class="py-1.5 text-right font-bold">${fmtEUR(c.autonomo.cuota)}</td></tr>
        <tr class="border-b"><td class="py-1.5">S.L.: IS sobre ${fmtEUR(c.sl.baseIS)} + IRPF del sueldo ${fmtEUR(c.sl.sueldo)} + estructura</td><td class="py-1.5 text-right font-bold">${fmtEUR(c.sl.total)}</td></tr>
        <tr><td class="py-1.5 text-slate-500" colspan="2">El beneficio que queda en la S.L. (${fmtEUR(c.sl.retenidoEnSociedad)}) tributaría además entre el 19 % y el 30 % si se reparte como dividendo.</td></tr></tbody></table>`);
    } else {
      setText('sl-base-previa', fmtEUR(r.bai));
      setText('sl-reducciones', fmtEUR(f.plan.redCapitalizacion + f.plan.redNivelacion));
      setText('sl-cuota-sin', fmtEUR(f.plan.cuotaSin));
      setText('sl-cuota-con', fmtEUR(f.plan.cuotaCon));
      setText('sl-avisos', f.plan.avisos.join(' '));
      setText('socio-coste-nomina', fmtEUR(f.extraccion.nomina100.coste));
      const ah = f.extraccion.ahorroMix;
      setText('socio-coste-mix', `${fmtEUR(f.extraccion.mix.coste)} (IRPF ${fmtEUR(f.extraccion.mix.irpf)} + IS ${fmtEUR(f.extraccion.mix.isSociedad)}) · ${ah >= 0 ? 'ahorro' : 'sobrecoste'} ${fmtEUR(Math.abs(ah))}`);
    }
  }

  function renderEscenarios(r, entrada) {
    const sel = $('inp-metodo-presupuesto');
    setText('badge-metodo-2027', sel.options[sel.selectedIndex].text.split(' (')[0]);
    const e = r.escenarios2027;
    const filas = [
      ['Ventas netas', r.ventas, 'ventas', true],
      ['Costes variables', -r.costesVariables, 'costesVariables', false, true],
      ['Margen bruto', r.margenBruto, 'margenBruto', true],
      ['Costes fijos (sin amortización)', -r.costesFijosDesembolsables, 'costesFijos', false, true],
      ['EBITDA', r.ebitda, 'ebitda', true],
      [r.perfil === 'autonomo' ? 'IRPF estimado' : 'Impuesto sobre Sociedades', -r.impuesto, 'impuesto', false, true],
      ['Beneficio neto', r.beneficioNeto, 'beneficioNeto', true],
      ['Tesorería final proyectada', r.tesoreria, 'caja', true]
    ];
    setHTML('tabla-escenarios-2027', filas.map(([l, c26, k, bold, neg]) => {
      const v = (esc) => (neg ? -esc[k] : esc[k]);
      const celda = (val, extra = '') => `<td class="py-2 pr-2 text-right ${val < 0 ? 'text-rose-700' : ''} ${extra}">${fmtEUR(val)}</td>`;
      const cajaCls = (esc) => (k === 'caja' ? (esc.cumpleMetaCaja ? 'bg-emerald-50' : 'bg-rose-50') : '');
      return `<tr class="border-b border-slate-100 ${bold ? 'font-bold text-navy-dark' : 'text-slate-600'}"><td class="py-2 pr-2">${l}</td>${celda(c26)}${celda(v(e.conservador), cajaCls(e.conservador))}${celda(v(e.objetivo), cajaCls(e.objetivo) + ' bg-amber-50/50')}${celda(v(e.expansivo), cajaCls(e.expansivo))}</tr>`;
    }).join(''));
    setText('txt-escenario-nota', `Meta de caja: ${fmtEUR(e.metaCaja)} (verde: se cumple; rojo: no se alcanza). ` +
      (r.perfil === 'autonomo' ? 'En autónomos, la tesorería descuenta lo que prevés retirar para ti y el IRPF usa la escala progresiva y los gastos de difícil justificación de 2027 (5 %, máx. 2.000 €).' : 'El IS 2027 aplica los tipos de la Ley 7/2024 para tu tamaño de empresa.'));
    setHTML('grid-trimestres-2027', e.trimestres.map((t) => `
      <div class="bg-slate-50 rounded-lg p-3 border border-slate-200 text-xs space-y-1">
        <div class="flex justify-between font-bold text-navy-dark"><span>${t.trimestre}</span><span class="text-amber-700">${Math.round(t.peso * 100)} %</span></div>
        <div class="flex justify-between"><span>Ventas</span><strong>${fmtEUR(t.ventas)}</strong></div>
        <div class="flex justify-between"><span>EBITDA</span><strong>${fmtEUR(t.ebitda)}</strong></div>
        <div class="flex justify-between"><span>Caja acumulada</span><strong class="${t.cajaAcumulada < 0 ? 'text-rose-700' : 'text-emerald-700'}">${fmtEUR(t.cajaAcumulada)}</strong></div>
        <p class="text-[11px] text-slate-500 pt-1">${t.hito}</p>
      </div>`).join(''));
  }

  // ---------------------------------------------------------------- pestaña RDL 43/2026
  const num = (id) => parseFloat($(id).value) || 0;
  const chk = (id) => $(id).checked;

  function sembrarCalculadorasRDL(forzar) {
    const r = M.diagnostico(leerEntrada());
    const fijar = (id, v) => { if (forzar || $(id).value === '') $(id).value = Math.round(v); };
    fijar('reda-volumen', r.ventas);
    fijar('reda-cuota', Math.max(0, (r.ventas - r.costesVariables) * 0.21)); // estimación editable
    fijar('pf-incn', r.ventas);
    fijar('pf-cuota-dif', r.cuotaDiferencial);
    fijar('pf-pagos', r.pagosCuenta);
    fijar('pf-rn', Math.max(0, r.bai));
    if (forzar || $('pf-tipo-medio').value === '') $('pf-tipo-medio').value = r.detalleIRPF ? (r.detalleIRPF.tipoMedio * 100).toFixed(1) : 0;
    fijar('mod-rend', r.ventas);
    fijar('mod-fact', r.ventas * 0.5);
    fijar('mod-compras', r.costesVariables);
    $('reda-sl').checked = estado.perfil === 'sl';
  }

  function pintarResultado(id, clase, html) { const el = $(id); el.className = `resultado ${clase}`; el.innerHTML = html; }

  function renderRDL() {
    // Calendario
    const hoy = new Date().toISOString().slice(0, 10);
    setHTML('lista-calendario', M.CALENDARIO.map((c) => {
      const pasado = c.fecha < hoy;
      const f = new Date(c.fecha + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
      return `<li class="flex gap-3 ${pasado ? 'opacity-50' : ''}"><span class="font-bold text-navy-dark w-24 flex-shrink-0">${f}</span><span class="text-slate-700">${esc(c.titulo)} <span class="text-[10px] uppercase text-amber-700 font-semibold">${esc(c.ambito)}</span></span></li>`;
    }).join(''));

    // REDA
    const rd = M.reda({
      esPersonaFisicaOAtribucion: !chk('reda-sl'), volumenOperacionesAnterior: num('reda-volumen'), inicioActividad: chk('reda-inicio'),
      regimenSimplificado: chk('reda-simplificado'), criterioCaja: chk('reda-caja'), liquidacionMensual: chk('reda-mensual'),
      soloPorREDEME: chk('reda-redeme'), cuentaCorrienteTributaria: chk('reda-ccte'), cuotaIVAAnualAnterior: num('reda-cuota')
    });
    if (rd.puedeOptar) {
      pintarResultado('reda-resultado', 'ok', `<strong>✅ Puedes optar al IVA anual.</strong><br>Pagos a cuenta: ${rd.pagosACuenta.map((p) => `${p.cargo}: <strong>${fmtEUR(p.importe)}</strong>`).join(' · ')}<br>Pendiente en la declaración anual (enero): ${fmtEUR(rd.pendienteDeclaracionAnual)} aprox.<br><span class="text-[11px]">Pasas de 4 declaraciones de IVA a 1. Plazo de opción para 2027: marzo de 2027 (modelo 036).</span>`);
    } else {
      pintarResultado('reda-resultado', 'ko', `<strong>❌ Hoy no puedes optar:</strong><ul class="list-disc pl-4 mt-1">${rd.impedimentos.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`);
    }

    // Pagos fraccionados
    const pf = M.pagosFraccionados2027({
      incnReferencia: num('pf-incn'), cuotaDiferencialRef: num('pf-cuota-dif'), pagosFraccionadosRef: num('pf-pagos'),
      esProfesional: chk('pf-profesional'), pctIngresosConRetencion: chk('pf-profesional') ? 1 : 0,
      tipoMedioReferencia: num('pf-tipo-medio') / 100, rendimientoNetoReferencia: num('pf-rn'), rendimientoNetoAcumulado: num('pf-rn') / 4
    });
    if (!pf.obligado) {
      pintarResultado('pf-resultado', 'ok', `<strong>✅ No tendrías que presentar el modelo 130.</strong><br>${pf.motivosExoneracion.map(esc).join('<br>')}`);
    } else {
      let h = `<strong>Sí presentas pagos fraccionados al ${Math.round(pf.porcentaje * 100)} %.</strong><br>Pago trimestral estimado (cálculo general): <strong>${fmtEUR(pf.pagoTrimestralGeneral)}</strong>`;
      if (pf.opcionTipoMedio.disponible) {
        const mejor = pf.opcionTipoMedio.pagoTrimestral < pf.pagoTrimestralGeneral;
        h += `<br>Con la opción de <strong>tipo medio</strong>: <strong>${fmtEUR(pf.opcionTipoMedio.pagoTrimestral)}</strong> por trimestre ${mejor ? '👉 te conviene' : ''}.<br><span class="text-[11px]">${esc(pf.opcionTipoMedio.plazo)}</span>`;
      }
      pintarResultado('pf-resultado', 'info', h);
    }

    // Módulos
    const md = M.limitesModulos({ rendimientosIntegros: num('mod-rend'), facturacionAEmpresarios: num('mod-fact'), compras: num('mod-compras') });
    if (md.puedeSeguir) pintarResultado('mod-resultado', 'ok', `<strong>✅ Dentro de los límites de 2026–2027.</strong><br>En 2026 tu rendimiento de módulos se reduce un 10 % (15 % en agrarias). Si te conviene pasar a estimación directa, renuncia antes del 31/12/2026.`);
    else pintarResultado('mod-resultado', 'ko', `<strong>❌ Superas los límites:</strong> ${md.excesos.map(esc).join('; ')}. Quedarías excluido de módulos en el ejercicio siguiente.`);
  }

  // ---------------------------------------------------------------- IA (vía función Netlify)
  function markdownSeguro(md) {
    let h = esc(md)
      .replace(/^### (.*$)/gim, '<h4>$1</h4>').replace(/^## (.*$)/gim, '<h3>$1</h3>').replace(/^# (.*$)/gim, '<h3>$1</h3>')
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/^\s*[*-] (.*$)/gim, '<li>$1</li>').replace(/^\s*\d+\. (.*$)/gim, '<li>$1</li>');
    h = h.replace(/(?:<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`);
    return h.replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
  }

  async function llamarIA(prompt, sistema) {
    const resp = await fetch('/api/ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, sistema }) });
    let data = {};
    try { data = await resp.json(); } catch (e) { /* respuesta no JSON */ }
    if (!resp.ok) {
      const err = new Error(data.mensaje || `HTTP ${resp.status}`);
      err.codigo = data.error || resp.status;
      throw err;
    }
    return data.texto;
  }

  function mensajeErrorIA(e) {
    if (e.codigo === 'sin_clave') return 'El asistente IA aún no está activado en este sitio. Hay que añadir la variable <strong>GEMINI_API_KEY</strong> en Netlify (Site configuration → Environment variables) y volver a publicar.';
    if (e.codigo === 404 || location.protocol === 'file:') return 'El asistente IA solo funciona con la web publicada en Netlify (o con <code>netlify dev</code> en local).';
    return `No se pudo conectar con el motor de IA (${esc(e.message)}). Inténtalo de nuevo en unos segundos.`;
  }

  const SISTEMA_BASE = 'Eres Marleny Gómez, directora estratégica de "Negocios con Claridad" (asesoría fiscal, contable y financiera en Valencia, España). Hablas de "ustedes" (nunca "vosotros"), con calidez, claridad pedagógica y rigor técnico basado en el Plan General de Contabilidad, la Ley del IRPF, la Ley del Impuesto sobre Sociedades y el Real Decreto-ley 43/2026 (IVA anual REDA desde 2027 para volumen ≤ 85.000 €, exoneración del modelo 130 con INCN < 85.000 € y Renta a devolver, pago fraccionado al 19 % con INCN < 250.000 €, gastos de difícil justificación 2026 al 10 % máx. 3.000 €, módulos con reducción del 10 % en 2026, VERI*FACTU hasta 6/10/2028). Tipos IS 2026: micro 19 %/21 %, reducida dimensión 23 %, general 25 %. Usa cifras exactas de los datos, viñetas claras y recomendaciones accionables. No inventes normativa; si algo depende de la comunidad autónoma o requiere revisión profesional, dilo.';

  function resumenDatos(m) {
    const f = m.fiscal;
    return `- Empresa: ${m.nombreEmpresa} | Perfil: ${m.perfil === 'autonomo' ? 'Autónomo (IRPF)' : 'Sociedad Limitada (IS)'}
- Ventas 2026: ${fmtEUR(m.ventas)} | Costes variables: ${fmtEUR(m.costesVariables)} | Margen bruto: ${fmtEUR(m.margenBruto)} (${fmtPct(m.margenBrutoPct)})
- Costes fijos: ${fmtEUR(m.costesFijosDesembolsables)} | Amortizaciones: ${fmtEUR(m.amortizacion)}
- EBITDA: ${fmtEUR(m.ebitda)} (${fmtPct(m.ebitdaPct)}) | BAII: ${fmtEUR(m.baii)} | Impuesto estimado: ${fmtEUR(m.impuesto)} | Beneficio neto: ${fmtEUR(m.beneficioNeto)}
- Pagos a cuenta 2026: ${fmtEUR(m.pagosCuenta)} | Resultado estimado de la declaración: ${m.cuotaDiferencial >= 0 ? fmtEUR(m.cuotaDiferencial) + ' a pagar' : fmtEUR(-m.cuotaDiferencial) + ' a devolver'}
- Cash flow libre: ${fmtEUR(m.freeCashFlow)} | Tesorería: ${fmtEUR(m.tesoreria)}
- Punto de equilibrio: ${fmtEUR(m.puntoEquilibrio)} (margen de seguridad ${fmtPct(m.margenSeguridadPct)})
- DuPont: ROA ${fmtPct(m.rentabilidadEconomica)} (margen ${fmtPct(m.margenOperativoPct)} × rotación ${fmtNum(m.rotacionActivo)}x) | ROE ${fmtPct(m.rentabilidadFinanciera)} | Coste deuda ${fmtPct(m.costeDeudaPct)} | Deuda neta/EBITDA ${m.deudaNetaEbitda === null ? 'n/d' : fmtNum(m.deudaNetaEbitda, 1)}
- Fondo de maniobra ${fmtEUR(m.fondoManiobra)} vs. NOF ${fmtEUR(m.nof)} (diferencia ${fmtEUR(m.diffFmNof)})
- Ciclo de caja: ${m.cicloCaja} días (stock ${m.diasStock} + cobro ${m.diasCobro} − pago ${m.diasPago}). Reducir 10 días el cobro libera ${fmtEUR(m.cajaLiberada10DiasCobro)}
- Ahorro fiscal simulado cierre 2026: ${fmtEUR(f.ahorro)}
${f.tipo === 'autonomo' ? `- Comparativa S.L. 2027: IRPF autónomo ${fmtEUR(f.comparativa.autonomo.cuota)} vs. S.L. ${fmtEUR(f.comparativa.sl.total)}` : `- Extracción socio: 100 % nómina ${fmtEUR(f.extraccion.nomina100.coste)} vs. mix ${fmtEUR(f.extraccion.mix.coste)}`}
- Alertas: ${m.alertas.map((a) => a.texto).join(' | ') || 'ninguna'}
- Plan 2027 (objetivo): ventas ${fmtEUR(m.escenarios2027.objetivo.ventas)}, EBITDA ${fmtEUR(m.escenarios2027.objetivo.ebitda)}, caja final ${fmtEUR(m.escenarios2027.objetivo.caja)} (meta ${fmtEUR(m.escenarios2027.metaCaja)})`;
  }

  async function generarDiagnosticoIA() {
    recalcularTodo();
    const m = estado.ultimo;
    const btn = $('btn-generar-ia');
    $('ia-loading').classList.remove('hidden');
    btn.disabled = true;
    const prompt = `Analiza los datos financieros y fiscales reales de este negocio:\n${resumenDatos(m)}\n\nEntrega un informe ejecutivo en estas 5 secciones:\n### 1. Diagnóstico ejecutivo sincero (beneficio vs. caja real y DuPont)\n### 2. Tres palancas de ahorro fiscal antes del 31 de diciembre de 2026\n### 3. Cómo le afecta el RDL 43/2026 en 2027 (IVA anual, modelo 130, pagos fraccionados)\n### 4. Tres escenarios estratégicos para 2027 (márgenes, ciclo de caja y retribución/inversión)\n### 5. Hoja de ruta para los próximos 90 días`;
    try {
      const texto = await llamarIA(prompt, SISTEMA_BASE);
      setHTML('ia-output-content', `<div class="flex justify-between text-[11px] text-slate-500 mb-2"><span>Dictamen estratégico · ${esc(m.nombreEmpresa)}</span><span>${new Date().toLocaleString('es-ES')}</span></div>${markdownSeguro(texto)}`);
    } catch (e) {
      setHTML('ia-output-content', `<div class="alerta medio">${mensajeErrorIA(e)}</div>`);
    } finally {
      $('ia-loading').classList.add('hidden');
      btn.disabled = false;
    }
  }

  function usarPreguntaRapida(t) { $('inp-chat-ia').value = t; enviarConsultaChatIA(); }

  async function enviarConsultaChatIA() {
    const inp = $('inp-chat-ia');
    const pregunta = inp.value.trim();
    if (!pregunta) return;
    recalcularTodo();
    const m = estado.ultimo;
    inp.value = '';
    $('btn-chat-ia').disabled = true;
    const id = 'chat-' + Date.now();
    $('chat-ia-historial').insertAdjacentHTML('afterbegin', `<div id="${id}" class="bg-slate-50 rounded-lg p-3 text-sm"><div class="font-semibold text-navy-dark">👤 ${esc(pregunta)}</div><div class="text-slate-500 mt-1 flex items-center gap-2"><span class="spinner"></span> Analizando tus números…</div></div>`);
    try {
      const resp = await llamarIA(pregunta, `${SISTEMA_BASE}\nResponde de forma concisa y accionable usando estos datos:\n${resumenDatos(m)}`);
      setHTML(id, `<div class="font-semibold text-navy-dark">👤 ${esc(pregunta)}</div><div class="prose-ia mt-2 text-slate-700">${markdownSeguro(resp)}</div>`);
    } catch (e) {
      setHTML(id, `<div class="font-semibold text-navy-dark">👤 ${esc(pregunta)}</div><div class="alerta medio mt-2">${mensajeErrorIA(e)}</div>`);
    } finally {
      $('btn-chat-ia').disabled = false;
    }
  }

  // ---------------------------------------------------------------- arranque
  function init() {
    const guardado = recuperar();
    if (guardado) {
      setPerfil(guardado.perfil, { sinRecalcular: true });
      escribirEntrada(guardado.nombreEmpresa, guardado, guardado.fiscal);
    } else {
      setPerfil('sl', { sinRecalcular: true });
      const ej = EJEMPLOS.sl;
      escribirEntrada(ej.nombre, ej.campos, ej.fiscal);
    }
    sembrarCalculadorasRDL(true);
    document.querySelectorAll('[data-campo], [data-fiscal], #inp-empresa-nombre').forEach((el) => el.addEventListener('input', recalcularTodo));
    document.querySelectorAll('select[data-campo], select[data-fiscal]').forEach((el) => el.addEventListener('change', recalcularTodo));
    document.querySelectorAll('#tab-panel-4 input').forEach((el) => el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', renderRDL));
    recalcularTodo();
  }

  Object.assign(window, { switchTab, setPerfil, cargarEjemplo, limpiarDatos, exportarDatos, recalcularTodo, generarDiagnosticoIA, usarPreguntaRapida, enviarConsultaChatIA });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
