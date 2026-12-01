/*
 * CRM interno · Negocios con Claridad (Servicio 1, Fases 2 y 3)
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
    ['clientes', 'ficha', 'importar', 'noticias', 'alertas'].forEach((v) => $('#vista-' + v).classList.toggle('oculto', v !== vista));
    $$('header nav button[data-vista]').forEach((b) => b.classList.toggle('activo', b.dataset.vista === (vista === 'ficha' ? 'clientes' : vista)));
    aviso('#app-msg', '', '');
    window.scrollTo(0, 0);
  }
  $$('header nav button[data-vista]').forEach((b) => b.addEventListener('click', () => {
    irA(b.dataset.vista);
    if (b.dataset.vista === 'clientes') cargarClientes();
    if (b.dataset.vista === 'noticias') cargarNoticias();
    if (b.dataset.vista === 'alertas') cargarAlertas();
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
    cargarFinanzas();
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

  // ===========================================================================
  // FINANZAS (Fase 3): sumas y saldos → partidas del PGC → ratios
  // ===========================================================================
  const NUM = (v) => (v == null ? null : Number(v));
  const fmt = (v, u) => {
    if (v == null) return '—';
    if (u === '%') return (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' %';
    if (u === '€') return Number(v).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
    if (u === 'días') return Math.round(v) + ' días';
    return Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  };
  const fmtVar = (v, u) => (v == null ? '' : (v > 0 ? '+' : '') + (u === '%' ? (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' pt' : fmt(v, u)));
  const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
  const CAMPOS_EF = ['activo_no_corriente', 'existencias', 'clientes_comerciales', 'deudores', 'inversiones_financieras_cp', 'otros_activos_corrientes',
    'tesoreria', 'activos_mantenidos_venta', 'deuda_financiera_cp', 'activo_corriente', 'activo_total', 'capital_social', 'patrimonio_neto', 'pasivo_no_corriente', 'proveedores_comerciales',
    'deuda_financiera', 'pasivo_corriente', 'pasivo_total', 'importe_neto_cifra_negocios', 'aprovisionamientos', 'otros_ingresos_explotacion',
    'gastos_personal', 'otros_gastos_explotacion', 'amortizaciones', 'deterioro_enajenaciones_inmovilizado', 'otros_resultados_explotacion',
    'resultado_explotacion', 'ebitda', 'ingresos_financieros', 'gastos_financieros', 'otros_resultados_financieros', 'resultado_financiero',
    'resultado_antes_impuestos', 'impuesto_beneficios', 'resultado_ejercicio'];
  // deuda_financiera_cp queda vacía en periodos guardados antes de existir: así el flujo de caja libre no se estima con datos incompletos.
  const desdeFila = (f) => Object.fromEntries(CAMPOS_EF.map((k) => [k, k === 'deuda_financiera_cp' && f[k] == null ? null : NUM(f[k]) || 0]));

  let periodos = [];   // estados_financieros guardados del cliente abierto
  let calculo = null;  // análisis pendiente de guardar

  async function cargarFinanzas() {
    calculo = null;
    aviso('#fi-resultado', '', '');
    $('#fi-acciones').classList.add('oculto');
    $('#fi-archivo').value = '';
    $('#fi-pyg').value = '';
    pygLeida = null;
    const r = await sb.from('estados_financieros').select('*').eq('cliente_id', actual.id).order('fecha_cierre', { ascending: false });
    periodos = r.data || [];
    $('#fi-periodos').innerHTML = periodos.map((p) => `<li><div><strong>${esc(p.periodo)}</strong>
      <span class="etiqueta ${p.estado === 'publicada' ? 'activo' : 'borrador'}">${p.estado === 'publicada' ? 'publicado' : 'borrador'}</span>
      <div class="meta">${p.fecha_inicio ? fechaES(p.fecha_inicio) + ' – ' : ''}${fechaES(p.fecha_cierre)} · ventas ${fmt(NUM(p.importe_neto_cifra_negocios), '€')} · resultado ${fmt(NUM(p.resultado_ejercicio), '€')}</div></div>
      <div class="fila-botones"><button class="btn" data-ver-ef="${esc(p.id)}">Ver análisis</button>
      ${p.estado === 'publicada' ? `<button class="btn" data-retirar-ef="${esc(p.id)}">Retirar</button>` : `<button class="btn btn-oro" data-publicar-ef="${esc(p.id)}">Aprobar para el cliente</button>`}</div></li>`).join('')
      || '<li>Todavía no hay ningún periodo importado.</li>';
    $('#fi-detalle').innerHTML = '';
  }

  function anteriorDe(fechaInicio, fechaCierre) {
    const dias = diasEntre(fechaInicio, fechaCierre);
    const p = periodos.find((x) => x.fecha_cierre < fechaCierre && x.fecha_inicio && Math.abs(diasEntre(x.fecha_inicio, x.fecha_cierre) - dias) <= 5);
    return p ? { fila: p, agregados: desdeFila(p), dias: diasEntre(p.fecha_inicio, p.fecha_cierre) } : null;
  }

  function pintarAnalisis(destino, { agregados: g, cuadre, sin_clasificar = [], avisos = [], tiene_balance, dias, iva, anterior, titulo }) {
    const ratios = Ratios.calcular(g, { dias, iva, tiene_balance, forma_juridica: actual.forma_juridica, anterior: anterior && anterior.agregados, dias_anterior: anterior && anterior.dias });
    const alertas = tiene_balance ? Ratios.alertasLegales(g, actual.forma_juridica) : [];
    const sem = (s) => (s ? `<span class="sem ${s}" title="${s}"></span>` : '<span class="sem"></span>');
    const fila = (t, v, fuerte) => `<tr${fuerte ? ' class="total"' : ''}><td>${t}</td><td class="num">${fmt(v, '€')}</td></tr>`;
    let html = `<h3 class="sub">${esc(titulo)}</h3>`;
    if (cuadre) html += cuadre.cuadra
      ? `<div class="mensaje ok">El balance cuadra: activo ${fmt(g.activo_total, '€')} = patrimonio neto ${fmt(g.patrimonio_neto, '€')} + pasivo ${fmt(g.pasivo_total, '€')}${cuadre.suma_debe != null ? ` · sumas debe y haber iguales (${fmt(cuadre.suma_debe, '€')})` : ''}.</div>`
      : `<div class="mensaje ko"><strong>El balance no cuadra</strong> (diferencia de ${fmt(cuadre.diferencia_balance, '€')}${cuadre.suma_debe != null ? `; debe ${fmt(cuadre.suma_debe, '€')} y haber ${fmt(cuadre.suma_haber, '€')}` : ''}).${cuadre.suma_debe != null && Math.abs(cuadre.suma_debe - cuadre.suma_haber) > 1 ? ' <strong>Las sumas del debe y del haber del propio archivo ya no son iguales</strong>: el descuadre viene de la exportación o de la contabilidad, no de la clasificación del CRM. Vuelve a exportar con todas las cuentas (de la 1 a la 7, a nivel de subcuenta, incluidas las que tengan saldo cero) y, si sigue igual, revisa los asientos del programa de contabilidad.' : ' Revisa que el archivo incluya todas las cuentas.'} No se calculan ratios ni se puede guardar.</div>`;
    if (sin_clasificar.length) html += `<div class="mensaje info">Cuentas que no están en el cuadro del PGC y he colocado por su saldo: ${sin_clasificar.map((c) => `${esc(c.cuenta)} ${esc(c.descripcion)} (${fmt(c.saldo, '€')} → ${esc(c.enviada_a)})`).join('; ')}.</div>`;
    avisos.forEach((a) => { html += `<div class="mensaje info">${esc(a)}</div>`; });
    alertas.forEach((a) => { html += `<div class="mensaje ${a.nivel === 'rojo' ? 'ko' : 'info'}"><strong>${esc(a.titulo)}.</strong> ${esc(a.texto)} <em>Fuente: ${esc(a.fuente)}.</em></div>`; });
    if (cuadre && !cuadre.cuadra) { $(destino).innerHTML = html; return null; }
    if (anterior) html += `<p class="campo ayuda">Comparado con el periodo ${esc(anterior.fila.periodo)}.</p>`;
    html += `<div class="tabla-scroll"><table class="ratios"><thead><tr><th></th><th>Indicador</th><th class="num">Valor</th>${anterior ? '<th class="num">Anterior</th><th class="num">Variación</th>' : ''}</tr></thead><tbody>` +
      ratios.map((x, i) => (i === 0 || ratios[i - 1].grupo !== x.grupo ? `<tr class="grupo"><td colspan="${anterior ? 5 : 3}">${esc(x.grupo)}</td></tr>` : '') +
        `<tr><td>${sem(x.semaforo)}</td><td><details><summary>${esc(x.nombre)}</summary>
        <div class="meta">${esc(x.explicacion)}</div><div class="meta"><strong>Fórmula:</strong> ${esc(x.formula)}</div>
        ${x.umbral ? `<div class="meta"><strong>Semáforo:</strong> ${esc(x.umbral)}</div>` : ''}<div class="meta"><strong>Fuente:</strong> ${esc(x.fuente)}</div></details></td>
        <td class="num"><strong>${fmt(x.valor, x.unidad)}</strong></td>${anterior ? `<td class="num">${fmt(x.anterior, x.unidad)}</td><td class="num">${fmtVar(x.variacion, x.unidad)}</td>` : ''}</tr>`).join('') +
      '</tbody></table></div>';
    html += '<div class="dos-col">';
    if (tiene_balance) html += `<div><h3 class="sub">Balance</h3><table class="cuentas">${fila('Activo no corriente', g.activo_no_corriente)}${fila('Existencias', g.existencias)}
      ${fila('Clientes', g.clientes_comerciales)}${fila('Otros deudores', g.deudores - g.clientes_comerciales)}${fila('Inversiones financieras a corto', g.inversiones_financieras_cp)}
      ${fila('Periodificaciones y otros', g.otros_activos_corrientes)}${fila('Tesorería', g.tesoreria)}${fila('Activo total', g.activo_total, 1)}
      ${fila('Patrimonio neto', g.patrimonio_neto, 1)}${fila('· del que capital', g.capital_social)}${fila('Pasivo no corriente', g.pasivo_no_corriente)}
      ${fila('Pasivo corriente', g.pasivo_corriente)}${fila('· proveedores y acreedores', g.proveedores_comerciales)}${fila('· deuda con bancos y financieras (total)', g.deuda_financiera)}
      ${fila('Patrimonio neto y pasivo', g.patrimonio_neto + g.pasivo_total, 1)}</table></div>`;
    html += `<div><h3 class="sub">Cuenta de pérdidas y ganancias</h3><table class="cuentas">${fila('Cifra de negocios', g.importe_neto_cifra_negocios, 1)}
      ${fila('Aprovisionamientos', -g.aprovisionamientos)}${fila('Otros ingresos de explotación', g.otros_ingresos_explotacion)}${fila('Gastos de personal', -g.gastos_personal)}
      ${fila('Otros gastos de explotación', -g.otros_gastos_explotacion)}${fila('Otros resultados de explotación', g.otros_resultados_explotacion)}${fila('EBITDA', g.ebitda, 1)}
      ${fila('Amortización', -g.amortizaciones)}${fila('Deterioro y enajenaciones del inmovilizado', g.deterioro_enajenaciones_inmovilizado)}
      ${fila('Resultado de explotación', g.resultado_explotacion, 1)}${fila('Resultado financiero', g.resultado_financiero)}${fila('Resultado antes de impuestos', g.resultado_antes_impuestos, 1)}
      ${fila('Impuesto sobre beneficios', -g.impuesto_beneficios)}${fila('Resultado del ejercicio', g.resultado_ejercicio, 1)}</table></div></div>`;
    $(destino).innerHTML = html;
    return ratios;
  }

  function nombrePeriodo() {
    const d = $('#fi-desde').value, h = $('#fi-hasta').value;
    if (!h) return;
    const [y, m, dd] = h.split('-');
    const finMes = new Date(Number(y), Number(m), 0).getDate() === Number(dd);
    let n = h.slice(0, 7);
    if (d === `${y}-01-01` && m === '12' && dd === '31') n = y;
    else if (d === `${y}-01-01` && finMes && ['03', '06', '09'].includes(m)) n = `${y}-${Number(m) / 3}T`;
    $('#fi-periodo').value = n;
  }
  const ivaElegido = () => { if (String($('#fi-iva').value).trim() === '') return 0.21; const v = Number(String($('#fi-iva').value).replace(',', '.')); return isFinite(v) && v >= 0 && v <= 30 ? v / 100 : 0.21; };
  $('#fi-desde').addEventListener('change', nombrePeriodo);
  $('#fi-hasta').addEventListener('change', nombrePeriodo);

  async function leerArchivo(archivo) {
    const wb = /\.csv$/i.test(archivo.name)
      ? XLSX.read((await archivo.text()).replace(/^﻿?sep=.\r?\n/, ''), { type: 'string', raw: true })
      : XLSX.read(await archivo.arrayBuffer(), { cellDates: true });
    let mejor = null;
    for (const n of wb.SheetNames) {
      const leido = Ratios.leerSumasYSaldos(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }));
      if (!mejor || leido.cuentas.length > mejor.cuentas.length) mejor = { ...leido, hoja: n };
    }
    return mejor;
  }

  async function hojas(archivo) {
    const wb = /\.csv$/i.test(archivo.name)
      ? XLSX.read((await archivo.text()).replace(/^\uFEFF?sep=.\r?\n/, ''), { type: 'string', raw: true })
      : XLSX.read(await archivo.arrayBuffer(), { cellDates: true });
    return wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }));
  }

  // Si se sube la PyG de Shine: rellena las fechas y se usa para clasificar las cuentas como en Shine.
  let pygLeida = null;
  $('#fi-pyg').addEventListener('change', async (ev) => {
    pygLeida = null;
    const archivo = ev.target.files[0];
    if (archivo) {
      try {
        const lecturas = (await hojas(archivo)).map(Ratios.leerPyG);
        pygLeida = lecturas.sort((a, b) => Object.keys(b.asignacion).length - Object.keys(a.asignacion).length)[0];
        if (!Object.keys(pygLeida.asignacion).length) { aviso('#fi-resultado', 'ko', pygLeida.avisos[0]); pygLeida = null; return; }
        if (pygLeida.desde && !$('#fi-desde').value) $('#fi-desde').value = pygLeida.desde;
        if (pygLeida.hasta && !$('#fi-hasta').value) $('#fi-hasta').value = pygLeida.hasta;
        nombrePeriodo();
      } catch (e) { return aviso('#fi-resultado', 'ko', 'No he podido leer la cuenta de pérdidas y ganancias: ' + errorTexto(e)); }
    }
    if ($('#fi-archivo').files[0]) analizar();
  });
  $('#fi-archivo').addEventListener('change', analizar);

  async function analizar() {
    const archivo = $('#fi-archivo').files[0];
    calculo = null;
    $('#fi-acciones').classList.add('oculto');
    if (!archivo) return;
    const desde = $('#fi-desde').value, hasta = $('#fi-hasta').value;
    if (!desde || !hasta || desde > hasta) { $('#fi-archivo').value = ''; return aviso('#fi-resultado', 'ko', 'Indica primero las fechas del periodo (desde y hasta), o sube antes la cuenta de pérdidas y ganancias de Shine, que las trae.'); }
    try {
      const leido = await leerArchivo(archivo);
      if (!leido.cuentas.length) return aviso('#fi-resultado', 'ko', leido.avisos[0] || 'No he encontrado cuentas en el archivo.');
      const avisos = [`Leídas ${leido.cuentas.length} cuentas de la hoja «${leido.hoja}».`, ...leido.avisos];
      if (pygLeida) {
        const dif = Ratios.compararConPyG(leido.cuentas, pygLeida);
        avisos.push(dif.length
          ? `La cuenta de pérdidas y ganancias de Shine no coincide con las sumas y saldos en ${dif.length} cuenta(s): ` +
            dif.map((d) => `${d.cuenta} (sumas y saldos ${fmt(d.sumas_y_saldos, '€')}, PyG ${fmt(d.pyg, '€')})`).join('; ') +
            '. ¿Se exportaron en momentos distintos? Los ratios se calculan con las sumas y saldos.'
          : 'La cuenta de pérdidas y ganancias de Shine coincide cuenta a cuenta con las sumas y saldos. Las cuentas se clasifican como en Shine.');
      }
      const grupo = Ratios.agrupar(leido.cuentas, { asignacion: pygLeida && pygLeida.asignacion });
      const anterior = anteriorDe(desde, hasta);
      const ratios = pintarAnalisis('#fi-resultado', { ...grupo, avisos,
        dias: diasEntre(desde, hasta), iva: ivaElegido(), anterior, titulo: `Vista previa · ${$('#fi-periodo').value} (sin guardar)` });
      if (ratios) {
        calculo = { leido, grupo, ratios, desde, hasta };
        $('#fi-acciones').classList.remove('oculto');
      }
    } catch (e) { aviso('#fi-resultado', 'ko', 'No he podido leer el archivo: ' + errorTexto(e)); }
  }

  $('#fi-guardar').addEventListener('click', async (ev) => {
    if (!calculo) return;
    const periodo = $('#fi-periodo').value.trim();
    if (!periodo) return aviso('#app-msg', 'ko', 'Pon un nombre al periodo (por ejemplo 2025 o 2026-3T).');
    const b = ev.target; b.disabled = true;
    const { leido, grupo, desde, hasta } = calculo;
    const ant = anteriorDe(desde, hasta);
    const ratios = Ratios.calcular(grupo.agregados, { dias: diasEntre(desde, hasta), iva: ivaElegido(), tiene_balance: grupo.tiene_balance,
      forma_juridica: actual.forma_juridica, anterior: ant && ant.agregados, dias_anterior: ant && ant.dias });
    const { error } = await sb.rpc('guardar_estado_financiero', {
      p_cliente: actual.id, p_periodo: periodo, p_fecha_inicio: desde, p_fecha_cierre: hasta, p_origen: 'excel',
      p_cuentas: leido.cuentas.map(({ cuenta, descripcion, debe, haber, saldo }) => ({ cuenta, descripcion, debe, haber, saldo })),
      p_agregados: { ...grupo.agregados, tiene_balance: grupo.tiene_balance, iva_medio: ivaElegido() },
      p_cuadre: { ...grupo.cuadre, sin_clasificar: grupo.sin_clasificar },
      p_ratios: ratios.map(({ clave, valor, anterior, semaforo }) => ({ clave, valor, anterior: anterior == null ? null : anterior, semaforo })),
      p_version: Ratios.VERSION
    });
    b.disabled = false;
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    aviso('#app-msg', 'ok', `Periodo ${periodo} guardado como borrador. El cliente no lo verá hasta que pulses «Aprobar para el cliente».`);
    await cargarFinanzas();
  });

  $('#fi-periodos').addEventListener('click', async (ev) => {
    const d = ev.target.dataset;
    if (d.verEf) {
      const p = periodos.find((x) => x.id === d.verEf);
      const inicio = p.fecha_inicio || `${p.fecha_cierre.slice(0, 4)}-01-01`;
      pintarAnalisis('#fi-detalle', { agregados: desdeFila(p), cuadre: p.cuadre, sin_clasificar: (p.cuadre && p.cuadre.sin_clasificar) || [],
        tiene_balance: p.tiene_balance !== false, dias: diasEntre(inicio, p.fecha_cierre), iva: p.iva_medio == null ? 0.21 : Number(p.iva_medio), anterior: anteriorDe(inicio, p.fecha_cierre),
        titulo: `Periodo ${p.periodo}` });
      $('#fi-detalle').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const id = d.publicarEf || d.retirarEf;
    if (!id) return;
    const { error } = await sb.from('estados_financieros').update({ estado: d.publicarEf ? 'publicada' : 'borrador' }).eq('id', id);
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    aviso('#app-msg', 'ok', d.publicarEf ? 'Aprobado. El cliente lo verá en su portal (Fase 4).' : 'Retirado: vuelve a ser borrador.');
    cargarFinanzas();
  });

  // ===========================================================================
  // ALERTAS: tarifa plana, certificados, obligaciones, tareas y cumpleaños
  // ===========================================================================
  function proximoCumple(fecha) {
    if (!fecha) return null;
    const [, m, d] = fecha.split('-').map(Number);
    const h = new Date(hoy());
    let c = new Date(Date.UTC(h.getUTCFullYear(), m - 1, d));
    if (c < h) c = new Date(Date.UTC(h.getUTCFullYear() + 1, m - 1, d));
    return Math.round((c - h) / 864e5);
  }

  async function cargarAlertas() {
    if (!clientes.length) await cargarClientes();
    const limite = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const [obl, tar] = await Promise.all([
      sb.from('obligaciones').select('cliente_id, modelo, ejercicio, periodo, fecha_limite').eq('estado', 'pendiente').lte('fecha_limite', limite).order('fecha_limite'),
      sb.from('tareas').select('cliente_id, accion, fecha, prioridad').eq('hecha', false).lte('fecha', hoy()).order('fecha')
    ]);
    if (obl.error || tar.error) return aviso('#app-msg', 'ko', errorTexto(obl.error || tar.error));
    const activos = new Map(clientes.filter((c) => c.estado === 'activo').map((c) => [c.id, c]));
    const filas = [];
    const add = (cliente, dias, tipo, texto) => filas.push({ cliente, dias, tipo, texto });
    for (const c of activos.values()) {
      const dt = diasHasta(c.fin_tarifa_plana);
      if (dt != null && dt <= 90 && dt >= -30) add(c, dt, 'Tarifa plana', `Termina el ${fechaES(c.fin_tarifa_plana)}. Si prevé rendimientos netos inferiores al salario mínimo, puede pedir 12 meses más de cuota reducida (art. 38 ter de la Ley 20/2007 del Trabajo Autónomo, redacción del RDL 13/2022). Comprueba requisitos y plazo vigentes.`);
      const dc = diasHasta(certificados.get(c.id));
      if (dc != null && dc <= 60) add(c, dc, 'Certificado digital', dc < 0 ? `Caducado el ${fechaES(certificados.get(c.id))}.` : `Caduca el ${fechaES(certificados.get(c.id))}.`);
      const db = proximoCumple(c.fecha_nacimiento);
      if (db != null && db <= 30) add(c, db, 'Cumpleaños', db === 0 ? '¡Hoy es su cumpleaños!' : `Cumple años el ${fechaES(c.fecha_nacimiento).slice(0, 5)}. El correo de felicitación automático llegará con el portal (Fase 4).`);
    }
    (obl.data || []).forEach((o) => { const c = activos.get(o.cliente_id); if (c) add(c, diasHasta(o.fecha_limite), 'Obligación fiscal', `Modelo ${o.modelo} · ${o.periodo} ${o.ejercicio}: vence el ${fechaES(o.fecha_limite)}.`); });
    (tar.data || []).forEach((t) => { const c = activos.get(t.cliente_id); if (c) add(c, diasHasta(t.fecha), 'Tarea vencida', `${t.accion} (prioridad ${t.prioridad || 'media'}).`); });
    filas.sort((a, b) => a.dias - b.dias);
    const cuenta = (t) => filas.filter((f) => f.tipo === t).length;
    $('#alertas-kpis').innerHTML = ['Obligación fiscal', 'Tarifa plana', 'Certificado digital', 'Tarea vencida', 'Cumpleaños']
      .map((t) => `<div class="kpi${cuenta(t) && t !== 'Cumpleaños' ? ' alerta' : ''}"><div class="t">${t}</div><div class="v">${cuenta(t)}</div></div>`).join('');
    const cuando = (d) => (d < 0 ? `<span class="etiqueta baja">hace ${-d} días</span>` : d === 0 ? '<span class="etiqueta baja">hoy</span>' : `<span class="etiqueta ${d <= 15 ? 'aviso' : ''}">en ${d} días</span>`);
    $('#t-alertas').innerHTML = filas.map((f) => `<tr class="clic" data-id="${esc(f.cliente.id)}"><td>${cuando(f.dias)}</td><td><span class="etiqueta">${esc(f.tipo)}</span></td>
      <td><strong>${esc(f.cliente.razon_social)}</strong></td><td>${esc(f.texto)}</td></tr>`).join('') || '<tr><td colspan="4">No hay nada pendiente en los próximos 30 días.</td></tr>';
  }
  $('#t-alertas').addEventListener('click', (ev) => { const tr = ev.target.closest('tr[data-id]'); if (tr) abrirFicha(tr.dataset.id); });

  comprobarSesion();
})();
