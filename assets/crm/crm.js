/*
 * CRM interno · Negocios con Claridad (Servicio 1, Fase 2)
 * Solo para la asesora: login con contraseña + doble factor obligatorio.
 * Toda la seguridad real está en la base de datos (reglas por fila); esta
 * pantalla solo muestra lo que la base de datos permite.
 */
(function () {
  'use strict';

  const cfg = window.NCC_CONFIG || {};
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoy = () => new Date().toISOString().slice(0, 10);
  const fechaES = (d) => (d ? d.split('-').reverse().join('/') : '');
  const diasHasta = (d) => (d ? Math.round((Date.parse(d) - Date.parse(hoy())) / 864e5) : null);

  const FORMAS = { autonomo: 'Autónomo', sl: 'Sociedad Limitada', slu: 'SL Unipersonal', cooperativa: 'Cooperativa', comerciante: 'Comerciante', cb: 'Comunidad de bienes', otra: 'Otra' };
  const CCAA = ['Andalucía', 'Aragón', 'Canarias', 'Cantabria', 'Castilla y León', 'Castilla-La Mancha', 'Cataluña', 'Ceuta',
    'Comunidad de Madrid', 'Comunidad Foral de Navarra', 'Comunitat Valenciana', 'Extremadura', 'Galicia', 'Illes Balears',
    'La Rioja', 'Melilla', 'País Vasco', 'Principado de Asturias', 'Región de Murcia'];

  function aviso(destino, tipo, texto) {
    const el = typeof destino === 'string' ? $(destino) : destino;
    el.innerHTML = texto ? `<div class="mensaje ${tipo}">${esc(texto)}</div>` : '';
  }
  function errorTexto(e) {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'Email o contraseña incorrectos.';
    if (/Invalid TOTP|invalid.*code/i.test(m)) return 'El código no es correcto o ha caducado. Prueba con el siguiente.';
    if (/row-level security|permission denied/i.test(m)) return 'No tienes permiso para esta acción (' + m + ').';
    return m;
  }

  if (!cfg.SUPABASE_URL || /TU-PROYECTO/.test(cfg.SUPABASE_URL) || /PEGA_AQUI/.test(cfg.SUPABASE_ANON_KEY)) {
    aviso('#acceso-msg', 'info', 'Falta conectar la base de datos: completa assets/config.js con la Project URL y la clave anon de Supabase.');
    $('#f-login button').disabled = true;
    return;
  }

  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, storage: window.sessionStorage } // la sesión se cierra al cerrar el navegador
  });

  // ===========================================================================
  // ACCESO: contraseña + doble factor (TOTP)
  // ===========================================================================
  let factorId = null;

  function mostrarPaso(id) {
    ['#f-login', '#f-mfa-alta', '#f-mfa'].forEach((s) => $(s).classList.toggle('oculto', s !== id));
  }

  async function comprobarSesion() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { mostrarPaso('#f-login'); return; }
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal.currentLevel === 'aal2') return entrar(session);
    const { data: factores } = await sb.auth.mfa.listFactors();
    const totp = (factores && factores.totp || []).find((f) => f.status === 'verified');
    if (totp) { factorId = totp.id; mostrarPaso('#f-mfa'); $('#mfa-codigo').focus(); return; }
    // Primera vez: dar de alta el doble factor
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'CRM Negocios con Claridad' });
    if (error) return aviso('#acceso-msg', 'ko', errorTexto(error));
    factorId = data.id;
    $('#mfa-qr').src = data.totp.qr_code;
    $('#mfa-secreto').textContent = data.totp.secret;
    mostrarPaso('#f-mfa-alta');
  }

  async function verificar(codigo) {
    const { data: reto, error: e1 } = await sb.auth.mfa.challenge({ factorId });
    if (e1) throw e1;
    const { error: e2 } = await sb.auth.mfa.verify({ factorId, challengeId: reto.id, code: codigo.trim() });
    if (e2) throw e2;
  }

  $('#f-login').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    aviso('#acceso-msg', '', '');
    const b = ev.submitter; b.disabled = true;
    try {
      const { error } = await sb.auth.signInWithPassword({ email: $('#l-email').value.trim(), password: $('#l-pass').value });
      if (error) throw error;
      $('#l-pass').value = '';
      await comprobarSesion();
    } catch (e) { aviso('#acceso-msg', 'ko', errorTexto(e)); }
    b.disabled = false;
  });

  for (const [form, input] of [['#f-mfa-alta', '#mfa-alta-codigo'], ['#f-mfa', '#mfa-codigo']]) {
    $(form).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = ev.submitter; b.disabled = true;
      try { await verificar($(input).value); $(input).value = ''; await comprobarSesion(); } catch (e) { aviso('#acceso-msg', 'ko', errorTexto(e)); }
      b.disabled = false;
    });
  }

  $('#b-salir').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

  async function entrar(session) {
    const { data: yo, error } = await sb.from('usuarios').select('rol').eq('id', session.user.id).maybeSingle();
    if (error || !yo || yo.rol !== 'asesora') {
      aviso('#acceso-msg', 'ko', error
        ? 'No se pudo comprobar tu usuario: ' + errorTexto(error) + (error.code ? ' (código ' + error.code + ')' : '')
        : 'Este acceso es solo para la asesora. Los clientes entran por su portal.');
      await sb.auth.signOut();
      mostrarPaso('#f-login');
      return;
    }
    $('#usuario-email').textContent = session.user.email;
    $('#v-acceso').classList.add('oculto');
    $('#v-app').classList.remove('oculto');
    prepararSelects();
    await cargarClientes();
  }

  // Cierre automático tras 30 minutos sin actividad
  let inactividad;
  const reiniciar = () => { clearTimeout(inactividad); inactividad = setTimeout(async () => { await sb.auth.signOut(); location.reload(); }, 30 * 60 * 1000); };
  ['click', 'keydown'].forEach((e) => document.addEventListener(e, reiniciar));
  reiniciar();

  // ===========================================================================
  // NAVEGACIÓN
  // ===========================================================================
  function irA(vista) {
    ['clientes', 'ficha', 'importar', 'noticias'].forEach((v) => $('#vista-' + v).classList.toggle('oculto', v !== vista));
    $$('header nav button[data-vista]').forEach((b) => b.classList.toggle('activo', b.dataset.vista === (vista === 'ficha' ? 'clientes' : vista)));
    aviso('#app-msg', '', '');
    window.scrollTo(0, 0);
  }
  $$('header nav button[data-vista]').forEach((b) => b.addEventListener('click', () => {
    irA(b.dataset.vista);
    if (b.dataset.vista === 'clientes') cargarClientes();
    if (b.dataset.vista === 'noticias') cargarNoticias();
  }));

  function prepararSelects() {
    const opcFormas = Object.entries(FORMAS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    const opcCCAA = CCAA.map((c) => `<option>${esc(c)}</option>`).join('');
    $('#f-forma').innerHTML = '<option value="">Todas las formas</option>' + opcFormas;
    $('#f-ccaa').innerHTML = '<option value="">Todas las comunidades</option>' + opcCCAA + '<option value="-">Fuera de España</option>';
    $('[name=forma_juridica]', $('#p-datos')).innerHTML = opcFormas;
    $('[name=comunidad_autonoma]', $('#p-datos')).innerHTML = '<option value=""></option>' + opcCCAA;
    $('[name=formas_juridicas]', $('#f-noticia')).innerHTML = opcFormas;
    $('[name=comunidades]', $('#f-noticia')).innerHTML = opcCCAA;
  }

  // ===========================================================================
  // LISTA DE CLIENTES
  // ===========================================================================
  let clientes = [];
  let certificados = new Map();

  async function cargarClientes() {
    const [r1, r2] = await Promise.all([
      sb.from('clientes_crm').select('*').order('razon_social'),
      sb.from('certificados_digitales').select('cliente_id, fecha_caducidad').order('fecha_caducidad')
    ]);
    if (r1.error) return aviso('#app-msg', 'ko', errorTexto(r1.error));
    clientes = r1.data;
    certificados = new Map();
    (r2.data || []).forEach((c) => { if (!certificados.has(c.cliente_id) || c.fecha_caducidad > certificados.get(c.cliente_id)) certificados.set(c.cliente_id, c.fecha_caducidad); });
    pintarKPIs();
    pintarClientes();
  }

  function pintarKPIs() {
    const activos = clientes.filter((c) => c.estado === 'activo');
    const certPronto = activos.filter((c) => { const d = diasHasta(certificados.get(c.id)); return d != null && d <= 60; }).length;
    const tarifaPronto = activos.filter((c) => { const d = diasHasta(c.fin_tarifa_plana); return d != null && d >= 0 && d <= 90; }).length;
    const kpi = (t, v, alerta) => `<div class="kpi${alerta ? ' alerta' : ''}"><div class="t">${t}</div><div class="v">${v}</div></div>`;
    $('#kpis').innerHTML =
      kpi('Clientes activos', activos.length) +
      kpi('Autónomos / Sociedades', `${activos.filter((c) => c.forma_juridica === 'autonomo').length} / ${activos.filter((c) => ['sl', 'slu'].includes(c.forma_juridica)).length}`) +
      kpi('Certificados que caducan en 60 días', certPronto, certPronto > 0) +
      kpi('Tarifas planas que acaban en 90 días', tarifaPronto, tarifaPronto > 0) +
      kpi('Bajas', clientes.filter((c) => c.estado === 'baja').length);
  }

  function pintarClientes() {
    const q = $('#f-buscar').value.trim().toLowerCase();
    const est = $('#f-estado').value, forma = $('#f-forma').value, ccaa = $('#f-ccaa').value;
    const filas = clientes.filter((c) =>
      (!est || c.estado === est) && (!forma || c.forma_juridica === forma) &&
      (!ccaa || (ccaa === '-' ? c.pais !== 'ES' : c.comunidad_autonoma === ccaa)) &&
      (!q || [c.razon_social, c.nif, c.municipio, c.cnae, c.epigrafe_iae, c.sector].some((x) => x && String(x).toLowerCase().includes(q))));
    $('#t-clientes').innerHTML = filas.map((c) => {
      const cert = certificados.get(c.id), dc = diasHasta(cert), dt = diasHasta(c.fin_tarifa_plana);
      return `<tr class="clic" data-id="${esc(c.id)}">
        <td><strong>${esc(c.razon_social)}</strong><div class="campo ayuda">${esc(c.nif || 'Sin NIF')}</div></td>
        <td>${esc(FORMAS[c.forma_juridica] || c.forma_juridica)}</td>
        <td>${esc(c.municipio || '')}${c.pais !== 'ES' ? ' (' + esc(c.pais) + ')' : ''}</td>
        <td>${esc(c.comunidad_autonoma || '')}</td>
        <td>${esc([c.epigrafe_iae, c.cnae].filter(Boolean).join(' / '))}</td>
        <td>${cert ? `<span class="etiqueta ${dc <= 60 ? 'aviso' : ''}">${fechaES(cert)}</span>` : ''}</td>
        <td>${c.fin_tarifa_plana ? `<span class="etiqueta ${dt >= 0 && dt <= 90 ? 'aviso' : ''}">${fechaES(c.fin_tarifa_plana)}</span>` : ''}</td>
        <td><span class="etiqueta ${esc(c.estado)}">${esc(c.estado)}</span></td></tr>`;
    }).join('') || '<tr><td colspan="8">No hay clientes con estos filtros.</td></tr>';
  }
  ['#f-buscar', '#f-estado', '#f-forma', '#f-ccaa'].forEach((s) => $(s).addEventListener('input', pintarClientes));
  $('#t-clientes').addEventListener('click', (ev) => { const tr = ev.target.closest('tr[data-id]'); if (tr) abrirFicha(tr.dataset.id); });
  $('#b-nuevo').addEventListener('click', () => abrirFicha(null));
  $('#b-volver').addEventListener('click', () => { irA('clientes'); cargarClientes(); });

  // ===========================================================================
  // FICHA
  // ===========================================================================
  let actual = null; // cliente abierto

  $$('#pestanas button').forEach((b) => b.addEventListener('click', () => mostrarPestana(b.dataset.p)));
  function mostrarPestana(p) {
    $$('#pestanas button').forEach((b) => b.classList.toggle('activo', b.dataset.p === p));
    $$('.pestana').forEach((el) => el.classList.toggle('oculto', el.id !== 'p-' + p));
  }

  async function abrirFicha(id) {
    irA('ficha');
    mostrarPestana('datos');
    const form = $('#p-datos');
    form.reset();
    actual = id ? clientes.find((c) => c.id === id) : null;
    $('#ficha-titulo').textContent = actual ? actual.razon_social : 'Nuevo cliente';
    $('#ficha-estado').innerHTML = actual ? `<span class="etiqueta ${esc(actual.estado)}">${esc(actual.estado)}</span>` : '';
    $$('#pestanas button').forEach((b) => { if (b.dataset.p !== 'datos') b.disabled = !actual; });
    $('#b-baja').classList.toggle('oculto', !actual || actual.estado === 'baja');
    $('#b-reactivar').classList.toggle('oculto', !actual || actual.estado !== 'baja');
    if (!actual) { form.elements.fecha_alta.value = hoy(); return; }
    for (const el of form.elements) {
      if (!el.name) continue;
      const v = actual[el.name];
      el.value = Array.isArray(v) ? v.join(' ') : (v == null ? '' : v);
    }
    if (actual.id) {
      sb.rpc('registrar_acceso', { p_accion: 'ver_ficha', p_tabla: 'clientes', p_cliente: actual.id });
      cargarSubtablas();
    }
  }

  $('#p-datos').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const datos = {};
    for (const el of ev.target.elements) {
      if (!el.name) continue;
      datos[el.name] = el.name === 'modelos_habituales' ? (el.value.match(/\d{3}/g) || []) : el.value.trim();
    }
    const b = ev.submitter; b.disabled = true;
    const { data: id, error } = await sb.rpc('guardar_cliente', { datos, p_id: actual ? actual.id : null });
    b.disabled = false;
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    await cargarClientes();
    aviso('#app-msg', 'ok', 'Ficha guardada.');
    abrirFicha(id);
  });

  async function cambiarEstado(estado) {
    const datos = estado === 'baja'
      ? { estado: 'baja', fecha_baja: hoy(), motivo_baja: $('[name=motivo_baja]', $('#p-datos')).value.trim() }
      : { estado: 'activo', fecha_baja: '', motivo_baja: '' };
    const { error } = await sb.rpc('guardar_cliente', { datos, p_id: actual.id });
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    await cargarClientes();
    aviso('#app-msg', 'ok', estado === 'baja' ? 'Cliente dado de baja. Su acceso al portal quedará cortado.' : 'Cliente reactivado.');
    abrirFicha(actual.id);
  }
  $('#b-baja').addEventListener('click', () => cambiarEstado('baja'));
  $('#b-reactivar').addEventListener('click', () => cambiarEstado('activo'));

  async function cargarSubtablas() {
    const id = actual.id;
    const [act, obl, tar, cer, not, mod] = await Promise.all([
      sb.from('actividades').select('*').eq('cliente_id', id).order('principal', { ascending: false }),
      sb.from('obligaciones').select('*').eq('cliente_id', id).order('fecha_limite', { ascending: false }),
      sb.from('tareas').select('*').eq('cliente_id', id).order('hecha').order('fecha'),
      sb.from('certificados_digitales').select('*').eq('cliente_id', id).order('fecha_caducidad', { ascending: false }),
      sb.from('notas_crm').select('*').eq('cliente_id', id).order('creado_en', { ascending: false }),
      sb.from('modelos_fiscales').select('codigo, nombre').order('codigo')
    ]);
    $('#l-actividades').innerHTML = (act.data || []).map((a) => `<li><div><strong>${esc([a.epigrafe_iae && 'IAE ' + a.epigrafe_iae, a.cnae && 'CNAE ' + a.cnae].filter(Boolean).join(' · '))}</strong> ${a.principal ? '<span class="etiqueta activo">principal</span>' : ''}
      <div class="meta">${esc(a.descripcion || '')}${a.fecha_alta ? ' · alta ' + fechaES(a.fecha_alta) : ''}${a.fecha_baja ? ' · baja ' + fechaES(a.fecha_baja) : ''}</div></div>
      ${a.fecha_baja ? '' : `<button class="btn" data-baja-act="${esc(a.id)}">Dar de baja</button>`}</li>`).join('') || '<li>Sin actividades registradas.</li>';
    $('#t-obligaciones').innerHTML = (obl.data || []).map((o) => `<tr><td>${esc(o.modelo)}</td><td>${o.ejercicio}</td><td>${esc(o.periodo)}</td><td>${fechaES(o.fecha_limite)}</td>
      <td><select data-obl="${esc(o.id)}">${['pendiente', 'presentada', 'aplazada', 'no_aplica'].map((e) => `<option ${e === o.estado ? 'selected' : ''} value="${e}">${e.replace('_', ' ')}</option>`).join('')}</select></td>
      <td><input type="checkbox" data-obl-email="${esc(o.id)}" ${o.enviado_por_email ? 'checked' : ''}></td></tr>`).join('') || '<tr><td colspan="6">Sin obligaciones registradas.</td></tr>';
    $('#sel-modelos').innerHTML = (mod.data || []).map((m) => `<option value="${esc(m.codigo)}">${esc(m.codigo)} · ${esc(m.nombre)}</option>`).join('');
    $('[name=ejercicio]', $('#f-obligacion')).value = new Date().getFullYear();
    $('#l-tareas').innerHTML = (tar.data || []).map((t) => `<li><label class="check"><input type="checkbox" data-tarea="${esc(t.id)}" ${t.hecha ? 'checked' : ''}>
      <span ${t.hecha ? 'style="text-decoration:line-through;color:var(--suave)"' : ''}>${esc(t.accion)}</span></label>
      <span class="meta">${t.fecha ? fechaES(t.fecha) + ' · ' : ''}${esc(t.prioridad || '')}</span></li>`).join('') || '<li>Sin tareas.</li>';
    $('#l-certificados').innerHTML = (cer.data || []).map((c) => { const d = diasHasta(c.fecha_caducidad);
      return `<li><div><strong>${esc(c.titular)}</strong><div class="meta">${esc(c.tipo || '')} · ${esc(c.emisor || '')}</div></div>
      <span class="etiqueta ${d <= 60 ? 'aviso' : 'activo'}">Caduca ${fechaES(c.fecha_caducidad)}${d < 0 ? ' (caducado)' : ''}</span></li>`; }).join('') || '<li>Sin certificado registrado.</li>';
    $('[name=titular]', $('#f-certificado')).value = actual.razon_social;
    $('#l-notas').innerHTML = (not.data || []).map((n) => `<li style="display:block"><div style="white-space:pre-wrap">${esc(n.texto)}</div><div class="meta">${new Date(n.creado_en).toLocaleString('es-ES')}</div></li>`).join('') || '<li>Sin notas.</li>';
  }

  async function guardarYRecargar(promesa, ok) {
    const { error } = await promesa;
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    if (ok) aviso('#app-msg', 'ok', ok);
    cargarSubtablas();
  }
  const valores = (form) => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim() || null]));

  $('#f-actividad').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = valores(ev.target);
    if (!v.epigrafe_iae && !v.cnae) return aviso('#app-msg', 'ko', 'Indica al menos el epígrafe IAE o el CNAE.');
    guardarYRecargar(sb.from('actividades').insert({ ...v, cliente_id: actual.id, principal: !$('#l-actividades [data-baja-act]') }), 'Actividad añadida.');
    ev.target.reset();
  });
  $('#l-actividades').addEventListener('click', (ev) => {
    const id = ev.target.dataset.bajaAct;
    if (id) guardarYRecargar(sb.from('actividades').update({ fecha_baja: hoy() }).eq('id', id), 'Actividad dada de baja.');
  });

  $('#f-obligacion').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = valores(ev.target);
    guardarYRecargar(sb.from('obligaciones').upsert({ ...v, ejercicio: Number(v.ejercicio), cliente_id: actual.id }, { onConflict: 'cliente_id,modelo,ejercicio,periodo' }), 'Obligación guardada.');
  });
  $('#t-obligaciones').addEventListener('change', (ev) => {
    if (ev.target.dataset.obl) {
      const estado = ev.target.value;
      guardarYRecargar(sb.from('obligaciones').update({ estado, fecha_presentacion: estado === 'presentada' ? hoy() : null }).eq('id', ev.target.dataset.obl));
    }
    if (ev.target.dataset.oblEmail) guardarYRecargar(sb.from('obligaciones').update({ enviado_por_email: ev.target.checked }).eq('id', ev.target.dataset.oblEmail));
  });

  $('#f-tarea').addEventListener('submit', (ev) => {
    ev.preventDefault();
    guardarYRecargar(sb.from('tareas').insert({ ...valores(ev.target), cliente_id: actual.id }), 'Tarea añadida.');
    ev.target.reset();
  });
  $('#l-tareas').addEventListener('change', (ev) => {
    if (ev.target.dataset.tarea) guardarYRecargar(sb.from('tareas').update({ hecha: ev.target.checked }).eq('id', ev.target.dataset.tarea));
  });

  $('#f-certificado').addEventListener('submit', (ev) => {
    ev.preventDefault();
    guardarYRecargar(sb.from('certificados_digitales').insert({ ...valores(ev.target), cliente_id: actual.id }), 'Certificado guardado.');
  });

  $('#f-nota').addEventListener('submit', (ev) => {
    ev.preventDefault();
    guardarYRecargar(sb.rpc('guardar_nota', { p_cliente: actual.id, p_texto: ev.target.elements.texto.value }), 'Nota guardada.');
    ev.target.reset();
  });

  // ===========================================================================
  // IMPORTAR EXCEL
  // ===========================================================================
  let previsto = null;

  $('#i-archivo').addEventListener('change', async (ev) => {
    const archivo = ev.target.files[0];
    if (!archivo) return;
    aviso('#i-progreso', '', '');
    const wb = XLSX.read(await archivo.arrayBuffer(), { cellDates: true });
    const hojas = {};
    wb.SheetNames.forEach((n) => { hojas[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }); });
    previsto = ImportarExcel.interpretar(hojas);
    const r = previsto.resumen;
    if (!r) { aviso('#i-resumen', 'ko', previsto.avisos[0].aviso); return; }
    aviso('#i-resumen', 'info', `Hoja "${r.hoja}": ${r.total} clientes (${r.activos} activos, ${r.bajas} de baja) y ${r.obligaciones} obligaciones trimestrales. ${previsto.avisos.length} avisos para revisar.`);
    const avisosPorFila = new Map();
    previsto.avisos.forEach((a) => avisosPorFila.set(a.fila, [...(avisosPorFila.get(a.fila) || []), a.aviso]));
    $('#i-tabla tbody').innerHTML = previsto.clientes.map((c) => `<tr><td>${c.fila}</td><td>${esc(c.datos.razon_social)}</td><td>${esc(FORMAS[c.datos.forma_juridica])}</td>
      <td>${esc(c.datos.municipio || '')}</td><td>${esc(c.datos.comunidad_autonoma || (c.datos.pais !== 'ES' ? c.datos.pais : ''))}</td>
      <td><span class="etiqueta ${c.datos.estado}">${c.datos.estado}</span></td><td>${c.actividades.length}</td><td>${c.obligaciones.length}</td>
      <td>${(avisosPorFila.get(c.fila) || []).map((a) => `<div class="etiqueta aviso" style="white-space:normal;margin:2px 0">${esc(a)}</div>`).join('')}</td></tr>`).join('');
    $('#i-tabla').classList.remove('oculto');
    $('#i-acciones').classList.remove('oculto');
  });

  $('#b-importar').addEventListener('click', async (ev) => {
    if (!previsto) return;
    const b = ev.target; b.disabled = true;
    const lista = previsto.clientes.filter((c) => $('#i-bajas').checked || c.datos.estado !== 'baja');
    let nuevos = 0, actualizados = 0;
    const errores = [];
    for (const [i, c] of lista.entries()) {
      aviso('#i-progreso', 'info', `Importando ${i + 1} de ${lista.length}: ${c.datos.razon_social}…`);
      try {
        await importarCliente(c) ? nuevos++ : actualizados++;
      } catch (e) { errores.push(`${c.datos.razon_social}: ${errorTexto(e)}`); }
    }
    b.disabled = false;
    aviso('#i-progreso', errores.length ? 'ko' : 'ok',
      `Importación terminada: ${nuevos} clientes nuevos y ${actualizados} actualizados.` + (errores.length ? ` Errores: ${errores.join(' | ')}` : ''));
    cargarClientes();
  });

  const ok = (r) => { if (r.error) throw r.error; return r.data; };

  /** Devuelve true si el cliente es nuevo. Reimportar no duplica nada. */
  async function importarCliente(c) {
    let id = c.datos.nif ? ok(await sb.rpc('buscar_cliente_por_nif', { p_nif: c.datos.nif })) : null;
    if (!id) id = (clientes.find((x) => x.razon_social.toLowerCase() === c.datos.razon_social.toLowerCase()) || {}).id || null;
    const nuevo = !id;
    const datos = Object.fromEntries(Object.entries(c.datos).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)));
    id = ok(await sb.rpc('guardar_cliente', { datos, p_id: id }));

    const existentes = ok(await sb.from('actividades').select('epigrafe_iae, cnae').eq('cliente_id', id));
    const nuevas = c.actividades.filter((a) => !existentes.some((e) => e.epigrafe_iae === a.epigrafe_iae && e.cnae === a.cnae));
    if (nuevas.length) ok(await sb.from('actividades').insert(nuevas.map((a) => ({ ...a, cliente_id: id, principal: a.principal && !existentes.length }))));

    if (c.obligaciones.length) ok(await sb.from('obligaciones').upsert(c.obligaciones.map((o) => ({ ...o, cliente_id: id })), { onConflict: 'cliente_id,modelo,ejercicio,periodo' }));

    if (c.certificado) {
      const hay = ok(await sb.from('certificados_digitales').select('id').eq('cliente_id', id).eq('fecha_caducidad', c.certificado.fecha_caducidad));
      if (!hay.length) ok(await sb.from('certificados_digitales').insert({ ...c.certificado, cliente_id: id }));
    }
    if (c.suscripcion) {
      const sus = ok(await sb.from('suscripciones').select('id').eq('cliente_id', id).limit(1));
      ok(await (sus.length
        ? sb.from('suscripciones').update(c.suscripcion).eq('id', sus[0].id)
        : sb.from('suscripciones').insert({ ...c.suscripcion, cliente_id: id, plan: 'Tarifa del Excel' })));
    }
    if (c.tareas.length) {
      const hay = ok(await sb.from('tareas').select('accion').eq('cliente_id', id));
      const t = c.tareas.filter((x) => !hay.some((h) => h.accion === x.accion));
      if (t.length) ok(await sb.from('tareas').insert(t.map((x) => ({ ...x, cliente_id: id }))));
    }
    if (nuevo) for (const texto of c.notas) ok(await sb.rpc('guardar_nota', { p_cliente: id, p_texto: texto }));
    return nuevo;
  }

  // ===========================================================================
  // NOTICIAS (bandeja manual; el motor fiscal las añadirá en la Fase 6)
  // ===========================================================================
  async function cargarNoticias() {
    const r = await sb.from('noticias').select('*').order('creada_en', { ascending: false }).limit(100);
    if (r.error) return aviso('#app-msg', 'ko', errorTexto(r.error));
    $('#l-noticias').innerHTML = r.data.map((n) => `<li><div><span class="etiqueta ${n.estado === 'publicada' ? 'activo' : 'borrador'}">${esc(n.estado)}</span>
      <strong>${esc(n.titulo)}</strong> <span class="etiqueta">${esc(n.categoria)}</span>
      <div class="meta">${esc(n.resumen)}</div>
      <div class="meta">${n.fuente_url ? `<a href="${esc(n.fuente_url)}" target="_blank" rel="noopener">Fuente oficial</a>` : 'Sin fuente'}${n.fuente_fecha ? ' · ' + fechaES(n.fuente_fecha) : ''}
      · Para: ${esc([(n.formas_juridicas || []).map((f) => FORMAS[f]).join(', '), (n.comunidades || []).join(', '), (n.cnaes || []).join(', ')].filter(Boolean).join(' · ') || 'todos')}</div></div>
      <div class="fila-botones">${n.estado === 'borrador' ? `<button class="btn btn-oro" data-publicar="${esc(n.id)}">Aprobar y publicar</button>` : `<button class="btn" data-retirar="${esc(n.id)}">Retirar</button>`}
      <button class="btn btn-peligro" data-borrar="${esc(n.id)}">Eliminar</button></div></li>`).join('') || '<li>No hay noticias todavía.</li>';
  }

  $('#f-noticia').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target.elements;
    const sel = (el) => { const v = [...el.selectedOptions].map((o) => o.value); return v.length ? v : null; };
    const fila = {
      titulo: f.titulo.value.trim(), resumen: f.resumen.value.trim(), categoria: f.categoria.value,
      fuente_url: f.fuente_url.value.trim() || null, fuente_fecha: f.fuente_fecha.value || null,
      formas_juridicas: sel(f.formas_juridicas), comunidades: sel(f.comunidades),
      cnaes: (f.cnaes.value.match(/\d{4}/g) || []).length ? f.cnaes.value.match(/\d{4}/g) : null
    };
    const { error } = await sb.from('noticias').insert(fila);
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    ev.target.reset();
    aviso('#app-msg', 'ok', 'Noticia guardada como borrador.');
    cargarNoticias();
  });

  $('#l-noticias').addEventListener('click', async (ev) => {
    const d = ev.target.dataset;
    let r;
    if (d.publicar) {
      const { data: { user } } = await sb.auth.getUser();
      r = await sb.from('noticias').update({ estado: 'publicada', aprobada_por: user.id, publicada_en: new Date().toISOString() }).eq('id', d.publicar);
    } else if (d.retirar) r = await sb.from('noticias').update({ estado: 'borrador', publicada_en: null }).eq('id', d.retirar);
    else if (d.borrar) r = await sb.from('noticias').delete().eq('id', d.borrar);
    else return;
    if (r.error) return aviso('#app-msg', 'ko', errorTexto(r.error));
    cargarNoticias();
  });

  comprobarSesion();
})();
