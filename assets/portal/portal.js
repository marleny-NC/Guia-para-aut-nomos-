/*
 * Portal del cliente · Negocios con Claridad (Fase 4)
 * Cada cliente entra con su email y contraseña (y, si lo activa, doble factor).
 * La seguridad real está en la base de datos: las reglas por fila solo dejan ver
 * los datos de ese cliente y solo lo que la asesora ha aprobado.
 */
(function () {
  'use strict';

  const cfg = window.NCC_CONFIG || {};
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoy = () => new Date().toISOString().slice(0, 10);
  const fechaES = (d) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
  const fechaLarga = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const diasHasta = (d) => (d ? Math.round((Date.parse(d) - Date.parse(hoy())) / 864e5) : null);
  const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
  const fmt = (v, u) => {
    if (v == null || !isFinite(v)) return '—';
    if (u === '%') return (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' %';
    if (u === '€') return Number(v).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
    if (u === 'días') return Math.round(v) + ' días';
    return Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  };
  const fmtVar = (v, u) => (v == null ? '' : (v > 0 ? '+' : '') + (u === '%' ? (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' puntos' : fmt(v, u)));

  function aviso(destino, tipo, texto) {
    const el = typeof destino === 'string' ? $(destino) : destino;
    el.innerHTML = texto ? `<div class="mensaje ${tipo}">${esc(texto)}</div>` : '';
  }
  function errorTexto(e) {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'Email o contraseña incorrectos.';
    if (/Invalid TOTP|invalid.*code/i.test(m)) return 'El código no es correcto o ha caducado. Prueba con el siguiente.';
    if (/banned/i.test(m)) return 'Tu acceso está pausado. Habla con tu asesora.';
    if (/should be different/i.test(m)) return 'La contraseña nueva debe ser distinta de la anterior.';
    if (/weak|at least/i.test(m)) return 'La contraseña es demasiado débil: usa al menos 10 caracteres mezclando palabras y números.';
    if (/rate limit|too many/i.test(m)) return 'Demasiados intentos seguidos. Espera unos minutos.';
    return m;
  }

  // Enlaces de invitación o de contraseña olvidada: se leen antes de que Supabase limpie la dirección.
  const enlace = new URLSearchParams(location.hash.slice(1));
  const tipoEnlace = enlace.get('type');
  const errorEnlace = enlace.get('error_description') || enlace.get('error');

  if (!cfg.SUPABASE_URL || /TU-PROYECTO/.test(cfg.SUPABASE_URL)) {
    aviso('#acceso-msg', 'info', 'El portal todavía no está conectado.');
    return;
  }
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, storage: window.sessionStorage }
  });
  // Traducción automática al inglés: necesita saber quién la pide (sesión de Supabase mientras dure la migración)
  if (window.Idioma) Idioma.usarSesion(async () => { const { data } = await sb.auth.getSession(); return data && data.session && data.session.access_token; });
  const limpiarDireccion = () => history.replaceState(null, '', location.pathname);

  // ===========================================================================
  // ACCESO
  // ===========================================================================
  let factorId = null;
  let yo = null;        // { id, email }
  let cliente = null;   // fila de clientes (solo la suya)

  function mostrarPaso(id) {
    ['#f-login', '#f-olvido', '#f-clave', '#f-mfa'].forEach((s) => $(s).classList.toggle('oculto', s !== id));
  }

  async function comprobarSesion() {
    if (errorEnlace) {
      limpiarDireccion();
      mostrarPaso('#f-login');
      return aviso('#acceso-msg', 'ko', /expired|invalid/i.test(errorEnlace)
        ? 'El enlace ha caducado o ya se usó. Pide uno nuevo a tu asesora o pulsa «He olvidado mi contraseña».'
        : 'No se pudo usar el enlace: ' + errorEnlace);
    }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return mostrarPaso('#f-login');
    if (tipoEnlace === 'invite' || tipoEnlace === 'recovery') {
      $('#clave-intro').innerHTML = tipoEnlace === 'invite'
        ? '<strong>Te damos la bienvenida.</strong> Elige la contraseña con la que entrarás a partir de ahora.'
        : 'Elige tu contraseña nueva.';
      mostrarPaso('#f-clave');
      return $('#c-pass').focus();
    }
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      const { data: f } = await sb.auth.mfa.listFactors();
      const totp = (f && f.totp || []).find((x) => x.status === 'verified');
      if (totp) { factorId = totp.id; mostrarPaso('#f-mfa'); return $('#mfa-codigo').focus(); }
    }
    return entrar(session);
  }

  async function verificar(id, codigo) {
    const { data: reto, error: e1 } = await sb.auth.mfa.challenge({ factorId: id });
    if (e1) throw e1;
    const { error: e2 } = await sb.auth.mfa.verify({ factorId: id, challengeId: reto.id, code: codigo.trim() });
    if (e2) throw e2;
  }

  const validarClave = (a, b) => {
    if (a.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
    if (a !== b) return 'Las dos contraseñas no coinciden.';
    if (yo && a.toLowerCase().includes(yo.email.split('@')[0].toLowerCase())) return 'La contraseña no debe contener tu email.';
    return null;
  };

  const conBoton = (fn) => async (ev) => {
    ev.preventDefault();
    const b = ev.submitter || $('button[type=submit]', ev.target);
    if (b) b.disabled = true;
    try { await fn(ev); } finally { if (b) b.disabled = false; }
  };

  $('#f-login').addEventListener('submit', conBoton(async () => {
    aviso('#acceso-msg', '', '');
    const { error } = await sb.auth.signInWithPassword({ email: $('#l-email').value.trim(), password: $('#l-pass').value });
    if (error) return aviso('#acceso-msg', 'ko', errorTexto(error));
    $('#l-pass').value = '';
    await comprobarSesion();
  }));

  $('#b-olvido').addEventListener('click', (ev) => { ev.preventDefault(); aviso('#acceso-msg', '', ''); $('#o-email').value = $('#l-email').value; mostrarPaso('#f-olvido'); });
  $('#b-volver').addEventListener('click', (ev) => { ev.preventDefault(); aviso('#acceso-msg', '', ''); mostrarPaso('#f-login'); });
  $('#f-olvido').addEventListener('submit', conBoton(async () => {
    await sb.auth.resetPasswordForEmail($('#o-email').value.trim(), { redirectTo: location.origin + location.pathname });
    // Mismo mensaje exista o no el email, para no revelar quién es cliente.
    aviso('#acceso-msg', 'ok', 'Si ese email tiene acceso, recibirás un enlace en unos minutos. Si no llega, revisa el spam o pide uno nuevo a tu asesora.');
    mostrarPaso('#f-login');
  }));

  $('#f-clave').addEventListener('submit', conBoton(async () => {
    const { data: { user } } = await sb.auth.getUser();
    yo = user ? { id: user.id, email: user.email } : null;
    const fallo = validarClave($('#c-pass').value, $('#c-pass2').value);
    if (fallo) return aviso('#acceso-msg', 'ko', fallo);
    const { error } = await sb.auth.updateUser({ password: $('#c-pass').value });
    if (error) return aviso('#acceso-msg', 'ko', errorTexto(error));
    $('#c-pass').value = $('#c-pass2').value = '';
    limpiarDireccion();
    aviso('#acceso-msg', '', '');
    const { data: { session } } = await sb.auth.getSession();
    await entrar(session, 'Contraseña guardada. A partir de ahora entra con tu email y esta contraseña.');
  }));

  $('#f-mfa').addEventListener('submit', conBoton(async () => {
    try { await verificar(factorId, $('#mfa-codigo').value); $('#mfa-codigo').value = ''; await comprobarSesion(); }
    catch (e) { aviso('#acceso-msg', 'ko', errorTexto(e)); }
  }));

  async function salir() { await sb.auth.signOut(); limpiarDireccion(); location.reload(); }
  $('#b-salir').addEventListener('click', salir);
  $('#b-salir-cuenta').addEventListener('click', salir);
  $('#b-salir-movil').addEventListener('click', salir);

  // Cierre automático tras 30 minutos sin actividad
  let inactividad;
  const reiniciar = () => { clearTimeout(inactividad); inactividad = setTimeout(salir, 30 * 60 * 1000); };
  ['click', 'keydown'].forEach((e) => document.addEventListener(e, reiniciar));
  reiniciar();

  const registrar = (accion, tabla) => sb.rpc('registrar_acceso', { p_accion: accion, p_tabla: tabla, p_cliente: cliente && cliente.id }).then(() => {}, () => {});

  async function entrar(session, mensaje) {
    yo = { id: session.user.id, email: session.user.email };
    const { data: u, error } = await sb.from('usuarios').select('rol, cliente_id, nombre').eq('id', yo.id).maybeSingle();
    if (error || !u || u.rol !== 'cliente') {
      await sb.auth.signOut();
      mostrarPaso('#f-login');
      return aviso('#acceso-msg', 'ko', u && u.rol === 'asesora'
        ? 'Este es el portal de clientes. Tu acceso de asesora está en /crm/.'
        : 'Tu usuario no está vinculado a ningún cliente. Habla con tu asesora.');
    }
    const { data: c } = await sb.from('clientes').select('id, razon_social, forma_juridica, nombre_saludo, comunidad_autonoma, cnae, sector').eq('id', u.cliente_id).maybeSingle();
    cliente = c || { id: u.cliente_id, razon_social: '' };
    cliente.nombre_usuario = u.nombre;
    $('#v-acceso').classList.add('oculto');
    $('#v-app').classList.remove('oculto');
    registrar('login', 'portal');
    if (mensaje) aviso('#app-msg', 'ok', mensaje);
    await irA('inicio');
  }

  // ===========================================================================
  // NAVEGACIÓN
  // ===========================================================================
  // Asistente de preguntas: encendido (2026-12-02) con topes de 20 preguntas al mes por
  // cliente. Para ocultarlo del portal, poner false.
  const ASISTENTE_ACTIVO = true;
  if (!ASISTENTE_ACTIVO) { $('#menu [data-vista=asistente]').remove(); $('#vista-asistente').remove(); $$('#m-ia, .ia-caja').forEach((x) => x.remove()); }
  const CARGAR = { inicio: cargarInicio, numeros: cargarNumeros, impuestos: () => Promise.all([cargarImpuestos(), cargarFiscalidad()]), subvenciones: cargarSubvenciones, documentos: cargarDocumentos, cuenta: cargarCuenta };
  if (ASISTENTE_ACTIVO) CARGAR.asistente = () => {};
  async function irA(vista) {
    Object.keys(CARGAR).forEach((v) => $('#vista-' + v).classList.toggle('oculto', v !== vista));
    $$('#menu button').forEach((b) => b.classList.toggle('activo', b.dataset.vista === vista));
    window.scrollTo(0, 0);
    try { await CARGAR[vista](); } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
  }
  $$('#menu button[data-vista]').forEach((b) => b.addEventListener('click', () => { aviso('#app-msg', '', ''); irA(b.dataset.vista); }));

  // ===========================================================================
  // DATOS COMUNES
  // ===========================================================================
  let periodos = null; // estados financieros publicados, del más reciente al más antiguo
  async function cargarPeriodos() {
    if (periodos) return periodos;
    const { data, error } = await sb.from('estados_financieros').select('*').order('fecha_cierre', { ascending: false });
    if (error) throw error;
    periodos = data || [];
    return periodos;
  }
  const inicioDe = (p) => p.fecha_inicio || `${p.fecha_cierre.slice(0, 4)}-01-01`;
  function anteriorDe(p) {
    const dias = diasEntre(inicioDe(p), p.fecha_cierre);
    const a = periodos.find((x) => x.fecha_cierre < p.fecha_cierre && x.fecha_inicio && Math.abs(diasEntre(x.fecha_inicio, x.fecha_cierre) - dias) <= 5);
    return a || null;
  }
  function analizar(p) {
    const a = anteriorDe(p);
    return {
      anterior: a,
      ratios: Ratios.calcular(Ratios.desdeEstado(p), {
        dias: diasEntre(inicioDe(p), p.fecha_cierre), iva: p.iva_medio == null ? 0.21 : Number(p.iva_medio), tiene_balance: p.tiene_balance !== false,
        forma_juridica: cliente.forma_juridica, anterior: a && Ratios.desdeEstado(a), dias_anterior: a && diasEntre(inicioDe(a), a.fecha_cierre)
      })
    };
  }

  // ===========================================================================
  // INICIO
  // ===========================================================================
  function nombreSaludo() {
    if (cliente.nombre_saludo) return cliente.nombre_saludo;
    if (cliente.nombre_usuario) return cliente.nombre_usuario.split(/\s+/)[0];
    return '';
  }

  async function cargarInicio() {
    const ahora = new Date();
    const h = ahora.getHours();
    $('#i-fecha').textContent = ahora.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    $('#i-hola').textContent = `${h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches'}${nombreSaludo() ? ', ' + nombreSaludo() : ''}`;
    const limite = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
    const [ps, obl, pro, nov, cer] = await Promise.all([
      cargarPeriodos(),
      sb.from('obligaciones').select('modelo, ejercicio, periodo, fecha_limite, estado').eq('estado', 'pendiente').gte('fecha_limite', hoy()).lte('fecha_limite', limite).order('fecha_limite'),
      sb.from('propuestas').select('titulo, aprobada_en').order('aprobada_en', { ascending: false }).limit(3),
      sb.from('noticias').select('titulo, publicada_en').order('publicada_en', { ascending: false }).limit(3),
      sb.from('certificados_digitales').select('titular, fecha_caducidad').order('fecha_caducidad')
    ]);
    registrar('select', 'inicio');
    // Vista rápida mes a mes (mismo libro mayor publicado que «Mis números»); si no hay, no se muestra
    sb.from('mayor_mensual').select('ejercicio, mes, cuenta, nombre, debe, haber').then(({ data, error }) => {
      const h = !error && data && data.length ? Mayor.vistazo(data) : '';
      $('#i-mensual').innerHTML = h;
      $('#i-mensual-caja').classList.toggle('oculto', !h);
    }, () => {});

    const p = ps[0];
    if (p) {
      const { ratios, anterior } = analizar(p);
      const r = Object.fromEntries(ratios.map((x) => [x.clave, x]));
      const sub = (k) => (anterior && anterior[k] != null && Number(anterior[k]) !== 0
        ? (() => { const v = (Number(p[k]) - Number(anterior[k])) / Math.abs(Number(anterior[k])); return `<div class="s ${v >= 0 ? 'sube' : 'baja'}">${v >= 0 ? '▲' : '▼'} ${fmt(Math.abs(v), '%')} frente a ${esc(anterior.periodo)}</div>`; })()
        : '');
      $('#i-kpis').innerHTML = [
        ['Ventas', fmt(Number(p.importe_neto_cifra_negocios), '€'), sub('importe_neto_cifra_negocios')],
        ['Resultado', fmt(Number(p.resultado_ejercicio), '€'), sub('resultado_ejercicio')],
        ['Margen neto', r.margen_neto ? fmt(r.margen_neto.valor, '%') : '—', ''],
        p.tiene_balance !== false ? ['Tesorería al cierre', fmt(Number(p.tesoreria), '€'), ''] : ['EBITDA', fmt(Number(p.ebitda), '€'), '']
      ].map(([t, v, s]) => `<div class="kpi"><div class="t">${t} · ${esc(p.periodo)}</div><div class="v">${v}</div>${s}</div>`).join('');
    } else {
      $('#i-kpis').innerHTML = '<div class="kpi" style="grid-column:1/-1"><div class="t">Tus números</div><div class="s">Aún no hay ningún periodo revisado. Cuando tu asesora apruebe tus cuentas, aparecerán aquí.</div></div>';
    }

    const impuestos = (obl.data || []).map((o) => {
      const d = diasHasta(o.fecha_limite);
      return `<li><div><strong>Modelo ${esc(o.modelo)}</strong> · ${esc(o.periodo)} ${esc(o.ejercicio)}<div class="meta">Vence el ${fechaES(o.fecha_limite)}</div></div><span class="etiqueta ${d <= 7 ? 'baja' : d <= 15 ? 'aviso' : ''}">${d === 0 ? 'hoy' : `en ${d} días`}</span></li>`;
    });
    (cer.data || []).forEach((c) => {
      const d = diasHasta(c.fecha_caducidad);
      if (d != null && d <= 60) impuestos.push(`<li><div><strong>Certificado digital</strong> · ${esc(c.titular)}<div class="meta">${d < 0 ? 'Caducó' : 'Caduca'} el ${fechaES(c.fecha_caducidad)}. Renuévalo para poder presentar impuestos.</div></div><span class="etiqueta ${d <= 15 ? 'baja' : 'aviso'}">${d < 0 ? 'caducado' : `en ${d} días`}</span></li>`);
    });
    $('#i-impuestos').innerHTML = impuestos.join('') || '<li>No tienes impuestos pendientes en los próximos 60 días.</li>';

    const ultimo = [
      ...(pro.data || []).map((x) => ({ f: x.aprobada_en, t: x.titulo, v: 'impuestos', e: 'Estrategia fiscal' })),
      ...(nov.data || []).map((x) => ({ f: x.publicada_en, t: x.titulo, v: 'impuestos', e: 'Noticia' })),
      ...(ps[0] ? [{ f: ps[0].creado_en, t: `Tus números del periodo ${ps[0].periodo}`, v: 'numeros', e: 'Números' }] : [])
    ].sort((a, b) => String(b.f || '').localeCompare(String(a.f || ''))).slice(0, 5);
    $('#i-ultimo').innerHTML = ultimo.map((x) => `<li><div><span class="etiqueta">${x.e}</span> ${x.e === 'Números' ? esc(x.t) : `<span data-auto>${esc(x.t)}</span>`}</div><button class="btn" data-ir="${x.v}">Ver</button></li>`).join('')
      || '<li>Todavía no hay nada nuevo. Te avisaremos por aquí.</li>';
  }
  $('#i-ultimo').addEventListener('click', (ev) => { const b = ev.target.closest('[data-ir]'); if (b) irA(b.dataset.ir); });

  // ===========================================================================
  // MIS NÚMEROS
  // ===========================================================================
  // Ingresos y gastos mes a mes (libro mayor publicado por la asesora; db/fase7.sql).
  let mensual = [];
  async function cargarMensual() {
    const { data, error } = await sb.from('mayor_mensual').select('ejercicio, mes, cuenta, nombre, debe, haber');
    mensual = error ? [] : (data || []);
    const ejs = Mayor.ejercicios(mensual);
    $('#n-mensual-caja').classList.toggle('oculto', !ejs.length);
    if (!ejs.length) return;
    registrar('select', 'mayor_mensual');
    const antes = Number($('#n-mensual-ej').value);
    $('#n-mensual-ej').innerHTML = ejs.map((e) => `<option${e === antes ? ' selected' : ''}>${e}</option>`).join('');
    pintarMensual();
  }
  function pintarMensual() { $('#n-mensual').innerHTML = Mayor.html(mensual, Number($('#n-mensual-ej').value)); }
  $('#n-mensual-ej').addEventListener('change', pintarMensual);

  async function cargarNumeros() {
    cargarMensual().catch(() => {});
    const ps = await cargarPeriodos();
    registrar('select', 'estados_financieros');
    if (!ps.length) {
      $('#n-periodo').classList.add('oculto');
      $('#n-resumen').innerHTML = '<div class="mensaje info">Aún no hay ningún periodo revisado. Cuando tu asesora apruebe tus cuentas, verás aquí tus márgenes, tu liquidez y cómo evoluciona tu negocio.</div>';
      $('#n-ratios').innerHTML = '';
      return;
    }
    $('#n-periodo').classList.remove('oculto');
    const actual = $('#n-periodo').value;
    $('#n-periodo').innerHTML = ps.map((p) => `<option value="${esc(p.id)}">${esc(p.periodo)} (${fechaES(inicioDe(p))} – ${fechaES(p.fecha_cierre)})</option>`).join('');
    if (actual && ps.some((p) => p.id === actual)) $('#n-periodo').value = actual;
    pintarNumeros();
  }
  $('#n-periodo').addEventListener('change', pintarNumeros);

  function pintarNumeros() {
    const p = periodos.find((x) => x.id === $('#n-periodo').value) || periodos[0];
    const { ratios, anterior } = analizar(p);
    const n = (k) => Number(p[k]) || 0;
    const res = n('resultado_ejercicio');
    let html = `<p>Del ${fechaLarga(inicioDe(p))} al ${fechaLarga(p.fecha_cierre)} vendiste <strong>${fmt(n('importe_neto_cifra_negocios'), '€')}</strong> y ${res >= 0 ? 'ganaste' : 'perdiste'} <strong>${fmt(Math.abs(res), '€')}</strong>${p.tiene_balance !== false ? `. Al cierre tenías <strong>${fmt(n('tesoreria'), '€')}</strong> en caja y bancos` : ''}.</p>`;
    if (anterior) html += `<p class="campo ayuda">Comparamos con el periodo ${esc(anterior.periodo)}.</p>`;
    html += '<div class="leyenda"><span><i class="sem verde"></i> va bien</span><span><i class="sem ambar"></i> a vigilar</span><span><i class="sem rojo"></i> a mejorar</span><span><i class="sem"></i> sin referencia</span></div>';
    const diag = Diagnostico.diagnosticar(Ratios.desdeEstado(p), ratios);
    html += `<div class="diag-resumenes">${window.Graficos ? `<section class="diag diag-salud">${Graficos.salud(ratios)}</section>` : ''}${Diagnostico.htmlResumen(diag.pyg)}${p.tiene_balance !== false ? Diagnostico.htmlResumen(diag.balance) : ''}</div>`;
    html += '<p class="campo ayuda">Estas recomendaciones son orientativas y se calculan solas con tus números. Antes de tomar una decisión importante, coméntala con tu asesora.</p>';
    html += '<div class="desglose-hueco"></div>';
    $('#n-resumen').innerHTML = html;
    rellenarDesglose(p, anterior).catch(() => {});

    const grupos = [];
    ratios.filter((r) => r.valor != null).forEach((r) => {
      let g = grupos.find((x) => x.nombre === r.grupo);
      if (!g) grupos.push(g = { nombre: r.grupo, lista: [], bloque: diag.bloques.find((b) => b.grupo === r.grupo) });
      g.lista.push(r);
    });
    const ev = Object.fromEntries(diag.bloques.flatMap((b) => b.indicadores).map((e) => [e.clave, e]));
    $('#n-ratios').innerHTML = grupos.map((g) => `<div class="grupo-ratios"><h3>${esc(g.nombre)}</h3>${g.bloque ? Diagnostico.htmlBloque(g.bloque) : ''}<div class="rejilla-ratios">${g.lista.map((r) => `
      <div class="ratio ${r.semaforo || ''}">
        <div class="n">${esc(r.nombre)}</div>
        <div class="v">${fmt(r.valor, r.unidad)}</div>
        ${r.anterior != null ? `<div class="ant">Antes: ${fmt(r.anterior, r.unidad)}${r.variacion != null ? ` (${fmtVar(r.variacion, r.unidad)})` : ''}</div>` : ''}
        ${ev[r.clave] && Diagnostico.medidor ? Diagnostico.medidor(ev[r.clave]) : ''}
        <p>${esc(r.explicacion)}</p>
        ${ev[r.clave] ? `<p class="rango">${esc(ev[r.clave].frase)}</p>` : ''}
        <details><summary>Cómo se calcula</summary><div>${esc(r.formula)}</div>${r.umbral ? `<div><strong>Referencia:</strong> ${esc(r.umbral)}</div>` : ''}<div><strong>Fuente:</strong> ${esc(r.fuente)}</div></details>
      </div>`).join('')}</div></div>`).join('');
  }

  // Ventas por producto y gastos por partida: el cliente solo puede leer las cuentas 6 y 7
  // de sus periodos publicados (db/fase7.sql). Si no hay permiso o no hay cuentas, no se pinta.
  const cuentasDe = async (p) => {
    if (!p || !p.importacion_id) return null;
    const { data, error } = await sb.from('saldos_cuentas').select('cuenta, descripcion, saldo').eq('importacion_id', p.importacion_id);
    return error ? null : data;
  };
  async function rellenarDesglose(p, anterior) {
    const [act, ant] = await Promise.all([cuentasDe(p), cuentasDe(anterior)]);
    const hueco = $('#n-resumen .desglose-hueco');
    if (!hueco || !act || !act.length) return;
    hueco.innerHTML = '<section class="diag"><h3>Tus ventas y tus gastos</h3>' + Desglose.html(act, Number(p.importe_neto_cifra_negocios) || 0, ant, anterior && Number(anterior.importe_neto_cifra_negocios)) + '</section>';
  }

  // ===========================================================================
  // PROPUESTAS Y NOVEDADES
  // ===========================================================================
  async function cargarFiscalidad() {
    await Promise.all([cargarPropuestas(), cargarNovedades()]);
  }

  const AVISO_ORIENTATIVO = 'Estrategia orientativa. Se recomienda, antes de implementarla, tener una reunión con la asesora Marleny Gómez.';
  async function cargarPropuestas() {
    const { data, error } = await sb.from('propuestas').select('titulo, motivo, texto_cliente, ahorro_estimado, requisitos, plazo, fuente_url, fuente_fecha, aprobada_en').order('aprobada_en', { ascending: false });
    if (error) throw error;
    registrar('select', 'propuestas');
    $('#l-propuestas').innerHTML = (data || []).map((p) => `<div class="aviso-card" data-auto-caja>
      ${p.ahorro_estimado != null ? `<span class="ahorro">Ahorro estimado: ${fmt(Number(p.ahorro_estimado), '€')}</span>` : ''}
      <h3 data-auto>${esc(p.titulo)}</h3><p style="margin:0;white-space:pre-line" data-auto>${esc(p.texto_cliente || p.motivo)}</p>
      ${p.requisitos ? `<p style="margin:8px 0 0"><strong>Requisitos:</strong> <span data-auto>${esc(p.requisitos)}</span></p>` : ''}
      <div class="meta">${p.plazo ? `Plazo: ${fechaES(p.plazo)} · ` : ''}Fuente oficial: ${enlaceSeguro(p.fuente_url)} (${fechaES(p.fuente_fecha)})</div>
      <p class="orientativa">${AVISO_ORIENTATIVO}</p></div>`).join('')
      || '<p>Ahora mismo no hay estrategias para ti. Revisamos cada día las novedades oficiales y aparecerán aquí cuando alguna te pueda interesar.</p>';
  }

  const CATEGORIAS = { fiscal: 'Fiscal', contable: 'Contable', financiera: 'Financiera', ayudas: 'Ayudas', laboral: 'Laboral' };
  let noticias = [];
  let categoria = '';
  async function cargarNovedades() {
    const { data, error } = await sb.from('noticias').select('titulo, resumen, categoria, fuente_url, fuente_fecha, publicada_en').order('publicada_en', { ascending: false }).limit(50);
    if (error) throw error;
    registrar('select', 'noticias');
    noticias = data || [];
    const hay = [...new Set(noticias.map((n) => n.categoria))];
    $('#filtro-noticias').innerHTML = hay.length > 1 ? ['', ...hay].map((c) => `<button type="button" class="btn${c === categoria ? ' btn-oro' : ''}" data-cat="${esc(c)}">${esc(c ? CATEGORIAS[c] || c : 'Todas')}</button>`).join('') : '';
    pintarNovedades();
  }
  function pintarNovedades() {
    const lista = noticias.filter((n) => !categoria || n.categoria === categoria);
    $('#l-novedades').innerHTML = lista.map((n) => `<div class="aviso-card" data-auto-caja><span class="etiqueta">${esc(CATEGORIAS[n.categoria] || n.categoria)}</span>
      <h3 style="margin-top:6px" data-auto>${esc(n.titulo)}</h3><p style="margin:0;white-space:pre-line" data-auto>${esc(n.resumen)}</p>
      ${n.fuente_url ? `<div class="meta">Fuente oficial: ${enlaceSeguro(n.fuente_url)}${n.fuente_fecha ? ` (${fechaES(n.fuente_fecha)})` : ''}</div>` : ''}
      ${ASISTENTE_ACTIVO ? `<div class="fila-botones ia-fila"><button type="button" class="btn btn-ia" data-noticia-ia="${noticias.indexOf(n)}">✦ Preguntar a la IA</button>
        <button type="button" class="btn" data-noticia-ia="${noticias.indexOf(n)}" data-q="¿Qué ideas prácticas puedo sacar de esta noticia para mi negocio?">¿Qué ideas saco?</button></div>` : ''}</div>`).join('')
      || '<p>No hay noticias para tu perfil todavía.</p>';
  }
  $('#l-novedades').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-noticia-ia]');
    if (!b) return;
    const n = noticias[Number(b.dataset.noticiaIa)];
    if (!n) return;
    preguntarAqui(CAJAS.impuestos, { tema: 'noticia', noticia: n, etiqueta: n.titulo },
      b.dataset.q || '¿Cómo me afecta esta noticia a mi negocio y qué debería tener en cuenta?');
  });
  $('#filtro-noticias').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-cat]');
    if (!b) return;
    categoria = b.dataset.cat;
    $$('#filtro-noticias button').forEach((x) => x.classList.toggle('btn-oro', x.dataset.cat === categoria));
    pintarNovedades();
  });

  function enlaceSeguro(url) {
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
      return `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(u.hostname.replace(/^www\./, ''))}</a>`;
    } catch (e) { return esc(url || ''); }
  }

  // ===========================================================================
  // MIS IMPUESTOS (Fase 7)
  // ===========================================================================
  let declaraciones = [], noticiasImp = [];
  async function cargarImpuestos() {
    const [r, nt] = await Promise.all([
      sb.from('declaraciones').select('id, modelo, ejercicio, periodo, fecha_presentacion, base_imponible, cuota, tipo_resultado, importe, archivo_path, nota_cliente, origen, creado_por')
        .order('ejercicio', { ascending: false }).order('modelo').order('periodo'),
      sb.from('noticias').select('titulo, resumen, categoria, fuente_url, fuente_fecha').order('publicada_en', { ascending: false }).limit(60)
    ]);
    if (r.error) throw r.error;
    registrar('select', 'declaraciones');
    declaraciones = r.data || [];
    noticiasImp = nt.data || [];
    await cargarTramites();
    const anos = Carpetas.ejercicios(declaraciones, tramites);
    $('#m-ejercicio-c').classList.toggle('oculto', !anos.length);
    const sel = $('#m-ejercicio'), previo = Number(sel.value);
    sel.innerHTML = anos.map((a) => `<option>${a}</option>`).join('');
    if (anos.includes(previo)) sel.value = previo;
    pintarImpuestos();
  }
  $('#m-ejercicio').addEventListener('change', () => pintarImpuestos());

  // El cliente también puede subir sus declaraciones (quedan marcadas como suyas)
  $('#sd-modelo').innerHTML = Object.entries(Impuestos.MODELOS).filter(([k]) => k !== 'otro').map(([k, m]) => `<option value="${k}">${k} · ${esc(m.nombre)}</option>`).join('') + '<option value="otro">Otro modelo</option>';
  $('#sd-periodo').innerHTML = Impuestos.PERIODOS.map((x) => `<option value="${x}">${x === '0A' ? 'Anual' : /P$/.test(x) ? x + ' (pago fraccionado)' : /T$/.test(x) ? x + ' (trimestre)' : 'Mes ' + x}</option>`).join('');
  $('#sd-resultado').innerHTML = Object.entries(Impuestos.RESULTADOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
  $('#sd-ejercicio').value = new Date().getFullYear();
  $('#sd-modelo').addEventListener('change', () => {
    const m = Impuestos.MODELOS[$('#sd-modelo').value] || {};
    if (m.anual || m.informativo) $('#sd-periodo').value = '0A';
    if (m.sinResultado) { $('#sd-resultado').value = 'cero'; $('#sd-importe').value = ''; }
  });
  // Al elegir el PDF se leen sus datos en el navegador (sin IA): el cliente solo revisa.
  let fechaLeida = null;
  $('#sd-pdf').addEventListener('change', async (ev) => {
    fechaLeida = null;
    const archivo = ev.target.files[0];
    if (!archivo || !window.pdfjsLib) return aviso('#sd-lectura', '', '');
    aviso('#sd-lectura', 'info', 'Leyendo el PDF…');
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdfjs-3.11.174/pdf.worker.min.js';
      const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), isEvalSupported: false }).promise;
      const pags = [];
      for (let i = 1; i <= Math.min(doc.numPages, 15); i++) pags.push((await (await doc.getPage(i)).getTextContent()).items);
      const r = Justificante.leer(Justificante.textoPorLineas(pags), Object.keys(Impuestos.MODELOS));
      if (r.modelo) { $('#sd-modelo').value = Impuestos.MODELOS[r.modelo] ? r.modelo : 'otro'; $('#sd-modelo').dispatchEvent(new Event('change')); }
      if (r.ejercicio) $('#sd-ejercicio').value = r.ejercicio;
      if (r.periodo && [...$('#sd-periodo').options].some((o) => o.value === r.periodo)) $('#sd-periodo').value = r.periodo;
      if (r.tipo_resultado) $('#sd-resultado').value = r.tipo_resultado;
      if (r.importe != null) $('#sd-importe').value = r.importe;
      fechaLeida = r.fecha_presentacion;
      aviso('#sd-lectura', r.faltan.length ? 'info' : 'ok', Justificante.resumen(r));
    } catch (e) { aviso('#sd-lectura', 'ko', 'No he podido leer el PDF. Rellena los datos a mano.'); }
  });
  $('#f-subir-decl').addEventListener('submit', conBoton(async () => {
    const fila = { cliente_id: cliente.id, modelo: $('#sd-modelo').value, ejercicio: Number($('#sd-ejercicio').value), periodo: $('#sd-periodo').value,
      tipo_resultado: $('#sd-resultado').value, importe: $('#sd-importe').value === '' ? 0 : Number($('#sd-importe').value), origen: 'cliente', estado: 'publicada',
      fecha_presentacion: fechaLeida || null };
    const errores = Impuestos.validar(fila);
    if (errores.length) return aviso('#app-msg', 'ko', errores.join(' '));
    const pdf = $('#sd-pdf').files[0];
    if (!pdf) return aviso('#app-msg', 'ko', 'Adjunta el PDF de la declaración.');
    if (pdf.size > 20 * 1024 * 1024) return aviso('#app-msg', 'ko', 'El PDF supera 20 MB.');
    fila.archivo_path = `${cliente.id}/declaraciones/${fila.ejercicio}/${Date.now()}-modelo-${fila.modelo}-${fila.periodo}.pdf`;
    const up = await sb.storage.from('documentos').upload(fila.archivo_path, pdf, { contentType: 'application/pdf', upsert: false });
    if (up.error) return aviso('#app-msg', 'ko', errorTexto(up.error));
    const { error } = await sb.from('declaraciones').insert(fila);
    if (error) {
      await sb.storage.from('documentos').remove([fila.archivo_path]);
      return aviso('#app-msg', 'ko', /duplicate|unique/i.test(error.message || '') ? `Ya está guardado el modelo ${fila.modelo} del ${fila.periodo} ${fila.ejercicio}.` : errorTexto(error));
    }
    $('#f-subir-decl').reset(); $('#sd-ejercicio').value = fila.ejercicio;
    $('#d-subir-decl').open = false;
    aviso('#app-msg', 'ok', 'Declaración subida. Tu asesora también la ve.');
    $('#m-ejercicio').value = fila.ejercicio;
    await cargarImpuestos();
  }));

  // Análisis con el asistente (gasta una de sus preguntas del mes)
  $('#b-analizar-ia').addEventListener('click', async () => {
    const ano = $('#m-ejercicio').value || new Date().getFullYear() - 1;
    preguntarAqui(CAJAS.impuestos, { tema: 'numeros', etiqueta: `tus impuestos de ${ano}` }, `Analiza mis impuestos de ${ano}: qué he pagado en cada uno, si algo te llama la atención y qué estrategias podría hablar con mi asesora para pagar menos.`);
  });
  function pintarImpuestos() {
    if (!declaraciones.length && !tramites.some((t) => t.ejercicio)) {
      $('#l-declaraciones').innerHTML = '<div class="mensaje info">Todavía no hay declaraciones. Cuando tu asesora suba las que presenta por ti, aquí las tendrás ordenadas por trimestres para descargarlas cuando quieras.</div>';
      $('#m-analisis').innerHTML = '';
      return;
    }
    const ano = Number($('#m-ejercicio').value);
    $('#l-declaraciones').innerHTML = Carpetas.htmlTrimestres(declaraciones, tramites, ano, { modelos: Impuestos.MODELOS, resultados: Impuestos.RESULTADOS, asesora: false, yo: yo && yo.id });
    $('#m-analisis').innerHTML = declaraciones.length ? Impuestos.htmlAnalisis(declaraciones, cliente, hoy(), ano, noticiasImp) : '';
  }
  $('#l-declaraciones').addEventListener('click', async (ev) => {
    if (ev.target.dataset.tramDoc) return descargarTramite(ev.target.dataset.tramDoc);
    if (ev.target.dataset.declBorrar) {
      const d = declaraciones.find((x) => x.id === ev.target.dataset.declBorrar);
      if (!confirm(`¿Borrar el modelo ${d.modelo} ${d.periodo} ${d.ejercicio} que subiste?`)) return;
      const { error } = await sb.from('declaraciones').delete().eq('id', d.id);
      if (error) return aviso('#app-msg', 'ko', errorTexto(error));
      return cargarImpuestos();
    }
    const id = ev.target.dataset.declPdf;
    if (!id) return;
    const d = declaraciones.find((x) => x.id === id);
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(d.archivo_path, 60, { download: `modelo-${d.modelo}-${d.periodo}-${d.ejercicio}.pdf` });
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    registrar('descarga', 'declaraciones');
    location.href = data.signedUrl;
  });

  // Trámites (036, Seguridad Social…) que la asesora ha marcado como visibles
  let tramites = [];
  async function cargarTramites() {
    const { data, error } = await sb.from('tramites').select('*').order('fecha', { ascending: false });
    if (error) { tramites = []; $('#c-tramites').classList.add('oculto'); return; }   // aún sin activar: no se muestra la tarjeta
    tramites = data || [];
    registrar('select', 'tramites');
    const sueltos = tramites.filter((t) => !(t.ejercicio && ['pago', 'aplazamiento', 'otro'].includes(t.tipo)));   // los del trimestre van con sus declaraciones
    $('#c-tramites').classList.toggle('oculto', !sueltos.length);
    $('#l-tramites').innerHTML = sueltos.map((t) => `<li><div><strong>${esc(t.titulo)}</strong>
      <div class="meta">${fechaES(t.fecha)}${t.resumen ? ' · <span data-auto>' + esc(t.resumen) + '</span>' : ''}</div></div>
      <div class="fila-botones">${t.archivo_path ? `<button class="btn" data-tram-doc="${esc(t.id)}">Descargar</button>` : ''}</div></li>`).join('');
  }
  $('#l-tramites').addEventListener('click', (ev) => { if (ev.target.dataset.tramDoc) descargarTramite(ev.target.dataset.tramDoc); });
  async function descargarTramite(id) {
    const t = tramites.find((x) => x.id === id);
    if (!t) return;
    const ext = (t.archivo_path.match(/\.([a-z0-9]+)$/i) || [, 'pdf'])[1];
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(t.archivo_path, 60, { download: `tramite-${t.fecha}.${ext}` });
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    registrar('descarga', 'tramites');
    location.href = data.signedUrl;
  }

  // ===========================================================================
  // SUBVENCIONES (Base de Datos Nacional de Subvenciones, a través de /api/subvenciones)
  // ===========================================================================
  let subv = null;              // { comunidad, estatales, autonomicas, actualizado }
  let subvFiltro = '';          // '', 'autonomica', 'estatal', 'encaja'
  let palabrasAct = null;       // palabras de sus actividades, para marcar «encaja con tu actividad»
  let sectoresCli = [];
  const sinAcentos = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const VACIAS = new Set(['servicios', 'actividades', 'actividad', 'otros', 'otras', 'comercio', 'venta', 'ncop']);
  const encajaAct = (titulo) => (palabrasAct || []).some((p) => sinAcentos(titulo).includes(p.slice(0, Math.max(5, p.length - 2))));

  async function cargarSubvenciones() {
    if (!palabrasAct) {
      const { data } = await sb.from('actividades').select('descripcion, cnae').is('fecha_baja', null);
      palabrasAct = [...new Set((data || []).map((a) => sinAcentos(a.descripcion)).join(' ').split(/[^a-zñ0-9]+/).filter((p) => p.length >= 5 && !VACIAS.has(p)))];
      // Sectores del cliente (por su CNAE, o por su sector y actividades si no lo tiene): solo se
      // enseñan las ayudas de su sector o las que no son de ningún sector concreto.
      sectoresCli = window.Sectores.sectoresCliente([cliente.cnae, ...(data || []).map((a) => a.cnae)],
        [cliente.sector, ...(data || []).map((a) => a.descripcion)]);
    }
    if (!subv) {
      $('#l-subvenciones').innerHTML = '<div class="mensaje info">Buscando las convocatorias más recientes…</div>';
      const r = await fetch('/api/subvenciones?comunidad=' + encodeURIComponent(cliente.comunidad_autonoma || ''));
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.error) { $('#l-subvenciones').innerHTML = `<div class="mensaje ko">${esc(d.error || 'No se han podido cargar las subvenciones. Prueba más tarde.')}</div>`; return; }
      subv = d;
      registrar('select', 'subvenciones');
    }
    pintarSubvenciones();
  }
  function pintarSubvenciones() {
    const todas = [...subv.autonomicas, ...subv.estatales].filter((x) => window.Sectores.competeA(x.titulo, sectoresCli)).map((x) => ({ ...x,
      encaja: encajaAct(x.titulo) || window.Sectores.sectoresDe(x.titulo).length > 0, nueva: diasHasta(x.fecha) != null && diasHasta(x.fecha) >= -7 }));
    const nEnc = todas.filter((x) => x.encaja).length;
    $('#s-actualizado').textContent = subv.actualizado ? 'Revisado ' + new Date(subv.actualizado).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '';
    $('#s-kpis').innerHTML = [
      [subv.comunidad ? 'De ' + subv.comunidad : 'De tu comunidad', subv.autonomicas.length, 'autonomica'],
      ['Del Estado', subv.estatales.length, 'estatal'],
      ['Nuevas esta semana', todas.filter((x) => x.nueva).length, 'nueva'],
      ['Encajan con tu actividad', nEnc, 'encaja']
    ].map(([t, n, f]) => `<button type="button" class="kpi kpi-boton${subvFiltro === f ? ' activo' : ''}" data-sfiltro="${f}"><div class="t">${esc(t)}</div><div class="v">${n}</div><div class="s">${subvFiltro === f ? "Filtrando · pulsa para quitar" : "Pulsa para filtrar"}</div></button>`).join('');
    $('#s-filtro').innerHTML = [['', 'Todas'], ['autonomica', subv.comunidad || 'Mi comunidad'], ['estatal', 'Estatales'], ['nueva', 'Nuevas'], ['encaja', 'Encajan conmigo']]
      .map(([f, t]) => `<button type="button" class="btn${subvFiltro === f ? ' btn-oro' : ''}" data-sfiltro="${f}">${esc(t)}</button>`).join('');
    const q = sinAcentos($('#s-buscar').value.trim());
    const lista = todas.filter((x) => (!subvFiltro || (subvFiltro === 'encaja' ? x.encaja : subvFiltro === 'nueva' ? x.nueva : x.nivel === subvFiltro))
      && (!q || sinAcentos(x.titulo + ' ' + x.organismo).includes(q)))
      .sort((a, b) => (b.encaja - a.encaja) || String(b.fecha).localeCompare(String(a.fecha)));
    $('#l-subvenciones').innerHTML = lista.map((x) => `<div class="aviso-card subv-card" data-auto-caja>
      <div class="subv-etiquetas"><span class="etiqueta ${x.nivel === 'estatal' ? 'subv-estatal' : 'subv-ccaa'}">${esc(x.ambito)}</span>
        ${x.nueva ? '<span class="etiqueta activo">Nueva</span>' : ''}${x.encaja ? '<span class="ahorro">Encaja con tu actividad</span>' : ''}</div>
      <h3 style="margin-top:6px" data-auto>${esc(x.titulo)}</h3>
      <div class="meta">Convoca: ${esc(x.organismo)} · Publicada el ${fechaES(x.fecha)} · Fuente: Base de Datos Nacional de Subvenciones</div>
      <div class="fila-botones ia-fila"><a class="btn" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Ver convocatoria oficial</a>
        ${ASISTENTE_ACTIVO ? `<button type="button" class="btn btn-ia" data-subv-ia="${esc(x.id)}">✦ ¿Me encaja? Pregunta a la IA</button>` : ''}</div></div>`).join('')
      || `<p>No hay convocatorias con ese filtro${subvFiltro === 'encaja' ? '. Prueba «Todas»: la marca «Encaja» solo busca palabras de tu actividad en el título' : ''}.</p>`;
  }
  $('#vista-subvenciones').addEventListener('click', (ev) => {
    const f = ev.target.closest('[data-sfiltro]');
    if (f) { subvFiltro = subvFiltro === f.dataset.sfiltro && f.classList.contains('kpi') ? '' : f.dataset.sfiltro; return pintarSubvenciones(); }
    const b = ev.target.closest('[data-subv-ia]');
    if (!b || !subv) return;
    const x = [...subv.autonomicas, ...subv.estatales].find((s) => s.id === b.dataset.subvIa);
    if (x) abrirChat({ tema: 'subvenciones', subvencion: x, etiqueta: 'Ayuda: ' + x.titulo }, '¿Podría encajar esta ayuda con mi negocio? ¿Qué suelen pedir y qué debería preparar?');
  });
  $('#s-buscar').addEventListener('input', () => subv && pintarSubvenciones());

  // ===========================================================================
  // DOCUMENTOS
  // ===========================================================================
  const TIPOS_DOC = { alta_censal: 'Alta de autónomo o censal', escrituras: 'Escrituras y estatutos', certificado: 'Certificado', contrato: 'Contrato', licencia: 'Licencia o permiso', otro_empresa: 'Otro documento de empresa', factura_emitida: 'Facturas emitidas', factura_recibida: 'Facturas recibidas', extracto: 'Extracto del banco', nomina: 'Nóminas y seguros sociales', justificante: 'Justificante o notificación', otro: 'Otro' };
  let docs = [];

  async function cargarDocumentos() {
    const { data, error } = await sb.from('documentos').select('id, tipo, periodo, archivo_path, subido_en, estado').order('subido_en', { ascending: false }).limit(100);
    if (error) throw error;
    docs = data || [];
    registrar('select', 'documentos');
    $('#l-docs').innerHTML = docs.map((d) => `<li><div><strong>${esc(nombreArchivo(d.archivo_path))}</strong>
      <div class="meta">${esc(TIPOS_DOC[d.tipo] || d.tipo)}${d.periodo ? ' · ' + esc(d.periodo) : ''} · ${new Date(d.subido_en).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}</div></div>
      <div class="fila-botones"><span class="etiqueta ${d.estado === 'revisado' ? 'activo' : ''}">${d.estado === 'revisado' ? 'revisado' : 'recibido'}</span>
      <button class="btn" data-descargar="${esc(d.id)}">Descargar</button></div></li>`).join('') || '<li>Todavía no has guardado documentos.</li>';
  }
  const nombreArchivo = (p) => String(p || '').split('/').pop().replace(/^\d{13}-/, '');
  const nombreSeguro = (n) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').slice(-100) || 'archivo';

  $('#f-doc').addEventListener('submit', conBoton(async () => {
    const archivos = [...$('#d-archivos').files];
    if (!archivos.length) return;
    const grandes = archivos.filter((f) => f.size > 20 * 1024 * 1024);
    if (grandes.length) return aviso('#app-msg', 'ko', `Estos archivos superan 20 MB: ${grandes.map((f) => f.name).join(', ')}.`);
    let ok = 0;
    const fallos = [];
    for (const f of archivos) {
      const ruta = `${cliente.id}/${hoy().slice(0, 4)}/${Date.now()}-${nombreSeguro(f.name)}`;
      const subida = await sb.storage.from('documentos').upload(ruta, f, { contentType: f.type || 'application/octet-stream', upsert: false });
      if (subida.error) { fallos.push(f.name); continue; }
      const { error } = await sb.from('documentos').insert({ cliente_id: cliente.id, tipo: $('#d-tipo').value, periodo: $('#d-periodo').value.trim() || null, archivo_path: ruta });
      if (error) { await sb.storage.from('documentos').remove([ruta]); fallos.push(f.name); } else ok++;
    }
    $('#d-archivos').value = '';
    aviso('#app-msg', fallos.length ? 'ko' : 'ok', fallos.length
      ? `Se ${ok === 1 ? 'ha enviado 1 archivo' : `han enviado ${ok} archivos`}, pero no se pudieron enviar: ${fallos.join(', ')}. Inténtalo de nuevo.`
      : `${ok === 1 ? 'Documento guardado' : `${ok} documentos guardados`}. Tu asesora también puede verlos.`);
    await cargarDocumentos();
  }));

  $('#l-docs').addEventListener('click', async (ev) => {
    const id = ev.target.dataset.descargar;
    if (!id) return;
    const d = docs.find((x) => x.id === id);
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(d.archivo_path, 60, { download: nombreArchivo(d.archivo_path) });
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    location.href = data.signedUrl;
  });

  // ===========================================================================
  // ASISTENTE
  // ===========================================================================
  // Cada caja de preguntas lleva su propia conversación: la vista «Pregunta a la IA»,
  // la del final de «Mis números» y la del final de «Mis impuestos» (actualidad).
  const CAJAS = {
    principal: { chat: '#chat', form: '#f-chat', tema: '#chat-tema', base: { tema: 'numeros' }, volver: 'Volver a mis números', ocultarSugerencias: '#chat-sugerencias' },
    numeros: { chat: '#n-ia-chat', form: '#f-n-ia', base: { tema: 'numeros' } },
    impuestos: { chat: '#m-ia-chat', form: '#f-m-ia', tema: '#m-ia-tema', base: { tema: 'actualidad' }, volver: 'Volver a todas las noticias' }
  };
  Object.values(CAJAS).forEach((c) => { c.historial = []; c.actual = c.base; });
  function ponerTema(caja, t) {
    const nuevo = t || caja.base;
    if (nuevo.tema !== caja.actual.tema || nuevo.etiqueta !== caja.actual.etiqueta) { caja.historial = []; $(caja.chat).innerHTML = ''; }   // conversación nueva para cada tema
    caja.actual = nuevo;
    if (!caja.tema) return;
    const el = $(caja.tema);
    if (nuevo === caja.base) { el.classList.add('oculto'); el.innerHTML = ''; return; }
    el.classList.remove('oculto');
    el.innerHTML = `<span>Hablando de: <strong data-auto>${esc(nuevo.etiqueta || 'ayudas y subvenciones')}</strong></span>
      <button type="button" class="btn" data-tema-fuera="1">${esc(caja.volver)}</button>`;
  }
  if (ASISTENTE_ACTIVO) [CAJAS.principal, CAJAS.impuestos].forEach((caja) => $(caja.tema).addEventListener('click', (ev) => {
    if (!ev.target.closest('[data-tema-fuera]')) return;
    ponerTema(caja, null);
    burbuja(caja, 'asistente', caja === CAJAS.impuestos ? 'Perfecto, volvemos a todas tus noticias. ¿Qué quieres saber?' : 'Perfecto, volvemos a tus números. ¿Qué quieres saber?');
  }));
  /** Abre la vista de la IA con un tema (noticia, subvenciones…) y lanza la primera pregunta. */
  async function abrirChat(t, pregunta) {
    await irA('asistente');
    ponerTema(CAJAS.principal, t);
    if (pregunta) preguntar(pregunta);
  }
  /** Pregunta dentro de una caja de la propia página, sin salir de ella. */
  function preguntarAqui(caja, t, pregunta) {
    ponerTema(caja, t);
    $(caja.form).scrollIntoView({ behavior: 'smooth', block: 'center' });
    preguntar(pregunta, caja);
  }
  function burbuja(caja, rol, texto, clase = '') {
    const div = document.createElement('div');
    div.className = `burbuja ${rol} ${clase}`.trim();
    div.textContent = texto;
    $(caja.chat).appendChild(div);
    div.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return div;
  }
  const limpiarFormato = (t) => t.replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[-*]\s+/gm, '• ');

  async function preguntar(texto, caja = CAJAS.principal) {
    const pregunta = texto.trim();
    if (!pregunta) return;
    if (caja.ocultarSugerencias) $(caja.ocultarSugerencias).classList.add('oculto');
    const tema = caja.actual;
    burbuja(caja, 'cliente', pregunta);
    const espera = burbuja(caja, 'asistente', tema.tema === 'numeros' ? 'Pensando con tus números… (unos segundos)' : 'Leyendo y pensando… (unos segundos)', 'pensando');
    const boton = $(caja.form + ' button');
    boton.disabled = true;
    try {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) throw new Error('Tu sesión ha caducado. Vuelve a entrar.');
      const cuerpo = { pregunta, historial: caja.historial.slice(-4), tema: tema.tema, idioma: window.Idioma ? Idioma.idioma() : 'es' };
      if (tema.noticia) cuerpo.noticia = { titulo: tema.noticia.titulo, resumen: tema.noticia.resumen, categoria: tema.noticia.categoria, fuente_url: tema.noticia.fuente_url, fuente_fecha: tema.noticia.fuente_fecha };
      if (tema.subvencion) cuerpo.subvencion = { titulo: tema.subvencion.titulo, organismo: tema.subvencion.organismo, url: tema.subvencion.url };
      const r = await fetch('/api/asistente', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(cuerpo) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.error) throw new Error(data.error || 'El asistente no está disponible ahora mismo. Inténtalo más tarde.');
      const respuesta = data.respuesta || '';
      espera.classList.remove('pensando');
      espera.textContent = limpiarFormato(respuesta);
      caja.historial.push({ rol: 'cliente', texto: pregunta }, { rol: 'asistente', texto: respuesta });
      if (data.restantes != null) $$('.ia-restantes').forEach((p) => { p.textContent = `Te quedan ${data.restantes} preguntas este mes.`; });
    } catch (e) {
      espera.classList.remove('pensando');
      espera.classList.add('error');
      espera.textContent = e.message;
    } finally { boton.disabled = false; }
  }
  /** Une sugerencias y formulario de una caja con su conversación. */
  function conectarCaja(caja, sugerencias, campo) {
    if (sugerencias) $(sugerencias).addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) preguntar(b.textContent, caja); });
    $(caja.form).addEventListener('submit', (ev) => { ev.preventDefault(); const t = $(campo).value; $(campo).value = ''; preguntar(t, caja); });
    $(campo).addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); $(caja.form).requestSubmit(); } });
  }
  if (ASISTENTE_ACTIVO) {
    conectarCaja(CAJAS.principal, '#chat-sugerencias', '#chat-pregunta');
    // Al final de «Mis números»: preguntas sobre las cifras del panel, respondidas aquí mismo
    conectarCaja(CAJAS.numeros, '#n-ia-sugerencias', '#n-ia-pregunta');
    // Al final de «Mis impuestos»: preguntas sobre las noticias que le han llegado
    conectarCaja(CAJAS.impuestos, '#m-ia-sugerencias', '#m-ia-pregunta');
    // Caja «Pregunta a la IA por las ayudas» (Subvenciones)
    $('#s-ia-sugerencias').addEventListener('click', (ev) => { if (ev.target.matches('button')) abrirChat({ tema: 'subvenciones', etiqueta: 'ayudas y subvenciones' }, ev.target.textContent); });
  }

  // ===========================================================================
  // MI CUENTA
  // ===========================================================================
  let nuevoFactor = null;
  async function cargarCuenta() {
    const { data } = await sb.auth.mfa.listFactors();
    const totp = (data && data.totp || []).find((f) => f.status === 'verified');
    $('#f-mfa-alta').classList.add('oculto');
    $('#mfa-estado').innerHTML = totp
      ? '<div class="mensaje ok">El doble factor está activado: al entrar te pediremos el código de tu móvil.</div>'
      : '<p>Añade una segunda llave: además de la contraseña, al entrar te pediremos un código de tu móvil. Así nadie puede entrar aunque averigüe tu contraseña.</p><button class="btn btn-oro" id="b-mfa">Activar doble factor</button>';
  }
  $('#mfa-estado').addEventListener('click', async (ev) => {
    if (ev.target.id !== 'b-mfa') return;
    const { data: f } = await sb.auth.mfa.listFactors();
    for (const x of (f && f.totp || []).filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Portal Negocios con Claridad' });
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    nuevoFactor = data.id;
    $('#mfa-qr').src = data.totp.qr_code;
    $('#mfa-secreto').textContent = data.totp.secret;
    $('#f-mfa-alta').classList.remove('oculto');
    ev.target.classList.add('oculto');
  });
  $('#f-mfa-alta').addEventListener('submit', conBoton(async () => {
    try { await verificar(nuevoFactor, $('#mfa-alta-codigo').value); $('#mfa-alta-codigo').value = ''; aviso('#app-msg', 'ok', 'Doble factor activado.'); await cargarCuenta(); }
    catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
  }));
  $('#f-cambio').addEventListener('submit', conBoton(async () => {
    const fallo = validarClave($('#m-pass').value, $('#m-pass2').value);
    if (fallo) return aviso('#app-msg', 'ko', fallo);
    const { error } = await sb.auth.updateUser({ password: $('#m-pass').value });
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    $('#m-pass').value = $('#m-pass2').value = '';
    aviso('#app-msg', 'ok', 'Contraseña cambiada.');
    window.scrollTo(0, 0);
  }));

  comprobarSesion();
})();
