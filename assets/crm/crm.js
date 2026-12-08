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
  // Traducción automática al inglés: necesita saber quién la pide (sesión de Supabase mientras dure la migración)
  if (window.Idioma) Idioma.usarSesion(async () => { const { data } = await sb.auth.getSession(); return data && data.session && data.session.access_token; });

  // ===========================================================================
  // ACCESO: contraseña + doble factor (TOTP)
  // ===========================================================================
  let factorId = null;
  let miId = null; // usuario de la asesora (para firmar aprobaciones)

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
    miId = session.user.id;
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
    aviso('#app-msg', '', '');                       // un aviso de otra pestaña no debe quedarse a la vista
    $$('#pestanas button').forEach((b) => b.classList.toggle('activo', b.dataset.p === p));
    $$('.pestana').forEach((el) => el.classList.toggle('oculto', el.id !== 'p-' + p));
    if (p === 'portal') cargarPortal().catch((e) => aviso('#app-msg', 'ko', errorTexto(e)));
    if (p === 'impuestos') return Promise.all([cargarImpuestos(), cargarFiscalidad()]).catch((e) => aviso('#app-msg', 'ko', errorTexto(e)));
    return Promise.resolve();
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

  let obligaciones = [];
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
    // Fechas importantes (si aún no se ha ejecutado fase9.sql, no hay recordatorios propios)
    const [rec, tra] = await Promise.all([
      sb.from('recordatorios').select('*').eq('cliente_id', id).order('fecha'),
      sb.from('tramites').select('aviso, fecha').eq('cliente_id', id)
    ]);
    pintarFechas(cer.data || [], obl.data || [], tar.data || [], rec.error ? null : rec.data || [], tra.error ? [] : tra.data || []);
    cargarFinanzas();
    cargarMayor();
    $('#l-actividades').innerHTML = (act.data || []).map((a) => `<li><div><strong>${esc([a.epigrafe_iae && 'IAE ' + a.epigrafe_iae, a.cnae && 'CNAE ' + a.cnae].filter(Boolean).join(' · '))}</strong> ${a.fecha_baja ? '' : a.principal ? '<span class="etiqueta activo">principal</span>' : '<span class="etiqueta">secundaria</span>'}
      <div class="meta">${esc(a.descripcion || '')}${a.fecha_alta ? ' · alta ' + fechaES(a.fecha_alta) : ''}${a.fecha_baja ? ' · baja ' + fechaES(a.fecha_baja) : ''}</div></div>
      ${a.fecha_baja ? '' : `<div class="fila-botones">${a.principal ? '' : `<button class="btn" data-principal-act="${esc(a.id)}">Hacer principal</button>`}<button class="btn" data-baja-act="${esc(a.id)}">Dar de baja</button></div>`}</li>`).join('') || '<li>Sin actividades registradas.</li>';
    obligaciones = obl.data || [];
    $('#t-obligaciones').innerHTML = obligaciones.map((o) => `<tr><td>${esc(o.modelo)}</td><td>${o.ejercicio}</td><td>${esc(o.periodo)}</td><td>${fechaES(o.fecha_limite)}</td>
      <td><input type="date" data-obl-fecha="${esc(o.id)}" value="${esc(o.fecha_presentacion || '')}" aria-label="Fecha de presentación"></td>
      <td><select data-obl="${esc(o.id)}">${['pendiente', 'presentada', 'aplazada', 'no_aplica'].map((e) => `<option ${e === o.estado ? 'selected' : ''} value="${e}">${e.replace('_', ' ')}</option>`).join('')}</select></td>
      <td>${o.justificante_path ? `<button class="btn" type="button" data-obl-pdf="${esc(o.id)}">PDF</button>` : '<span class="meta">—</span>'}</td>
      <td><input type="checkbox" data-obl-email="${esc(o.id)}" ${o.enviado_por_email ? 'checked' : ''}></td></tr>`).join('') || '<tr><td colspan="8">Sin obligaciones registradas.</td></tr>';
    $('#sel-modelos').innerHTML = (mod.data || []).map((m) => `<option value="${esc(m.codigo)}">${esc(m.codigo)} · ${esc(m.nombre)}</option>`).join('');
    $('[name=ejercicio]', $('#f-obligacion')).value = new Date().getFullYear();
    $('#l-certificados').innerHTML = (cer.data || []).map((c) => { const d = diasHasta(c.fecha_caducidad);
      return `<li><div><strong>${esc(c.titular)}</strong><div class="meta">${esc(c.tipo || '')} · ${esc(c.emisor || '')}</div></div>
      <span class="etiqueta ${d <= 60 ? 'aviso' : 'activo'}">Caduca ${fechaES(c.fecha_caducidad)}${d < 0 ? ' (caducado)' : ''}</span></li>`; }).join('') || '<li>Sin certificado registrado.</li>';
    $('[name=titular]', $('#f-certificado')).value = actual.razon_social;
    $('#l-notas').innerHTML = (not.data || []).map((n) => `<li style="display:block"><div style="white-space:pre-wrap">${esc(n.texto)}</div><div class="meta">${new Date(n.creado_en).toLocaleString('es-ES')}</div></li>`).join('') || '<li>Sin notas.</li>';
  }

  // ---------------------------------------------------------------------------
  // FECHAS IMPORTANTES: todo lo que vence en la ficha + recordatorios propios
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // REVISIÓN AUTOMÁTICA DE LA FICHA: lo que hay que actualizar o renovar aunque
  // nadie haya puesto una fecha (datos que faltan, revisión anual, certificado,
  // libros y cuentas de las sociedades). Lo usan «Fechas importantes» y «Alertas».
  // ---------------------------------------------------------------------------
  const SOCIEDADES = ['sl', 'slu'];
  function datosQueFaltan(c) {
    const f = [];
    if (!c.nif) f.push('NIF');
    if (!c.email) f.push('email');
    if (!c.telefono) f.push('teléfono');
    if (!c.direccion) f.push('dirección');
    if (!c.comunidad_autonoma) f.push('comunidad autónoma');
    if (!c.regimen_iva) f.push('régimen de IVA');
    if (!c.epigrafe_iae && !c.cnae) f.push('actividad (IAE o CNAE)');
    if (c.forma_juridica === 'autonomo' && !c.fecha_nacimiento) f.push('fecha de nacimiento');
    return f;
  }
  /** Avisos que salen solos de la ficha. tra = trámites del cliente [{ aviso, fecha }]. */
  function avisosFicha(c, tieneCert, tra) {
    if (!c || c.estado === 'baja') return [];
    const hechos = new Set(tra.filter((t) => t.aviso).map((t) => t.aviso));
    const items = [];
    const faltan = datosQueFaltan(c);
    if (faltan.length) items.push({ tipo: 'Datos de la ficha', clase: 'datos', titulo: 'Faltan datos: ' + faltan.join(', '),
      detalle: 'Complétalos en «Datos»: hacen falta para sus impuestos y para avisarle.', fecha: hoy(), sinPlazo: true,
      clave: 'datos:' + faltan.join(','), tituloHecho: 'Datos de la ficha revisados' });
    // Revisión anual: 12 meses desde la última vez que se tocó la ficha o se marcó revisada
    const revisadas = tra.filter((t) => (t.aviso || '').startsWith('revision_datos:')).map((t) => String(t.fecha || '').slice(0, 10));
    const ultima = [String(c.actualizado_en || c.fecha_alta || hoy()).slice(0, 10), ...revisadas].sort().pop();
    const toca = masMeses(ultima, 12);
    items.push({ tipo: 'Revisión anual', clase: 'datos', titulo: 'Confirmar que sus datos siguen al día', fecha: toca,
      detalle: `Última revisión: ${fechaES(ultima)}. Dirección, cuenta bancaria, actividad, régimen de IVA, trabajadores y representantes.`,
      clave: 'revision_datos:' + toca, tituloHecho: 'Revisión anual de datos hecha' });
    if (!tieneCert) items.push({ tipo: 'Sin certificado', clase: 'cert', titulo: 'No hay certificado digital registrado',
      detalle: 'Añádelo en «Fechas importantes» con su fecha de caducidad para que te avise antes de que caduque, o márcalo como gestionado si no tiene.', fecha: hoy(), sinPlazo: true,
      clave: 'sin_certificado', tituloHecho: 'Certificado digital comprobado' });
    if (SOCIEDADES.includes(c.forma_juridica)) {
      // Plazos legales si el ejercicio cierra el 31 de diciembre. Se enseña el más próximo aún no gestionado.
      const anual = (mesDia, prefijo, tipoTitulo, detalle, tituloHecho) => {
        const y = Number(hoy().slice(0, 4));
        for (const a of [y - 1, y, y + 1]) {
          const fecha = `${a}-${mesDia}`, clave = `${prefijo}:${a - 1}`;
          if (hechos.has(clave) || diasHasta(fecha) < -60) continue;
          items.push({ tipo: 'Mercantil', clase: 'mercantil', titulo: tipoTitulo(a - 1), detalle, fecha, clave, tituloHecho: tituloHecho(a - 1) });
          return;
        }
      };
      anual('04-30', 'libros', (e) => `Legalizar los libros oficiales del ejercicio ${e}`,
        'En el Registro Mercantil, por vía telemática, dentro de los 4 meses siguientes al cierre (art. 18 de la Ley 14/2013).',
        (e) => `Libros del ejercicio ${e} legalizados`);
      anual('07-30', 'cuentas', (e) => `Depositar las cuentas anuales del ejercicio ${e}`,
        'La junta las aprueba en los 6 meses siguientes al cierre y se depositan en el mes siguiente (arts. 164 y 279 de la Ley de Sociedades de Capital).',
        (e) => `Cuentas anuales del ejercicio ${e} depositadas`);
    }
    return items;
  }

  let fechas = [];
  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function pintarFechas(cer, obl, tar, rec, tra) {
    const atendidos = new Set(tra.filter((t) => t.aviso).map((t) => t.aviso));
    const items = [];
    cer.forEach((c) => items.push({ tipo: 'Certificado digital', clase: 'cert', titulo: c.titular, detalle: [c.tipo, c.emisor].filter(Boolean).join(' · '), fecha: c.fecha_caducidad,
      clave: 'certificado:' + c.fecha_caducidad, hecho: atendidos.has('certificado:' + c.fecha_caducidad) }));
    if (actual.fin_tarifa_plana) items.push({ tipo: 'Tarifa plana', clase: 'tarifa', titulo: 'Fin de la cuota reducida de autónomos', detalle: 'Si se renueva, cambia la fecha en «Datos».',
      fecha: actual.fin_tarifa_plana, clave: 'tarifa_plana:' + actual.fin_tarifa_plana, hecho: atendidos.has('tarifa_plana:' + actual.fin_tarifa_plana) });
    obl.filter((o) => o.estado === 'pendiente' || (o.estado === 'presentada' && diasHasta(o.fecha_limite) >= -30)).forEach((o) => items.push({ tipo: 'Impuesto', clase: 'impuesto',
      titulo: `Modelo ${o.modelo} · ${o.periodo} ${o.ejercicio}`, detalle: 'Plazo de presentación', fecha: o.fecha_limite, obligacion: o, hecho: o.estado === 'presentada' }));
    // Tareas antiguas (la pestaña «Tareas» ya no existe): las que no tienen fecha salen como «para revisar»
    tar.filter((t) => t.fecha || !t.hecha).forEach((t) => items.push({ tipo: 'Tarea', clase: 'tarea', titulo: t.accion,
      detalle: [t.fecha ? '' : 'Sin fecha', t.prioridad ? 'Prioridad ' + t.prioridad : ''].filter(Boolean).join(' · '), fecha: t.fecha || hoy(), sinPlazo: !t.fecha, tarea: t, hecho: t.hecha }));
    avisosFicha(actual, cer.length > 0, tra).forEach((f) => items.push({ ...f, hecho: atendidos.has(f.clave) }));
    (rec || []).forEach((r) => items.push({ tipo: 'Recordatorio', clase: 'recordatorio', titulo: r.titulo, detalle: [r.notas, `aviso ${r.aviso_dias} días antes`].filter(Boolean).join(' · '),
      fecha: r.fecha, recordatorio: r, hecho: r.hecho }));
    items.forEach((f) => { f.dias = diasHasta(f.fecha); });
    const pendientes = items.filter((f) => !f.hecho).sort((a, b) => a.dias - b.dias);
    const hechas = items.filter((f) => f.hecho).sort((a, b) => b.dias - a.dias);
    fechas = [...pendientes, ...hechas];
    const n = (fn) => pendientes.filter(fn).length;
    const res = [['vencida', 'Vencidas', n((f) => f.dias < 0)], ['urgente', 'En 15 días', n((f) => f.dias >= 0 && f.dias <= 15)],
      ['pronto', 'En 16 a 90 días', n((f) => f.dias > 15 && f.dias <= 90)], ['hecho', 'Gestionadas', hechas.length]];
    $('#fechas-resumen').innerHTML = res.map(([c, t, v]) => `<div class="fr fr-${c}"><b>${v}</b><span>${t}</span></div>`).join('');
    const fila = (f) => {
      const i = fechas.indexOf(f), [a, m, d] = f.fecha.split('-');
      const estado = f.hecho ? 'hecho' : f.dias < 0 ? 'vencida' : f.dias <= 15 ? 'urgente' : f.dias <= 90 ? 'pronto' : 'ok';
      const cuenta = f.hecho ? 'Gestionado' : f.sinPlazo ? 'Revisar' : f.dias < 0 ? `Venció hace ${-f.dias} días` : f.dias === 0 ? 'Vence hoy' : `Faltan ${f.dias} días`;
      const lleno = f.hecho ? 100 : Math.max(4, Math.min(100, 100 - (f.dias / 90) * 100));
      return `<li class="fecha-item f-${estado}"><div class="fecha-dia"><b>${Number(d)}</b><span>${MESES_CORTOS[Number(m) - 1]}</span><small>${a}</small></div>
        <div class="fecha-cuerpo"><div><span class="etiqueta fecha-tipo t-${f.clase}">${esc(f.tipo)}</span> <strong>${esc(f.titulo)}</strong></div>
        ${f.detalle ? `<div class="meta">${esc(f.detalle)}</div>` : ''}<div class="fecha-barra"><span style="width:${lleno.toFixed(0)}%"></span></div></div>
        <div class="fecha-cuenta">${cuenta}</div>
        <div class="fecha-acciones"><label class="gestionado"><input type="checkbox" data-fecha="${i}" ${f.hecho ? 'checked' : ''}><span>Gestionado</span></label>
        ${f.recordatorio ? `<button class="btn btn-mini" type="button" data-borrar-rec="${i}" aria-label="Borrar recordatorio">Borrar</button>` : ''}</div></li>`;
    };
    $('#l-fechas').innerHTML = pendientes.map(fila).join('') || '<li class="fecha-vacia">No hay nada pendiente para este cliente. Añade un recordatorio abajo si quieres que te avise de algo.</li>';
    $('#fechas-hechas').classList.toggle('oculto', !hechas.length);
    $('#fechas-hechas summary').textContent = `Ya gestionadas (${hechas.length})`;
    $('#l-fechas-hechas').innerHTML = hechas.map(fila).join('');
    if (rec === null) $('#l-fechas').insertAdjacentHTML('beforeend', '<li class="fecha-vacia">No se pudieron cargar los recordatorios. Recarga la página en un momento.</li>');
  }

  $('#p-certificados').addEventListener('change', async (ev) => {
    const cb = ev.target.closest('[data-fecha]'); if (!cb) return;
    const f = fechas[Number(cb.dataset.fecha)], si = cb.checked;
    cb.disabled = true;
    let r;
    if (f.recordatorio) r = sb.from('recordatorios').update({ hecho: si, hecho_en: si ? hoy() : null }).eq('id', f.recordatorio.id);
    else if (f.tarea) r = sb.from('tareas').update({ hecha: si }).eq('id', f.tarea.id);
    else if (f.obligacion) r = sb.from('obligaciones').update(si ? { estado: 'presentada', fecha_presentacion: f.obligacion.fecha_presentacion || hoy() } : { estado: 'pendiente' }).eq('id', f.obligacion.id);
    else r = si ? sb.from('tramites').insert({ cliente_id: actual.id, tipo: f.clase === 'tarifa' ? 'seguridad_social' : 'otro', titulo: f.tituloHecho || TITULO_HECHO[f.tipo], fecha: hoy(), visible_cliente: false, aviso: f.clave })
      : sb.from('tramites').delete().eq('cliente_id', actual.id).eq('aviso', f.clave);
    const ok = !si ? 'Vuelve a estar pendiente.' : f.clase === 'cert' ? 'Hecho. Añade abajo el certificado nuevo con su fecha de caducidad.' : f.clase === 'tarifa' ? 'Hecho. Si se ha renovado, cambia la fecha de fin en «Datos».' : 'Marcado como gestionado.';
    guardarYRecargar(r, ok);
  });
  $('#p-certificados').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-borrar-rec]'); if (!b) return;
    guardarYRecargar(sb.from('recordatorios').delete().eq('id', fechas[Number(b.dataset.borrarRec)].recordatorio.id), 'Recordatorio borrado.');
  });
  $('#f-recordatorio').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = valores(ev.target);
    guardarYRecargar(sb.from('recordatorios').insert({ ...v, aviso_dias: Number(v.aviso_dias) || 30, cliente_id: actual.id }), 'Recordatorio guardado. Te avisará en Alertas.');
    ev.target.reset();
  });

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
    const p = ev.target.dataset.principalAct;
    if (p) {
      (async () => {
        const a = await sb.from('actividades').update({ principal: false }).eq('cliente_id', actual.id).neq('id', p);
        if (a.error) return aviso('#app-msg', 'ko', errorTexto(a.error));
        guardarYRecargar(sb.from('actividades').update({ principal: true }).eq('id', p), 'Actividad principal cambiada.');
      })();
      return;
    }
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
    if (ev.target.dataset.oblFecha) {
      const f = ev.target.value || null;
      guardarYRecargar(sb.from('obligaciones').update(f ? { fecha_presentacion: f, estado: 'presentada' } : { fecha_presentacion: null }).eq('id', ev.target.dataset.oblFecha));
    }
    if (ev.target.dataset.oblEmail) guardarYRecargar(sb.from('obligaciones').update({ enviado_por_email: ev.target.checked }).eq('id', ev.target.dataset.oblEmail));
  });

  $('#t-obligaciones').addEventListener('click', async (ev) => {
    const id = ev.target.dataset.oblPdf;
    if (!id) return;
    const o = obligaciones.find((x) => x.id === id);
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(o.justificante_path, 60);
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    window.open(data.signedUrl, '_blank', 'noopener');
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
  // NOTICIAS (bandeja) y MOTOR AUTOMÁTICO (Fase 6)
  // ===========================================================================
  const CATEGORIA = { fiscal: 'fiscal', contable: 'contable', financiera: 'financiera', ayudas: 'ayudas', laboral: 'laboral' };
  async function cargarNoticias() {
    cargarMotor();
    const r = await sb.from('noticias').select('*').order('creada_en', { ascending: false }).limit(100);
    if (r.error) return aviso('#app-msg', 'ko', errorTexto(r.error));
    $('#l-noticias').innerHTML = r.data.map((n) => `<li><div data-auto-caja><span class="etiqueta ${n.estado === 'publicada' ? 'activo' : 'borrador'}">${esc(n.estado)}</span>
      <strong data-auto>${esc(n.titulo)}</strong> <span class="etiqueta">${esc(CATEGORIA[n.categoria] || n.categoria)}</span>${n.origen === 'motor' ? ' <span class="etiqueta">automática</span>' : ''}
      <div class="meta" data-auto>${esc(n.resumen)}</div>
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
    if (u === '€') return Number(v).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
    if (u === 'días') return Math.round(v) + ' días';
    return Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  };
  const fmtVar = (v, u) => (v == null ? '' : (v > 0 ? '+' : '') + (u === '%' ? (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' pt' : fmt(v, u)));
  const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
  const desdeFila = Ratios.desdeEstado;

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

  function pintarAnalisis(destino, { agregados: g, cuadre, sin_clasificar = [], avisos = [], tiene_balance, dias, iva, anterior, titulo, cuentas, importacion_id }) {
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
    const diag = Diagnostico.diagnosticar(g, ratios);
    html += `<div class="diag-resumenes">${window.Graficos ? `<section class="diag diag-salud">${Graficos.salud(ratios)}</section>` : ''}${Diagnostico.htmlResumen(diag.pyg)}${tiene_balance ? Diagnostico.htmlResumen(diag.balance) : ''}</div>`;
    html += '<div class="desglose-hueco"></div>';
    const ev = Object.fromEntries(diag.bloques.flatMap((b) => b.indicadores).map((e) => [e.clave, e]));
    html += `<div class="tabla-scroll"><table class="ratios"><thead><tr><th></th><th>Indicador</th><th class="num">Valor</th>${anterior ? '<th class="num">Anterior</th><th class="num">Variación</th>' : ''}</tr></thead><tbody>` +
      ratios.map((x, i) => (i === 0 || ratios[i - 1].grupo !== x.grupo ? `<tr class="grupo"><td colspan="${anterior ? 5 : 3}">${esc(x.grupo)}</td></tr>` : '') +
        `<tr><td>${sem(x.semaforo)}</td><td><details><summary>${esc(x.nombre)}</summary>
        <div class="meta">${esc(x.explicacion)}</div><div class="meta"><strong>Fórmula:</strong> ${esc(x.formula)}</div>
        ${ev[x.clave] ? `<div class="meta"><strong>${esc(ev[x.clave].frase)}</strong>${ev[x.clave].nota ? ' ' + esc(ev[x.clave].nota) : ''}</div>` : ''}
        ${ev[x.clave] && ev[x.clave].acciones.length ? `<div class="meta"><strong>Cómo mejorarlo:</strong> ${ev[x.clave].acciones.map(esc).join(' ')}</div>` : ''}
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
    rellenarDesglose($(destino + ' .desglose-hueco'), { cuentas, importacion_id, ventas: g.importe_neto_cifra_negocios, anterior })
      .catch((e) => console.warn('desglose', e));
    return ratios;
  }

  // Ventas por producto y gastos por partida (cuentas 6 y 7 guardadas en saldos_cuentas)
  const cuentasDe = async (importacionId) => {
    if (!importacionId) return null;
    const { data, error } = await sb.from('saldos_cuentas').select('cuenta, descripcion, saldo').eq('importacion_id', importacionId);
    if (error) throw error;
    return data;
  };
  async function rellenarDesglose(hueco, { cuentas, importacion_id, ventas, anterior }) {
    if (!hueco) return;
    const [act, ant] = await Promise.all([cuentas ? Promise.resolve(cuentas) : cuentasDe(importacion_id), anterior ? cuentasDe(anterior.fila.importacion_id) : null]);
    if (!act || !act.length) return;
    hueco.innerHTML = '<h3 class="sub">Ventas y gastos</h3>' + Desglose.html(act, ventas, ant, anterior && anterior.agregados.importe_neto_cifra_negocios);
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
        dias: diasEntre(desde, hasta), iva: ivaElegido(), anterior, cuentas: leido.cuentas, titulo: `Vista previa · ${$('#fi-periodo').value} (sin guardar)` });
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
        importacion_id: p.importacion_id, titulo: `Periodo ${p.periodo}` });
      $('#fi-detalle').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const id = d.publicarEf || d.retirarEf;
    if (!id) return;
    const { error } = await sb.from('estados_financieros').update({ estado: d.publicarEf ? 'publicada' : 'borrador' }).eq('id', id);
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    aviso('#app-msg', 'ok', d.publicarEf ? 'Aprobado. El cliente ya lo ve en su portal.' : 'Retirado: vuelve a ser borrador.');
    cargarFinanzas();
  });

  // ---------------------------------------------------------------------------
  // Libro mayor mes a mes: se lee en el navegador y solo se guarda el total por cuenta y mes.
  // ---------------------------------------------------------------------------
  let mayorLeido = null;     // filas resumidas pendientes de guardar
  let mayorGuardado = [];    // filas de mayor_mensual del cliente abierto

  async function cargarMayor() {
    mayorLeido = null;
    $('#my-archivos').value = '';
    aviso('#my-resultado', '', '');
    $('#my-acciones').classList.add('oculto');
    const r = await sb.from('mayor_mensual').select('ejercicio, mes, cuenta, nombre, debe, haber, estado').eq('cliente_id', actual.id);
    if (r.error) {
      $('#my-guardado-caja').classList.add('oculto');
      return aviso('#my-guardado', 'info', /mayor_mensual/.test(r.error.message) ? 'No se pudo guardar el libro mayor. Inténtalo de nuevo en un momento.' : errorTexto(r.error));
    }
    mayorGuardado = r.data || [];
    const ejs = Mayor.ejercicios(mayorGuardado);
    $('#my-guardado-caja').classList.toggle('oculto', !ejs.length);
    const elegido = Number($('#my-ejercicio').value) || ejs[0];
    $('#my-ejercicio').innerHTML = ejs.map((e) => `<option${e === elegido ? ' selected' : ''}>${e}</option>`).join('');
    pintarMayorGuardado();
  }

  function pintarMayorGuardado() {
    const ej = Number($('#my-ejercicio').value);
    if (!ej) { $('#my-guardado').innerHTML = ''; $('#my-botones').innerHTML = ''; return; }
    const delAno = mayorGuardado.filter((f) => f.ejercicio === ej);
    const publicado = delAno.length && delAno.every((f) => f.estado === 'publicada');
    $('#my-botones').innerHTML = `<span class="etiqueta ${publicado ? 'activo' : 'borrador'}">${publicado ? 'publicado' : 'borrador'}</span>` +
      (publicado ? '<button class="btn" data-mayor="borrador">Retirar</button>' : '<button class="btn btn-oro" data-mayor="publicada">Aprobar para el cliente</button>') +
      '<button class="btn" data-mayor="borrar">Borrar este ejercicio</button>';
    $('#my-guardado').innerHTML = Mayor.html(mayorGuardado, ej);
  }
  $('#my-ejercicio').addEventListener('change', pintarMayorGuardado);

  $('#my-archivos').addEventListener('change', async (ev) => {
    mayorLeido = null;
    $('#my-acciones').classList.add('oculto');
    const archivos = [...ev.target.files];
    if (!archivos.length) return aviso('#my-resultado', '', '');
    try {
      const movs = [], notas = [];
      for (const a of archivos) {
        const lecturas = (await hojas(a)).map(Mayor.leerMayor).sort((x, y) => y.movimientos.length - x.movimientos.length);
        const l = lecturas[0];
        if (!l || !l.movimientos.length) { notas.push(`${a.name}: ${(l && l.avisos[0]) || 'sin apuntes'}`); continue; }
        const g6 = l.cuentas.filter((c) => c.cuenta[0] === '6').length, g7 = l.cuentas.length - g6;
        notas.push(`${a.name}: ${l.movimientos.length} apuntes de ${g7 ? g7 + ' cuentas de ingresos' : ''}${g6 && g7 ? ' y ' : ''}${g6 ? g6 + ' cuentas de gastos' : ''}, del ${fechaES(l.desde)} al ${fechaES(l.hasta)}.${l.avisos.length ? ' ' + l.avisos.join(' ') : ''}`);
        movs.push(...l.movimientos);
      }
      if (!movs.length) return aviso('#my-resultado', 'ko', 'No he encontrado apuntes. ' + notas.join(' '));
      const filas = Mayor.resumirPorMes(movs);
      const ejs = Mayor.ejercicios(filas);
      mayorLeido = filas;
      // Para comparar con el año anterior en la vista previa, se suman las filas ya guardadas de otros ejercicios.
      const conGuardado = [...filas, ...mayorGuardado.filter((f) => !ejs.includes(f.ejercicio))];
      $('#my-resultado').innerHTML = `<div class="mensaje info">${notas.map(esc).join('<br>')}</div>` +
        ejs.map((e) => `<h4>Vista previa · ${e} (sin guardar)</h4>` + Mayor.html(conGuardado, e)).join('');
      $('#my-acciones').classList.remove('oculto');
    } catch (e) { aviso('#my-resultado', 'ko', 'No he podido leer el libro mayor: ' + errorTexto(e)); }
  });

  $('#my-guardar').addEventListener('click', async (ev) => {
    if (!mayorLeido) return;
    const b = ev.target; b.disabled = true;
    try {
      // Sustituye las cuentas subidas de esos ejercicios (si subes solo gastos, los ingresos guardados se quedan).
      for (const ej of Mayor.ejercicios(mayorLeido)) {
        const cuentas = [...new Set(mayorLeido.filter((f) => f.ejercicio === ej).map((f) => f.cuenta))];
        for (let i = 0; i < cuentas.length; i += 200) {
          const { error } = await sb.from('mayor_mensual').delete().eq('cliente_id', actual.id).eq('ejercicio', ej).in('cuenta', cuentas.slice(i, i + 200));
          if (error) throw error;
        }
      }
      const filas = mayorLeido.map((f) => ({ ...f, cliente_id: actual.id, estado: 'borrador' }));
      for (let i = 0; i < filas.length; i += 500) {
        const { error } = await sb.from('mayor_mensual').insert(filas.slice(i, i + 500));
        if (error) throw error;
      }
      aviso('#app-msg', 'ok', 'Libro mayor guardado como borrador. El cliente no verá las gráficas hasta que pulses «Aprobar para el cliente».');
      $('#my-ejercicio').value = '';
      await cargarMayor();
    } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
    b.disabled = false;
  });

  $('#my-botones').addEventListener('click', async (ev) => {
    const accion = ev.target.dataset.mayor, ej = Number($('#my-ejercicio').value);
    if (!accion || !ej) return;
    const q = sb.from('mayor_mensual');
    const { error } = accion === 'borrar'
      ? await q.delete().eq('cliente_id', actual.id).eq('ejercicio', ej)
      : await q.update({ estado: accion }).eq('cliente_id', actual.id).eq('ejercicio', ej);
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    aviso('#app-msg', 'ok', accion === 'publicada' ? `Aprobado: el cliente ya ve sus gráficas de ${ej}.` : accion === 'borrar' ? `Borrado el libro mayor de ${ej}.` : 'Retirado: vuelve a ser borrador.');
    if (accion === 'borrar') $('#my-ejercicio').value = '';
    cargarMayor();
  });

  async function cargarMotor() {
    const [aj, fu, ej, pend] = await Promise.all([
      sb.from('ajustes_motor').select('*').eq('id', 1).maybeSingle(),
      sb.from('fuentes').select('*').not('tipo', 'is', null).order('id'),
      sb.from('ejecuciones_motor').select('*').order('iniciada_en', { ascending: false }).limit(6),
      sb.from('propuestas').select('id', { count: 'exact', head: true }).eq('estado', 'borrador')
    ]);
    if (aj.error || !aj.data) {
      $('#f-motor').classList.add('oculto');
      return aviso('#motor-msg', 'ko', 'No se pudo cargar el motor de noticias. Recarga la página en un momento.');
    }
    if ($('#f-motor').classList.contains('oculto')) { $('#f-motor').classList.remove('oculto'); aviso('#motor-msg', '', ''); }
    const f = $('#f-motor').elements;
    ['publicar_noticias', 'usar_ia', 'crear_propuestas', 'publicar_propuestas'].forEach((k) => { f[k].checked = Boolean(aj.data[k]); });
    $('#b-aprobar-todas').textContent = `Aprobar todas las estrategias pendientes (${pend.count || 0})`;
    $('#b-aprobar-todas').disabled = !pend.count;
    $('#l-fuentes').innerHTML = (fu.data || []).map((x) => `<li><div><strong>${esc(x.nombre)}</strong>
      <div class="meta">${x.ultimo_error ? `<span style="color:var(--ko)">Error: ${esc(x.ultimo_error)}</span>` : x.ultima_revision ? 'Leída ' + fechaHora(x.ultima_revision) : 'Todavía sin leer'}
      · <a href="${esc(x.url)}" target="_blank" rel="noopener">origen</a>${x.comunidad ? ` · solo se lee si tienes clientes en ${esc(x.comunidad)}` : ''}</div></div></li>`).join('') || '<li>Sin fuentes.</li>';
    $('#l-ejecuciones').innerHTML = (ej.data || []).map((x) => `<li><div><strong>${fechaHora(x.iniciada_en)}</strong> · ${x.modo === 'manual' ? 'a mano' : 'programada'}
      <div class="meta">${x.finalizada_en ? `${x.novedades_nuevas || 0} publicaciones nuevas · ${x.revisadas || 0} revisadas · ${x.noticias_publicadas || 0} noticias · ${x.propuestas_creadas || 0} estrategias` : 'en curso o interrumpida'}
      ${(x.errores || []).map((e) => `<br><span style="color:var(--ko)">${esc(e.fuente)}: ${esc(e.error)}</span>`).join('')}</div></div></li>`).join('') || '<li>Todavía no se ha ejecutado.</li>';
  }

  $('#f-motor').addEventListener('change', async (ev) => {
    const cambio = { [ev.target.name]: ev.target.checked, actualizado_en: new Date().toISOString() };
    const { error } = await sb.from('ajustes_motor').update(cambio).eq('id', 1);
    if (error) { ev.target.checked = !ev.target.checked; return aviso('#motor-msg', 'ko', errorTexto(error)); }
    aviso('#motor-msg', 'ok', ev.target.name === 'usar_ia' && ev.target.checked
      ? 'En Cloudflare el motor funciona siempre en modo gratuito (sin IA): esta casilla no cambia nada por ahora.'
      : 'Guardado. Se aplica a partir de la próxima búsqueda.');
  });

  $('#b-motor-ahora').addEventListener('click', async (ev) => {
    ev.target.disabled = true;
    aviso('#motor-msg', 'ok', 'Buscando en el BOE y en la Agencia Tributaria… puede tardar uno o dos minutos.');
    try {
      // El servidor hace un paso por llamada (leer una fuente o clasificar una tanda): se repite hasta acabar.
      let r = { hecho: false };
      for (let i = 0; i < 60 && !r.hecho; i++) {
        r = await llamarFuncion('motor-noticias', { modo: 'manual' });
        if (!r.hecho) aviso('#motor-msg', 'ok', `Buscando… ${r.nuevas} publicaciones nuevas y ${r.noticias} noticias por ahora.`);
      }
      aviso('#motor-msg', r.errores && r.errores.length ? 'ko' : 'ok', `${r.nuevas} publicaciones nuevas, ${r.noticias} noticias y ${r.propuestas} estrategias.`
        + (r.errores && r.errores.length ? ' Avisos: ' + r.errores.map((e) => `${e.fuente}: ${e.error}`).join(' · ') : ''));
    } catch (e) { aviso('#motor-msg', 'ko', e.message); }
    ev.target.disabled = false;
    cargarNoticias();
  });

  async function aprobarPendientes(clienteId) {
    let q = sb.from('propuestas').update({ estado: 'aprobada', aprobada_por: miId, aprobada_en: new Date().toISOString() }).eq('estado', 'borrador');
    if (clienteId) q = q.eq('cliente_id', clienteId);
    const { data, error } = await q.select('id');
    if (error) throw error;
    return (data || []).length;
  }

  $('#b-aprobar-todas').addEventListener('click', async () => {
    if (!window.confirm('Se publicarán en el portal todas las estrategias pendientes de todos los clientes. ¿Seguimos?')) return;
    try { aviso('#motor-msg', 'ok', `${await aprobarPendientes()} estrategias aprobadas. Puedes retirarlas desde la ficha de cada cliente.`); } catch (e) { aviso('#motor-msg', 'ko', errorTexto(e)); }
    cargarMotor();
  });

  // ===========================================================================
  // FISCALIDAD DEL CLIENTE: propuestas (borrador → aprobada) y noticias que le aplican
  // ===========================================================================
  const ESTADO_PROP = { borrador: ['borrador', 'borrador · el cliente no la ve'], aprobada: ['activo', 'aprobada · la ve el cliente'], rechazada: ['baja', 'descartada'], caducada: ['', 'caducada'] };
  let noticiasCli = [];
  function noticiaAplica(n, c, cnaes) {
    return (!n.solo_con_empleados || Number(c.num_trabajadores) > 0)
      && (!n.formas_juridicas || n.formas_juridicas.includes(c.forma_juridica))
      && (!n.comunidades || n.comunidades.includes(c.comunidad_autonoma))
      && (!n.cnaes || window.Sectores.cnaeEncaja(n.cnaes, cnaes));
  }
  async function cargarFiscalidad() {
    if (!actual) return;
    const [pro, not, act] = await Promise.all([
      sb.from('propuestas').select('*').eq('cliente_id', actual.id).order('creada_en', { ascending: false }),
      sb.from('noticias').select('*').order('creada_en', { ascending: false }).limit(200),
      sb.from('actividades').select('cnae, fecha_baja').eq('cliente_id', actual.id)
    ]);
    if (pro.error || not.error) throw pro.error || not.error;
    $('#l-propuestas-cli').innerHTML = (pro.data || []).map((p) => {
      const [cls, txt] = ESTADO_PROP[p.estado] || ['', p.estado];
      return `<li><div data-auto-caja><span class="etiqueta ${cls}">${txt}</span>${p.origen === 'motor' ? ' <span class="etiqueta">automática · orientativa</span>' : ''} <strong data-auto>${esc(p.titulo)}</strong>${p.ahorro_estimado != null ? ` · ahorro ${fmt(Number(p.ahorro_estimado), '€')}` : ''}
        <div class="meta" data-auto>${esc(p.texto_cliente || p.motivo)}</div>
        <div class="meta">Confianza ${esc(p.nivel_confianza)}${p.plazo ? ' · plazo ' + fechaES(p.plazo) : ''} · <a href="${esc(p.fuente_url)}" target="_blank" rel="noopener">fuente</a> (${fechaES(p.fuente_fecha)})</div></div>
        <div class="fila-botones">${p.estado === 'aprobada' ? `<button class="btn" data-prop-retirar="${esc(p.id)}">Retirar</button>`
          : p.estado === 'borrador' ? `<button class="btn btn-oro" data-prop-aprobar="${esc(p.id)}">Aprobar para el cliente</button><button class="btn btn-peligro" data-prop-descartar="${esc(p.id)}">Descartar</button>`
            : `<button class="btn" data-prop-retirar="${esc(p.id)}">Volver a borrador</button>`}</div></li>`;
    }).join('') || '<li>Todavía no hay propuestas para este cliente.</li>';
    $('#b-aprobar-todas-cli').classList.toggle('oculto', (pro.data || []).filter((p) => p.estado === 'borrador').length < 2);

    const cnaes = [actual.cnae, ...(act.data || []).filter((a) => !a.fecha_baja).map((a) => a.cnae)].filter(Boolean);
    noticiasCli = (not.data || []).filter((n) => noticiaAplica(n, actual, cnaes));
    $('#l-noticias-cli').innerHTML = noticiasCli.map((n) => `<li><div data-auto-caja><span class="etiqueta ${n.estado === 'publicada' ? 'activo' : 'borrador'}">${n.estado === 'publicada' ? 'la ve el cliente' : 'borrador'}</span>
      <strong data-auto>${esc(n.titulo)}</strong> <span class="etiqueta">${esc(CATEGORIA[n.categoria] || n.categoria)}</span><div class="meta" data-auto>${esc(n.resumen)}</div>
      <div class="meta">${n.fuente_url ? `<a href="${esc(n.fuente_url)}" target="_blank" rel="noopener">Fuente oficial</a>` : 'Sin fuente'}${n.fuente_fecha ? ' · ' + fechaES(n.fuente_fecha) : ''}</div></div>
      <div class="fila-botones"><button class="btn" data-prop-desde="${esc(n.id)}">Crear propuesta</button></div></li>`).join('')
      || '<li>No hay noticias dirigidas a este cliente. Puedes añadirlas en «Noticias».</li>';
  }

  $('#p-impuestos').addEventListener('click', async (ev) => {
    const d = ev.target.dataset;
    if (d.propDesde) {
      const n = noticiasCli.find((x) => x.id === d.propDesde);
      const f = $('#f-propuesta').elements;
      f.titulo.value = n.titulo; f.texto_cliente.value = n.resumen; f.motivo.value = '';
      f.fuente_url.value = n.fuente_url || ''; f.fuente_fecha.value = n.fuente_fecha || '';
      $('#d-propuesta').open = true;
      f.motivo.focus();
      return;
    }
    if (d.propTodas) {
      try { aviso('#app-msg', 'ok', `${await aprobarPendientes(actual.id)} propuestas aprobadas: el cliente ya las ve.`); } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
      return cargarFiscalidad();
    }
    const id = d.propAprobar || d.propRetirar || d.propDescartar;
    if (!id) return;
    const cambio = d.propAprobar ? { estado: 'aprobada', aprobada_por: miId, aprobada_en: new Date().toISOString() }
      : d.propDescartar ? { estado: 'rechazada' } : { estado: 'borrador', aprobada_por: null, aprobada_en: null };
    const { error } = await sb.from('propuestas').update(cambio).eq('id', id);
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    aviso('#app-msg', 'ok', d.propAprobar ? 'Propuesta aprobada: el cliente ya la ve en su portal.' : d.propDescartar ? 'Propuesta descartada.' : 'Propuesta retirada: vuelve a ser borrador.');
    cargarFiscalidad();
  });

  $('#f-propuesta').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target.elements;
    const fila = {
      cliente_id: actual.id, titulo: f.titulo.value.trim(), texto_cliente: f.texto_cliente.value.trim(), motivo: f.motivo.value.trim(),
      ahorro_estimado: f.ahorro_estimado.value === '' ? null : Number(f.ahorro_estimado.value), plazo: f.plazo.value || null,
      requisitos: f.requisitos.value.trim() || null, fuente_url: f.fuente_url.value.trim(), fuente_fecha: f.fuente_fecha.value, nivel_confianza: f.nivel_confianza.value
    };
    const { error } = await sb.from('propuestas').insert(fila);
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    ev.target.reset();
    $('#d-propuesta').open = false;
    aviso('#app-msg', 'ok', 'Propuesta guardada como borrador. El cliente no la verá hasta que la apruebes.');
    cargarFiscalidad();
  });


  // ===========================================================================
  // IMPUESTOS (Fase 7): declaraciones presentadas y análisis
  // ===========================================================================
  let declaraciones = [];
  const fd = $('#f-declaracion');
  fd.elements.modelo.innerHTML = Object.entries(Impuestos.MODELOS).map(([k, m]) => `<option value="${k}">${k === 'otro' ? '' : k + ' · '}${esc(m.nombre)}</option>`).join('');
  fd.elements.periodo.innerHTML = Impuestos.PERIODOS.map((x) => `<option value="${x}">${x === '0A' ? '0A (anual)' : /P$/.test(x) ? x + ' (pago fraccionado)' : /T$/.test(x) ? x + ' (trimestre)' : 'mes ' + x}</option>`).join('');
  fd.elements.tipo_resultado.innerHTML = Object.entries(Impuestos.RESULTADOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
  const etiquetasModelo = () => {
    const m = Impuestos.MODELOS[fd.elements.modelo.value] || {};
    $('#l-base').textContent = (m.base || 'Base imponible') + ' (€)';
    $('#l-cuota').textContent = (m.cuota || 'Cuota') + ' (€)';
    if (m.anual || m.informativo) fd.elements.periodo.value = '0A';
    if (m.sinResultado) { fd.elements.tipo_resultado.value = 'cero'; fd.elements.importe.value = ''; }
  };
  fd.elements.modelo.addEventListener('change', etiquetasModelo);

  // Lectura del PDF en el navegador (pdf.js, sin IA ni servidores): solo se extrae texto.
  async function textoPdf(archivo) {
    const pdfjs = window.pdfjsLib;
    if (!pdfjs) throw new Error('No se ha cargado el lector de PDF.');
    pdfjs.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdfjs-3.11.174/pdf.worker.min.js';
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), isEvalSupported: false }).promise;
    const paginas = [];
    for (let i = 1; i <= Math.min(doc.numPages, 15); i++) paginas.push((await (await doc.getPage(i)).getTextContent()).items);
    return Justificante.textoPorLineas(paginas);
  }
  async function leerPdfDeclaracion(archivo) {
    const caja = $('#decl-lectura');
    if (!archivo) return aviso(caja, '', '');
    aviso(caja, 'info', 'Leyendo el PDF…');
    try {
      const r = Justificante.leer(await textoPdf(archivo), Object.keys(Impuestos.MODELOS));
      const f = fd.elements;
      if (r.modelo) { f.modelo.value = Impuestos.MODELOS[r.modelo] ? r.modelo : 'otro'; etiquetasModelo(); }
      if (r.ejercicio) f.ejercicio.value = r.ejercicio;
      if (r.periodo && [...f.periodo.options].some((o) => o.value === r.periodo)) f.periodo.value = r.periodo;
      if (r.fecha_presentacion) f.fecha_presentacion.value = r.fecha_presentacion;
      if (r.tipo_resultado) f.tipo_resultado.value = r.tipo_resultado;
      if (r.importe != null) f.importe.value = r.importe;
      aviso(caja, r.faltan.length ? 'info' : 'ok', Justificante.resumen(r));
    } catch (e) { aviso(caja, 'ko', 'No he podido leer el PDF: ' + errorTexto(e) + ' Rellena los datos a mano.'); }
  }
  fd.elements.archivo.addEventListener('change', (ev) => leerPdfDeclaracion(ev.target.files[0]));

  async function cargarImpuestos() {
    if (!actual) return;
    if (!fd.elements.archivo.files.length) { fd.reset(); aviso('#decl-lectura', '', ''); }
    fd.elements.ejercicio.value = new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0);
    etiquetasModelo();
    const [r, nt] = await Promise.all([
      sb.from('declaraciones').select('*').eq('cliente_id', actual.id).order('ejercicio', { ascending: false }).order('modelo').order('periodo'),
      sb.from('noticias').select('titulo, resumen, categoria, fuente_url, fuente_fecha, formas_juridicas, comunidades').eq('estado', 'publicada').order('publicada_en', { ascending: false }).limit(60)
    ]);
    if (r.error) {
      $('#l-declaraciones').innerHTML = `<li><div class="mensaje info">No se pudieron cargar las declaraciones (${esc(errorTexto(r.error))}).</div></li>`;
      $('#imp-analisis').innerHTML = '';
      return;
    }
    declaraciones = r.data || [];
    // Noticias de su perfil (mismo filtro que ve el cliente, sin el CNAE)
    noticiasImp = (nt.data || []).filter((x) => (!x.formas_juridicas || x.formas_juridicas.includes(actual.forma_juridica)) && (!x.comunidades || x.comunidades.includes(actual.comunidad_autonoma)));
    await cargarTramites();   // también pinta los trimestres
  }
  function opcionesEjercicio() {
    const anos = Carpetas.ejercicios(declaraciones, tramites);
    const sel = $('#imp-ejercicio'), previo = Number(sel.value);
    sel.innerHTML = anos.map((a) => `<option>${a}</option>`).join('') || '<option>—</option>';
    if (anos.includes(previo)) sel.value = previo;
  }
  let noticiasImp = [];
  $('#imp-ejercicio').addEventListener('change', () => pintarImpuestos());

  function pintarImpuestos() {
    opcionesEjercicio();
    const ano = Number($('#imp-ejercicio').value);
    $('#l-declaraciones').innerHTML = (declaraciones.length || tramites.some((t) => t.ejercicio))
      ? Carpetas.htmlTrimestres(declaraciones, tramites, ano, { modelos: Impuestos.MODELOS, resultados: Impuestos.RESULTADOS, asesora: true })
      : '<div class="mensaje info">Todavía no hay nada de este cliente. Arrastra arriba su carpeta de impuestos.</div>';
    $('#imp-analisis').innerHTML = declaraciones.length
      ? '<h3 class="sub">Lo que verá el cliente</h3>' + Impuestos.htmlAnalisis(declaraciones.filter((d) => d.estado === 'publicada'), actual, hoy(), ano, noticiasImp)
      : '';
  }
  fd.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target, b = ev.submitter; b.disabled = true;
    try {
      const v = (k) => f.elements[k].value.trim();
      const fila = { cliente_id: actual.id, modelo: v('modelo'), ejercicio: Number(v('ejercicio')), periodo: v('periodo'), fecha_presentacion: v('fecha_presentacion') || null,
        base_imponible: v('base_imponible') === '' ? null : Number(v('base_imponible')), cuota: v('cuota') === '' ? null : Number(v('cuota')),
        tipo_resultado: v('tipo_resultado'), importe: v('importe') === '' ? 0 : Number(v('importe')), nota_cliente: v('nota_cliente') || null,
        estado: f.elements.publicar.checked ? 'publicada' : 'borrador' };
      const errores = Impuestos.validar(fila);
      if (errores.length) { aviso('#app-msg', 'ko', errores.join(' ')); return; }
      const pdf = f.elements.archivo.files[0];
      if (pdf && pdf.size > 20 * 1024 * 1024) { aviso('#app-msg', 'ko', 'El PDF supera 20 MB.'); return; }
      if (pdf) {
        fila.archivo_path = `${actual.id}/declaraciones/${fila.ejercicio}/${Date.now()}-modelo-${fila.modelo}-${fila.periodo}.pdf`;
        const up = await sb.storage.from('documentos').upload(fila.archivo_path, pdf, { contentType: 'application/pdf', upsert: false });
        if (up.error) throw up.error;
      }
      const { error } = await sb.from('declaraciones').insert(fila);
      if (error) {
        if (fila.archivo_path) await sb.storage.from('documentos').remove([fila.archivo_path]);
        throw /duplicate|unique/i.test(error.message || '') ? new Error(`Ya hay un modelo ${fila.modelo} del ${fila.periodo} ${fila.ejercicio} para este cliente. Bórralo antes si quieres sustituirlo.`) : error;
      }
      // Unificación: la obligación de ese modelo y periodo queda presentada, con fecha y PDF.
      const cambios = { estado: 'presentada', fecha_presentacion: fila.fecha_presentacion || hoy() };
      if (fila.archivo_path) cambios.justificante_path = fila.archivo_path;
      const ob = await sb.from('obligaciones').update(cambios).eq('cliente_id', actual.id).eq('modelo', fila.modelo).eq('ejercicio', fila.ejercicio).eq('periodo', fila.periodo).select('id');
      const marcada = !ob.error && ob.data && ob.data.length;
      $('#d-declaracion').open = false;
      fd.reset(); aviso('#decl-lectura', '', '');
      cargarSubtablas();
      aviso('#app-msg', 'ok', (fila.estado === 'publicada' ? 'Declaración guardada y publicada en su portal.' : 'Declaración guardada como borrador.') +
        (marcada ? ' En la tabla de obligaciones ya figura como presentada.' : ' No había una obligación con ese modelo y periodo en la tabla (puedes añadirla abajo).'));
      $('#imp-ejercicio').value = fila.ejercicio;
      await cargarImpuestos();
      $('#imp-ejercicio').value = fila.ejercicio; pintarImpuestos();
    } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); } finally { b.disabled = false; }
  });

  $('#l-declaraciones').addEventListener('click', async (ev) => {
    const d = ev.target.dataset;
    const id = d.declPdf || d.declPublicar || d.declRetirar || d.declBorrar;
    if (!id) return;
    const decl = declaraciones.find((x) => x.id === id);
    try {
      if (d.declPdf) {
        const { data, error } = await sb.storage.from('documentos').createSignedUrl(decl.archivo_path, 60);
        if (error) throw error;
        window.open(data.signedUrl, '_blank', 'noopener');
        return;
      }
      if (d.declBorrar) {
        if (!confirm(`¿Borrar el modelo ${decl.modelo} ${decl.periodo} ${decl.ejercicio}? También se borra su PDF.`)) return;
        const { error } = await sb.from('declaraciones').delete().eq('id', id);
        if (error) throw error;
        if (decl.archivo_path) {
          await sb.storage.from('documentos').remove([decl.archivo_path]);
          await sb.from('obligaciones').update({ justificante_path: null }).eq('cliente_id', actual.id).eq('justificante_path', decl.archivo_path);
          cargarSubtablas();
        }
      } else {
        const { error } = await sb.from('declaraciones').update({ estado: d.declPublicar ? 'publicada' : 'borrador' }).eq('id', id);
        if (error) throw error;
      }
      await cargarImpuestos();
    } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
  });

  // ===========================================================================
  // TRÁMITES (Fase 8): 036, Seguridad Social y avisos marcados como hechos
  // ===========================================================================
  let tramites = [], lectura036 = null;
  const ft = $('#f-tramite');
  const TIPOS_TRAMITE = { '036': 'Hacienda · 036', '037': 'Hacienda · 037', seguridad_social: 'Seguridad Social', otro: 'Otro trámite' };
  const extension = (archivo) => ((archivo.name.match(/\.([a-z0-9]{1,5})$/i) || [])[1] || 'pdf').toLowerCase();
  async function subirTramite(cid, archivo) {
    if (!archivo) return null;
    if (archivo.size > 20 * 1024 * 1024) throw new Error('El documento supera 20 MB.');
    const ruta = `${cid}/tramites/${Date.now()}-tramite.${extension(archivo)}`;
    const up = await sb.storage.from('documentos').upload(ruta, archivo, { contentType: archivo.type || 'application/pdf', upsert: false });
    if (up.error) throw up.error;
    return ruta;
  }

  async function leerPdfTramite(archivo) {
    const caja = $('#tram-lectura');
    lectura036 = null; $('#tram-propuestas').innerHTML = '';
    if (!archivo || !/pdf$/i.test(archivo.type || archivo.name)) return aviso(caja, '', '');
    aviso(caja, 'info', 'Leyendo el PDF…');
    try {
      const r = Justificante.leer036(await textoPdf(archivo));
      const f = ft.elements;
      if (!r.modelo && !r.causas.length) return aviso(caja, 'info', 'No parece un 036 de la sede de la AEAT. Rellena los datos a mano.');
      f.tipo.value = r.modelo === '037' ? 'otro' : '036'; pintarSugerencias();
      if (r.fecha_presentacion) f.fecha.value = r.fecha_presentacion;
      f.titulo.value = r.titulo;
      f.resumen.value = r.resumen;
      lectura036 = r;
      aviso(caja, r.fecha_presentacion && r.lineas.length ? 'ok' : 'info',
        `He leído: ${r.lineas.length ? r.lineas.join(' ') : 'no veo casillas marcadas.'}${r.fecha_presentacion ? '' : ' No encuentro la fecha de presentación; ponla a mano.'} Revísalo antes de guardar.`);
      // Propuestas para la ficha, que se aplican solo si dejas marcada la casilla
      const act = await sb.from('actividades').select('id, epigrafe_iae, fecha_baja').eq('cliente_id', actual.id);
      const activas = (act.data || []).filter((a) => !a.fecha_baja);
      const habituales = actual.modelos_habituales || [];
      const props = [];
      r.actividades.forEach((a, i) => {
        const existe = activas.find((x) => String(x.epigrafe_iae || '').replace(/\D/g, '') === a.epigrafe.replace(/\D/g, ''));
        if (a.accion === 'alta' && !existe) props.push(`<label class="casilla"><input type="checkbox" data-p036="act-alta:${i}" checked> Añadir la actividad «${esc(a.descripcion.charAt(0) + a.descripcion.slice(1).toLowerCase())}» (IAE ${esc(a.epigrafe)}) a sus actividades</label>`);
        if (a.accion === 'baja' && existe) props.push(`<label class="casilla"><input type="checkbox" data-p036="act-baja:${i}:${esc(existe.id)}" checked> Dar de baja su actividad IAE ${esc(a.epigrafe)}</label>`);
      });
      [...new Set(r.obligaciones.filter((o) => o.accion === 'alta').map((o) => o.modelo))].filter((m) => !habituales.includes(m))
        .forEach((m) => props.push(`<label class="casilla"><input type="checkbox" data-p036="mod-alta:${m}" checked> Añadir el modelo ${m} a sus modelos habituales</label>`));
      [...new Set(r.obligaciones.filter((o) => o.accion === 'baja').map((o) => o.modelo))].filter((m) => habituales.includes(m) && !r.obligaciones.some((o) => o.modelo === m && o.accion === 'alta'))
        .forEach((m) => props.push(`<label class="casilla"><input type="checkbox" data-p036="mod-baja:${m}"> Quitar el modelo ${m} de sus modelos habituales (compruébalo: puede tener otras retenciones del ${m})</label>`));
      $('#tram-propuestas').innerHTML = props.length ? '<p class="ayuda"><strong>Al guardar, actualizar también la ficha</strong> (desmarca lo que no quieras):</p>' + props.join('') : '';
    } catch (e) { aviso(caja, 'ko', 'No he podido leer el PDF: ' + errorTexto(e) + ' Rellena los datos a mano.'); }
  }
  ft.elements.archivo.addEventListener('change', (ev) => leerPdfTramite(ev.target.files[0]));
  // Títulos habituales según el tipo (se puede escribir cualquier otro)
  const SUGERENCIAS_TRAMITE = {
    '036': ['Modelo 036 · Alta de actividad', 'Modelo 036 · Baja de actividad', 'Modelo 036 · Alta en el modelo 111', 'Modelo 036 · Cambio de domicilio fiscal', 'Modelo 036 · Modificación censal'],
    seguridad_social: ['Renovación de la tarifa plana', 'Cambio de cuenta bancaria de domiciliación de cuotas', 'Alta de otra actividad (CNAE) en el RETA',
      'Cambio de base de cotización', 'Cambio de domicilio en la Seguridad Social', 'Alta en el RETA', 'Baja en el RETA'],
    otro: []
  };
  const pintarSugerencias = () => { $('#sug-tramite').innerHTML = (SUGERENCIAS_TRAMITE[ft.elements.tipo.value] || []).map((x) => `<option value="${esc(x)}">`).join(''); };
  ft.elements.tipo.addEventListener('change', pintarSugerencias);
  pintarSugerencias();

  async function cargarTramites() {
    if (!actual) return;
    if (!ft.elements.archivo.files.length) { ft.reset(); ft.elements.fecha.value = hoy(); pintarSugerencias(); aviso('#tram-lectura', '', ''); $('#tram-propuestas').innerHTML = ''; lectura036 = null; }
    const r = await sb.from('tramites').select('*').eq('cliente_id', actual.id).order('fecha', { ascending: false });
    if (r.error) { tramites = []; pintarImpuestos(); $('#l-tramites').innerHTML = `<li><div class="mensaje info">No se pudieron cargar los trámites (${esc(errorTexto(r.error))}).</div></li>`; return; }
    tramites = r.data || [];
    pintarImpuestos();
    // Aquí solo los trámites sueltos (036, Seguridad Social…); pagos y aplazamientos van en su trimestre.
    $('#l-tramites').innerHTML = tramites.filter((t) => !(t.ejercicio && ['pago', 'aplazamiento', 'otro'].includes(t.tipo))).map((t) => `<li><div><strong>${esc(t.titulo)}</strong> <span class="etiqueta">${esc(TIPOS_TRAMITE[t.tipo] || t.tipo)}</span>
      <span class="etiqueta ${t.visible_cliente ? 'activo' : 'borrador'}">${t.visible_cliente ? 'visible para el cliente' : 'solo tú'}</span>
      <div class="meta">${fechaES(t.fecha)}${t.resumen ? ' · <span data-auto>' + esc(t.resumen) + '</span>' : ''}${t.archivo_path ? '' : ' · sin documento'}</div></div>
      <div class="fila-botones">${t.archivo_path ? `<button class="btn" data-tram-doc="${esc(t.id)}">Documento</button>` : ''}
      <button class="btn" data-tram-ver="${esc(t.id)}">${t.visible_cliente ? 'Ocultar' : 'Mostrar al cliente'}</button>
      <button class="btn btn-peligro" data-tram-borrar="${esc(t.id)}">Borrar</button></div></li>`).join('')
      || '<li>Todavía no hay trámites de este cliente.</li>';
  }

  async function aplicarPropuestas036(r) {
    const hechas = [];
    for (const el of $$('#tram-propuestas [data-p036]')) {
      if (!el.checked) continue;
      const [que, a, b] = el.dataset.p036.split(':');
      if (que === 'act-alta') {
        const x = r.actividades[Number(a)];
        const hay = await sb.from('actividades').select('id').eq('cliente_id', actual.id);
        const { error } = await sb.from('actividades').insert({ cliente_id: actual.id, epigrafe_iae: x.epigrafe, descripcion: x.descripcion.charAt(0) + x.descripcion.slice(1).toLowerCase(),
          fecha_alta: x.fecha, modelo_censal: r.modelo || '036', principal: !(hay.data || []).length });
        if (!error) hechas.push(`actividad IAE ${x.epigrafe} añadida`);
      } else if (que === 'act-baja') {
        const x = r.actividades[Number(a)];
        const { error } = await sb.from('actividades').update({ fecha_baja: x.fecha || hoy() }).eq('id', b);
        if (!error) hechas.push(`actividad IAE ${x.epigrafe} dada de baja`);
      } else if (que === 'mod-alta' || que === 'mod-baja') {
        const lista = new Set(actual.modelos_habituales || []);
        if (que === 'mod-alta') lista.add(a); else lista.delete(a);
        const nuevos = [...lista].sort();
        const { error } = await sb.from('clientes').update({ modelos_habituales: nuevos }).eq('id', actual.id);
        if (!error) { actual.modelos_habituales = nuevos; hechas.push(`modelo ${a} ${que === 'mod-alta' ? 'añadido a' : 'quitado de'} sus modelos habituales`); }
      }
    }
    return hechas;
  }

  ft.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target, b = ev.submitter; b.disabled = true;
    let ruta = null;
    try {
      const v = (k) => f.elements[k].value.trim();
      ruta = await subirTramite(actual.id, f.elements.archivo.files[0]);
      const { error } = await sb.from('tramites').insert({ cliente_id: actual.id, tipo: v('tipo'), titulo: v('titulo'), resumen: v('resumen') || null,
        fecha: v('fecha') || hoy(), archivo_path: ruta, visible_cliente: f.elements.visible.checked });
      if (error) throw error;
      ruta = null;
      const hechas = lectura036 ? await aplicarPropuestas036(lectura036) : [];
      $('#d-tramite').open = false;
      ft.reset(); pintarSugerencias(); aviso('#tram-lectura', '', ''); $('#tram-propuestas').innerHTML = ''; lectura036 = null;
      aviso('#app-msg', 'ok', 'Trámite guardado' + (f.elements.visible.checked ? ' y visible en su portal.' : '.') + (hechas.length ? ' En la ficha: ' + hechas.join('; ') + '.' : ''));
      if (hechas.length) cargarSubtablas();
      await cargarTramites();
    } catch (e) {
      if (ruta) await sb.storage.from('documentos').remove([ruta]);
      aviso('#app-msg', 'ko', errorTexto(e));
    } finally { b.disabled = false; }
  });

  async function abrirDocumento(ruta) {
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(ruta, 60);
    if (error) throw error;
    window.open(data.signedUrl, '_blank', 'noopener');
  }
  $('#l-declaraciones').addEventListener('click', (ev) => { if (ev.target.dataset.tramDoc || ev.target.dataset.tramBorrar) accionTramite(ev); });
  $('#l-tramites').addEventListener('click', accionTramite);
  async function accionTramite(ev) {
    const d = ev.target.dataset;
    const id = d.tramDoc || d.tramVer || d.tramBorrar;
    if (!id) return;
    const t = tramites.find((x) => x.id === id);
    try {
      if (d.tramDoc) return await abrirDocumento(t.archivo_path);
      if (d.tramBorrar) {
        if (!confirm(`¿Borrar «${t.titulo}»? También se borra su documento.`)) return;
        const { error } = await sb.from('tramites').delete().eq('id', id);
        if (error) throw error;
        if (t.archivo_path) await sb.storage.from('documentos').remove([t.archivo_path]);
      } else {
        const { error } = await sb.from('tramites').update({ visible_cliente: !t.visible_cliente }).eq('id', id);
        if (error) throw error;
      }
      await cargarTramites();
    } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
  }

  // ===========================================================================
  // SUBIDA DE CARPETAS: un cliente (pestaña Impuestos) o varios (Importar)
  // Se lee cada PDF en el navegador, se clasifica y se coloca en su trimestre.
  // ===========================================================================
  const MODELOS_LISTA = Object.keys(Impuestos.MODELOS);
  const esPdf = (f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
  const normNif = (x) => String(x || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  async function sha256(texto) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  // Carpetas arrastradas: se recorren todas las subcarpetas
  async function archivosDeArrastre(dt) {
    const out = [];
    const leerEntrada = (e, ruta) => new Promise((ok) => {
      if (e.isFile) e.file((f) => { out.push({ file: f, ruta: ruta + f.name }); ok(); }, () => ok());
      else if (e.isDirectory) {
        const lector = e.createReader(), hijos = [];
        const tanda = () => lector.readEntries(async (es) => {
          if (es.length) { hijos.push(...es); tanda(); return; }
          for (const h of hijos) await leerEntrada(h, ruta + e.name + '/');
          ok();
        }, () => ok());
        tanda();
      } else ok();
    });
    const entradas = [...dt.items].map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
    if (!entradas.length) return [...dt.files].map((f) => ({ file: f, ruta: f.name }));
    for (const e of entradas) await leerEntrada(e, '');
    return out;
  }

  const SUBIDAS = {};   // estado de cada zona: { items, fijo }
  function prepararZona(idZona, idRev, fijo) {
    const zona = $(idZona);
    const lanzar = (lista) => prepararSubida(lista, idRev, fijo()).catch((e) => aviso(idRev, 'ko', errorTexto(e)));
    zona.addEventListener('dragover', (ev) => { ev.preventDefault(); zona.classList.add('encima'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
    zona.addEventListener('drop', async (ev) => { ev.preventDefault(); zona.classList.remove('encima'); lanzar(await archivosDeArrastre(ev.dataTransfer)); });
    $$('input[data-subida]', zona).forEach((inp) => inp.addEventListener('change', () => {
      lanzar([...inp.files].map((f) => ({ file: f, ruta: f.webkitRelativePath || f.name }))); inp.value = '';
    }));
  }

  async function prepararSubida(lista, idRev, fijo) {
    const caja = $(idRev);
    const pdfs = lista.filter((x) => esPdf(x.file));
    const otros = lista.length - pdfs.length;
    if (!pdfs.length) return aviso(caja, 'info', 'No hay ningún PDF en lo que has elegido.');
    if (!clientes.length) await cargarClientes();
    // Huellas de NIF de los clientes (solo en memoria)
    const porNif = new Map();
    if (!fijo) for (const c of clientes) { if (c.nif) porNif.set(normNif(c.nif), c); if (c.nif_hash) porNif.set('h:' + c.nif_hash, c); }
    const items = [];
    for (let i = 0; i < pdfs.length; i++) {
      caja.innerHTML = `<div class="mensaje info">Leyendo ${i + 1} de ${pdfs.length}: ${esc(pdfs[i].ruta)}…</div>`;
      let texto = '';
      try { texto = await textoPdf(pdfs[i].file); } catch (e) { /* escaneado o dañado: se decide por el nombre */ }
      const d = Carpetas.clasificar(texto, pdfs[i].ruta, MODELOS_LISTA);
      if (!d.fecha && d.clase !== 'declaracion') d.fecha = new Date(pdfs[i].file.lastModified || Date.now()).toISOString().slice(0, 10);
      let cliente = fijo, como = fijo ? 'ficha' : null;
      if (!cliente && d.carpetaCliente) {
        const c = clientes.filter((x) => Carpetas.coincideNombre(d.carpetaCliente, x.razon_social));
        if (c.length === 1) { cliente = c[0]; como = 'carpeta'; }
      }
      if (!cliente && texto) {
        for (const n of Carpetas.nifsDe(texto)) {
          const c = porNif.get(n) || (crypto.subtle ? porNif.get('h:' + await sha256(n)) : null);
          if (c) { cliente = c; como = 'NIF'; break; }
        }
      }
      items.push({ ...pdfs[i], d, cliente_id: cliente ? cliente.id : '', como, incluir: false, nota: '' });
    }
    // Si un PDF de una carpeta se reconoció por NIF, el resto de esa carpeta es del mismo cliente
    for (const it of items) if (!it.cliente_id && it.d.carpetaCliente) {
      const otro = items.find((x) => x.cliente_id && x.d.carpetaCliente === it.d.carpetaCliente);
      if (otro) { it.cliente_id = otro.cliente_id; it.como = 'carpeta'; }
    }
    await marcarDuplicados(items);
    SUBIDAS[idRev] = { items, fijo, otros };
    pintarRevision(idRev);
  }

  const claveDecl = (cid, d) => [cid, d.modelo, d.ejercicio, d.periodo].join('|');
  const claveTram = (cid, d) => [cid, tipoTramite(d), d.titulo, d.ejercicio || '', d.periodo || ''].join('|');
  const tipoTramite = (d) => ({ censal: '036', pago: 'pago', solicitud_aplazamiento: 'aplazamiento', concesion_aplazamiento: 'aplazamiento' }[d.clase] || 'otro');
  async function marcarDuplicados(items) {
    const ids = [...new Set(items.map((x) => x.cliente_id).filter(Boolean))];
    const ya = new Set();
    if (ids.length) {
      const [dr, tr] = await Promise.all([
        sb.from('declaraciones').select('cliente_id, modelo, ejercicio, periodo').in('cliente_id', ids),
        sb.from('tramites').select('cliente_id, tipo, titulo, ejercicio, periodo').in('cliente_id', ids)
      ]);
      (dr.data || []).forEach((x) => ya.add(claveDecl(x.cliente_id, x)));
      (tr.data || []).forEach((x) => ya.add([x.cliente_id, x.tipo, x.titulo, x.ejercicio || '', x.periodo || ''].join('|')));
    }
    const vistos = new Set();
    for (const it of items) evaluar(it, ya, vistos);
  }
  function evaluar(it, ya, vistos) {
    const d = it.d;
    it.nota = ''; it.incluir = false; it.duplicado = false; it.bloqueado = false;
    if (!it.cliente_id) { it.nota = 'Elige el cliente.'; it.bloqueado = true; return; }
    if (d.clase === 'declaracion' && (!d.modelo || !d.ejercicio || !d.periodo)) { it.nota = `No leo ${['modelo', 'ejercicio', 'periodo'].filter((k) => !d[k]).join(' ni ')}: súbela a mano.`; it.bloqueado = true; return; }
    const k = d.clase === 'declaracion' ? claveDecl(it.cliente_id, { ...d, modelo: Impuestos.MODELOS[d.modelo] ? d.modelo : 'otro' }) : claveTram(it.cliente_id, d);
    if ((ya && ya.has(k)) || vistos.has(k)) { it.nota = 'Ya estaba subido.'; it.duplicado = true; return; }
    vistos.add(k);
    if (d.clase === 'otro') { it.nota = 'No sé qué documento es: márcalo si quieres publicarlo.'; return; }
    it.incluir = true;
    if (d.clase === 'declaracion' && !d.tipo_resultado) it.nota = 'No leo el resultado: se guarda sin él.';
  }

  function pintarRevision(idRev) {
    const st = SUBIDAS[idRev], caja = $(idRev);
    const opciones = (sel) => '<option value="">— Elige cliente —</option>' + clientes.filter((c) => c.estado !== 'baja').map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.razon_social)}</option>`).join('');
    const per = (d) => [d.modelo && (d.clase === 'declaracion' ? 'Modelo ' + d.modelo : 'mod. ' + d.modelo), d.periodo && (d.periodo === '0A' ? 'anual' : d.periodo), d.ejercicio].filter(Boolean).join(' · ');
    const res = (d) => (d.clase === 'declaracion' && d.tipo_resultado ? esc(Impuestos.RESULTADOS[d.tipo_resultado] || d.tipo_resultado) + (d.tipo_resultado !== 'cero' && d.importe ? ' ' + fmt(NUM(d.importe), '€') : '') : '');
    const n = st.items.filter((x) => x.incluir).length;
    const nCli = new Set(st.items.filter((x) => x.incluir).map((x) => x.cliente_id)).size;
    caja.innerHTML = `<div class="mensaje ${n ? 'ok' : 'info'}">He leído ${st.items.length} PDF${st.otros ? ` (y he dejado fuera ${st.otros} archivos que no son PDF)` : ''}. Revisa la lista: se guardarán los marcados${st.fijo ? '' : `, de ${nCli} cliente${nCli === 1 ? '' : 's'}`}.</div>
      <div class="tabla-scroll"><table class="rev-tabla"><thead><tr><th></th><th>Archivo</th>${st.fijo ? '' : '<th>Cliente</th>'}<th>Qué es</th><th>Modelo y periodo</th><th>Fecha</th><th>Resultado</th><th>Nota</th></tr></thead><tbody>
      ${st.items.map((it, i) => `<tr><td><input type="checkbox" data-rev-incluir="${i}" ${it.incluir ? 'checked' : ''} ${it.bloqueado ? 'disabled' : ''} aria-label="Guardar"></td>
        <td>${esc(it.ruta.split('/').slice(-2).join(' / '))}</td>
        ${st.fijo ? '' : `<td><select data-rev-cliente="${i}">${opciones(it.cliente_id)}</select>${it.como && it.como !== 'ficha' ? `<div class="meta">por ${esc(it.como)}</div>` : ''}</td>`}
        <td>${esc(it.d.etiqueta)}</td><td>${esc(per(it.d))}</td><td>${it.d.fecha ? fechaES(it.d.fecha) : ''}</td><td>${res(it.d)}</td><td class="meta">${esc(it.nota)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="fila-botones" style="margin-top:10px"><label class="casilla"><input type="checkbox" data-rev-avisar checked> Avisar por correo a ${st.fijo ? 'este cliente' : 'cada cliente'} de que tiene documentación nueva en su portal</label></div>
      <div class="fila-botones"><button class="btn btn-oro" type="button" data-rev-guardar ${n ? '' : 'disabled'}>Guardar y publicar (${n})</button><button class="btn" type="button" data-rev-cancelar>Cancelar</button></div>
      <div data-rev-progreso></div>`;
  }

  async function guardarSubida(idRev) {
    const st = SUBIDAS[idRev], caja = $(idRev);
    const avisar = $('[data-rev-avisar]', caja).checked;
    const prog = $('[data-rev-progreso]', caja);
    $$('button, input, select', caja).forEach((x) => { x.disabled = true; });
    const elegidos = st.items.filter((x) => x.incluir);
    const nuevos = new Map(), fallos = [];
    for (let i = 0; i < elegidos.length; i++) {
      const it = elegidos[i], d = it.d, cid = it.cliente_id;
      prog.innerHTML = `<div class="mensaje info">Guardando ${i + 1} de ${elegidos.length}…</div>`;
      let ruta = null;
      try {
        if (d.clase === 'declaracion') {
          const modelo = Impuestos.MODELOS[d.modelo] ? d.modelo : 'otro';
          ruta = `${cid}/declaraciones/${d.ejercicio}/${Date.now()}-modelo-${modelo}-${d.periodo}.pdf`;
          const up = await sb.storage.from('documentos').upload(ruta, it.file, { contentType: 'application/pdf', upsert: false });
          if (up.error) throw up.error;
          const { error } = await sb.from('declaraciones').insert({ cliente_id: cid, modelo, ejercicio: d.ejercicio, periodo: d.periodo, fecha_presentacion: d.fecha || null,
            tipo_resultado: d.tipo_resultado || null, importe: d.importe != null ? Math.abs(d.importe) : 0, archivo_path: ruta, estado: 'publicada' });
          if (error) throw /duplicate|unique/i.test(error.message || '') ? new Error('ya estaba subida') : error;
          await sb.from('obligaciones').update({ estado: 'presentada', fecha_presentacion: d.fecha || hoy(), justificante_path: ruta })
            .eq('cliente_id', cid).eq('modelo', modelo).eq('ejercicio', d.ejercicio).eq('periodo', d.periodo);
          ruta = null;
          (nuevos.get(cid) || nuevos.set(cid, []).get(cid)).push(`Modelo ${modelo} · ${d.periodo === '0A' ? 'anual' : d.periodo} ${d.ejercicio}`);
        } else {
          ruta = `${cid}/tramites/${Date.now()}-${tipoTramite(d)}.pdf`;
          const up = await sb.storage.from('documentos').upload(ruta, it.file, { contentType: 'application/pdf', upsert: false });
          if (up.error) throw up.error;
          const { error } = await sb.from('tramites').insert({ cliente_id: cid, tipo: tipoTramite(d), titulo: String(d.titulo || d.etiqueta).slice(0, 160), resumen: d.resumen || null,
            fecha: d.fecha || hoy(), archivo_path: ruta, visible_cliente: true, modelo: d.clase === 'censal' ? null : d.modelo || null,
            ejercicio: d.clase === 'censal' ? null : d.ejercicio || null, periodo: d.clase === 'censal' ? null : d.periodo || null });
          if (error) throw /tramites/.test(error.message || '') ? new Error('no se pudo guardar el trámite') : error;
          ruta = null;
          (nuevos.get(cid) || nuevos.set(cid, []).get(cid)).push(d.titulo || d.etiqueta);
        }
      } catch (e) {
        if (ruta) await sb.storage.from('documentos').remove([ruta]);
        fallos.push(`${it.ruta.split('/').pop()}: ${errorTexto(e)}`);
      }
    }
    // Aviso por correo (si Brevo aún no está listo, se dice y no pasa nada)
    const avisos = { enviados: 0, no: [] };
    if (avisar) for (const [cid, lista] of nuevos) {
      const c = clientes.find((x) => x.id === cid);
      try {
        const r = await llamarFuncion('alta-cliente', { accion: 'avisar', cliente_id: cid, novedades: lista.slice(0, 20) });
        if (r && r.enviado) avisos.enviados++; else avisos.no.push(`${c ? c.razon_social : ''}: ${(r && r.aviso) || 'no enviado'}`);
      } catch (e) { avisos.no.push(`${c ? c.razon_social : ''}: ${errorTexto(e)}`); }
    }
    const total = [...nuevos.values()].reduce((a, l) => a + l.length, 0);
    const texto = `Guardados y publicados ${total} documento${total === 1 ? '' : 's'}${st.fijo ? '' : ` de ${nuevos.size} cliente${nuevos.size === 1 ? '' : 's'}`}.` +
      (avisar ? (avisos.enviados ? ` Correo enviado a ${avisos.enviados} cliente${avisos.enviados === 1 ? '' : 's'}.` : '') + (avisos.no.length ? ` Sin correo: ${avisos.no.join('; ')}.` : '') : '') +
      (fallos.length ? ` No se han guardado: ${fallos.join('; ')}.` : '');
    delete SUBIDAS[idRev];
    aviso(caja, fallos.length ? 'info' : 'ok', texto);
    if (st.fijo && actual) await cargarImpuestos();
  }

  [['#rev-cliente'], ['#rev-masiva']].forEach(([id]) => {
    const caja = $(id);
    caja.addEventListener('change', (ev) => {
      const st = SUBIDAS[id]; if (!st) return;
      const t = ev.target.dataset;
      if (t.revIncluir != null) { st.items[Number(t.revIncluir)].incluir = ev.target.checked; pintarRevisionConservando(id); }
      if (t.revCliente != null) {
        const it = st.items[Number(t.revCliente)]; it.cliente_id = ev.target.value; it.como = 'elegido';
        marcarDuplicados(st.items).then(() => pintarRevision(id));
      }
    });
    caja.addEventListener('click', (ev) => {
      if (ev.target.dataset.revCancelar != null) { delete SUBIDAS[id]; caja.innerHTML = ''; }
      if (ev.target.dataset.revGuardar != null) guardarSubida(id).catch((e) => aviso(id, 'ko', errorTexto(e)));
    });
  });
  function pintarRevisionConservando(id) {
    const avisar = $('[data-rev-avisar]', $(id));
    const v = avisar ? avisar.checked : true;
    pintarRevision(id);
    $('[data-rev-avisar]', $(id)).checked = v;
  }
  prepararZona('#zs-cliente', '#rev-cliente', () => actual);
  prepararZona('#zs-masiva', '#rev-masiva', () => null);

  // ===========================================================================
  // PORTAL DEL CLIENTE (Fase 4): accesos, documentos recibidos y asistente
  // ===========================================================================
  async function llamarFuncion(nombre, body) {
    const { data, error } = await sb.functions.invoke(nombre, { body });
    if (error) {
      let msg = error.message || String(error);
      try { const c = await error.context.json(); if (c && c.error) msg = c.error; } catch (e) { /* sin detalle */ }
      if (/Failed to send|Failed to fetch|NetworkError/i.test(msg)) msg = `La función «${nombre}» no responde. Inténtalo de nuevo en un momento.`;
      throw new Error(msg);
    }
    return data;
  }
  const fechaHora = (t) => (t ? new Date(t).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '');
  const TIPOS_DOC = { alta_censal: 'Alta de autónomo o censal (036/037)', escrituras: 'Escrituras y estatutos', certificado: 'Certificado', contrato: 'Contrato', licencia: 'Licencia o permiso', otro_empresa: 'Otro documento de empresa', factura_emitida: 'Facturas emitidas', factura_recibida: 'Facturas recibidas', extracto: 'Extracto del banco', nomina: 'Nóminas y seguros sociales', justificante: 'Justificante o notificación', otro: 'Otro' };
  const nombreArchivo = (p) => String(p || '').split('/').pop().replace(/^\d{13}-/, '');
  let docsCliente = [];

  async function cargarPortal() {
    if (!actual) return;
    $('#acceso-enlace').innerHTML = '';
    const fa = $('#f-acceso');
    fa.reset();
    fa.elements.email.value = actual.email || '';
    const [acc, cli, docs, cons] = await Promise.all([
      sb.rpc('accesos_portal', { p_cliente: actual.id }),
      sb.from('clientes').select('razon_social, nombre_saludo, recibe_felicitacion, fecha_nacimiento, email').eq('id', actual.id).single(),
      sb.from('documentos').select('id, tipo, periodo, archivo_path, subido_en, estado').eq('cliente_id', actual.id).order('subido_en', { ascending: false }).limit(50),
      sb.from('consultas_asistente').select('pregunta, respuesta, creada_en').eq('cliente_id', actual.id).order('creada_en', { ascending: false }).limit(20)
    ]);
    if (acc.error || cli.error) {
      $('#l-accesos').innerHTML = `<li><div class="mensaje info">No se pudieron cargar los accesos al portal (${esc(errorTexto(acc.error || cli.error))}).</div></li>`;
      return;
    }
    $('#l-accesos').innerHTML = (acc.data || []).map((u) => `<li><div><strong>${esc(u.email)}</strong>${u.nombre ? ' · ' + esc(u.nombre) : ''}
      <div class="meta">${u.ultimo_acceso ? 'Último acceso: ' + fechaHora(u.ultimo_acceso) : 'Todavía no ha entrado'} · invitado el ${fechaHora(u.invitado_en)}</div></div>
      <div class="fila-botones"><span class="etiqueta ${u.bloqueado ? 'baja' : 'activo'}">${u.bloqueado ? 'pausado' : 'activo'}</span>
      <button class="btn" data-enlace="${esc(u.usuario_id)}" data-email="${esc(u.email)}">Nuevo enlace</button>
      ${u.bloqueado ? `<button class="btn" data-desbloquear="${esc(u.usuario_id)}">Reactivar</button>` : `<button class="btn btn-peligro" data-bloquear="${esc(u.usuario_id)}">Pausar acceso</button>`}</div></li>`).join('')
      || '<li>Este cliente todavía no tiene acceso al portal.</li>';

    const c = cli.data;
    const ff = $('#f-felicitar');
    ff.elements.nombre_saludo.value = c.nombre_saludo || '';
    ff.elements.recibe_felicitacion.checked = c.recibe_felicitacion !== false;
    ff.elements.nombre_saludo.placeholder = `Vacío = «${Saludo.nombreSaludo({ razon_social: c.razon_social }) || 'sin nombre'}»`;
    $('#felicitar-info').textContent = !c.fecha_nacimiento ? 'Sin fecha de nacimiento en «Datos»: no recibirá felicitación.'
      : !c.email ? 'Sin email en «Datos»: no recibirá felicitación.'
        : `Cumple el ${fechaES(c.fecha_nacimiento).slice(0, 5)}. Se le saludará como «${Saludo.nombreSaludo(c)}».`;

    docsCliente = docs.data || [];
    $('#l-docs-cliente').innerHTML = docsCliente.map((d) => `<li><div><strong>${esc(nombreArchivo(d.archivo_path))}</strong>
      <div class="meta">${esc(TIPOS_DOC[d.tipo] || d.tipo)}${d.periodo ? ' · ' + esc(d.periodo) : ''} · ${fechaHora(d.subido_en)}</div></div>
      <div class="fila-botones"><button class="btn" data-descargar="${esc(d.id)}">Descargar</button>
      ${d.estado === 'revisado' ? '<span class="etiqueta activo">revisado</span>' : `<button class="btn btn-oro" data-revisado="${esc(d.id)}">Marcar revisado</button>`}</div></li>`).join('')
      || '<li>No ha enviado documentos.</li>';

    $('#l-consultas').innerHTML = (cons.data || []).map((q) => `<details class="consulta"><summary><span class="meta">${fechaHora(q.creada_en)}</span> ${esc(q.pregunta)}</summary>
      <div class="respuesta">${esc(q.respuesta || '(sin respuesta)')}</div></details>`).join('') || '<p class="campo ayuda">Todavía no ha preguntado nada.</p>';
  }

  function mostrarEnlace(r, email) {
    const partes = [];
    if (r.enviado) partes.push(`Correo enviado a ${esc(email)}.`);
    else partes.push(`Envíale este enlace a ${esc(email)} (por correo o WhatsApp). Solo sirve una vez y caduca en unas horas.`);
    if (r.aviso) partes.push(esc(r.aviso));
    $('#acceso-enlace').innerHTML = `<div class="mensaje ok">${partes.join(' ')}
      ${r.enviado ? '' : `<div class="en-linea"><input class="enlace" readonly value="${esc(r.enlace)}" aria-label="Enlace de acceso"><button class="btn" type="button" data-copiar>Copiar</button></div>`}</div>`;
  }

  $('#f-acceso').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target, b = ev.submitter; b.disabled = true;
    try {
      const r = await llamarFuncion('alta-cliente', { accion: 'invitar', cliente_id: actual.id, email: f.elements.email.value.trim(), nombre: f.elements.nombre.value.trim(), enviar: f.elements.enviar.checked });
      await cargarPortal();
      mostrarEnlace(r, f.elements.email.value.trim() || '');
    } catch (e) { aviso('#acceso-enlace', 'ko', errorTexto(e)); }
    b.disabled = false;
  });

  $('#p-portal').addEventListener('click', async (ev) => {
    const d = ev.target.dataset;
    if ('copiar' in d) {
      const input = $('#acceso-enlace .enlace');
      try { await navigator.clipboard.writeText(input.value); ev.target.textContent = 'Copiado'; } catch (e) { input.select(); }
      return;
    }
    if (d.descargar) {
      const doc = docsCliente.find((x) => x.id === d.descargar);
      const { data, error } = await sb.storage.from('documentos').createSignedUrl(doc.archivo_path, 60, { download: nombreArchivo(doc.archivo_path) });
      if (error) return aviso('#app-msg', 'ko', errorTexto(error));
      location.href = data.signedUrl;
      return;
    }
    if (d.revisado) {
      const { error } = await sb.from('documentos').update({ estado: 'revisado' }).eq('id', d.revisado);
      if (error) return aviso('#app-msg', 'ko', errorTexto(error));
      return cargarPortal();
    }
    const accion = d.enlace ? 'enlace' : d.bloquear ? 'bloquear' : d.desbloquear ? 'desbloquear' : null;
    if (!accion) return;
    ev.target.disabled = true;
    try {
      const r = await llamarFuncion('alta-cliente', { accion, usuario_id: d.enlace || d.bloquear || d.desbloquear, enviar: accion === 'enlace' && $('#f-acceso').elements.enviar.checked });
      await cargarPortal();
      if (accion === 'enlace') mostrarEnlace(r, d.email);
      else aviso('#acceso-enlace', 'ok', accion === 'bloquear' ? 'Acceso pausado: no podrá entrar hasta que lo reactives. Sus datos no se borran.' : 'Acceso reactivado.');
    } catch (e) { aviso('#acceso-enlace', 'ko', errorTexto(e)); ev.target.disabled = false; }
  });

  $('#f-felicitar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const { error } = await sb.from('clientes').update({ nombre_saludo: f.elements.nombre_saludo.value.trim() || null, recibe_felicitacion: f.elements.recibe_felicitacion.checked }).eq('id', actual.id);
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    aviso('#app-msg', 'ok', 'Preferencias de felicitación guardadas.');
    cargarPortal();
  });

  // ===========================================================================
  // FELICITACIONES DE CUMPLEAÑOS (Fase 4): texto, aprobación y envíos
  // ===========================================================================
  let plantilla = null;
  function textoFelicitacion(c) {
    if (!plantilla) return 'Las felicitaciones automáticas se activan con la Fase 4.';
    if (!plantilla.activa) return 'La felicitación automática está pausada (más abajo puedes aprobarla).';
    if (!c.email) return 'No tiene email: no recibirá felicitación.';
    return 'Recibirá la felicitación automática ese día por la mañana.';
  }

  async function cargarFelicitaciones() {
    const [pl, env, cli] = await Promise.all([
      sb.from('plantillas_correo').select('*').eq('tipo', 'cumpleanos').maybeSingle(),
      sb.from('correos_enviados').select('cliente_id, estado, detalle, enviado_en').eq('tipo', 'cumpleanos').order('enviado_en', { ascending: false }).limit(15),
      sb.from('clientes').select('id, razon_social, nombre_saludo, email, fecha_nacimiento, recibe_felicitacion').eq('estado', 'activo').not('fecha_nacimiento', 'is', null)
    ]);
    const tarjeta = $('#t-felicitaciones');
    if (pl.error || !pl.data) {
      plantilla = null;
      $('#fel-estado').innerHTML = '<div class="mensaje info">No se pudieron cargar las felicitaciones. Recarga la página en un momento.</div>';
      $('#f-plantilla').classList.add('oculto');
      tarjeta.querySelector('.dos-col').classList.add('oculto');
      return;
    }
    plantilla = pl.data;
    $('#f-plantilla').classList.remove('oculto');
    tarjeta.querySelector('.dos-col').classList.remove('oculto');
    const f = $('#f-plantilla');
    f.elements.asunto.value = plantilla.asunto;
    f.elements.cuerpo.value = plantilla.cuerpo;
    $('#fel-estado').innerHTML = plantilla.activa
      ? `<div class="mensaje ok"><strong>Activa.</strong> Aprobada el ${fechaHora(plantilla.aprobada_en)}: se envía sola cada mañana.</div>`
      : `<div class="mensaje info"><strong>Pausada.</strong> No se envía ningún correo hasta que pulses «Aprobar y activar».${plantilla.aprobada_en ? '' : ' Revisa el texto y envíate una prueba antes.'}</div>`;
    $('#b-fel-aprobar').classList.toggle('oculto', plantilla.activa);
    $('#b-fel-pausar').classList.toggle('oculto', !plantilla.activa);

    const proximos = (cli.data || []).map((c) => ({ c, d: proximoCumple(c.fecha_nacimiento) })).filter((x) => x.d != null && x.d <= 30).sort((a, b) => a.d - b.d);
    $('#l-cumples').innerHTML = proximos.map(({ c, d }) => {
      const problema = !c.email ? 'sin email' : c.recibe_felicitacion === false ? 'no quiere felicitación' : null;
      return `<li><div><strong>${esc(c.razon_social)}</strong><div class="meta">${fechaES(c.fecha_nacimiento).slice(0, 5)} · se le saluda como «${esc(Saludo.nombreSaludo(c))}»</div></div>
        <span class="etiqueta ${problema ? 'baja' : d === 0 ? 'aviso' : ''}">${problema || (d === 0 ? 'hoy' : `en ${d} días`)}</span></li>`;
    }).join('') || '<li>Nadie cumple años en los próximos 30 días.</li>';
    const nombres = new Map((clientes || []).map((c) => [c.id, c.razon_social]));
    $('#l-envios').innerHTML = (env.data || []).map((e) => `<li><div><strong>${esc(nombres.get(e.cliente_id) || 'Cliente')}</strong><div class="meta">${fechaHora(e.enviado_en)}${e.estado === 'error' ? ' · ' + esc(e.detalle) : ''}</div></div>
      <span class="etiqueta ${e.estado === 'enviado' ? 'activo' : 'baja'}">${e.estado}</span></li>`).join('') || '<li>Todavía no se ha enviado ninguna felicitación.</li>';
  }

  const textoCambiado = () => plantilla && ($('#f-plantilla').elements.asunto.value !== plantilla.asunto || $('#f-plantilla').elements.cuerpo.value !== plantilla.cuerpo);
  async function guardarPlantilla(extra = {}) {
    const f = $('#f-plantilla');
    const { error } = await sb.from('plantillas_correo').update({ asunto: f.elements.asunto.value.trim(), cuerpo: f.elements.cuerpo.value.trim(), ...extra }).eq('tipo', 'cumpleanos');
    if (error) throw error;
  }
  $('#f-plantilla').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const estaba = plantilla.activa && textoCambiado();
      await guardarPlantilla();
      aviso('#app-msg', 'ok', estaba ? 'Texto guardado. Como lo has cambiado, los envíos quedan pausados hasta que lo vuelvas a aprobar.' : 'Texto guardado.');
      await cargarFelicitaciones();
    } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
  });
  $('#b-fel-aprobar').addEventListener('click', async () => {
    try {
      await guardarPlantilla({ activa: true, aprobada_por: miId, aprobada_en: new Date().toISOString() });
      aviso('#app-msg', 'ok', 'Felicitaciones aprobadas y activadas. Saldrán solas cada mañana (cuando Brevo y el aviso diario estén configurados).');
      await cargarFelicitaciones();
    } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
  });
  $('#b-fel-pausar').addEventListener('click', async () => {
    const { error } = await sb.from('plantillas_correo').update({ activa: false }).eq('tipo', 'cumpleanos');
    if (error) return aviso('#app-msg', 'ko', errorTexto(error));
    aviso('#app-msg', 'ok', 'Envíos pausados.');
    await cargarFelicitaciones();
  });
  $('#b-fel-prueba').addEventListener('click', async (ev) => {
    const b = ev.target; b.disabled = true;
    try {
      if (textoCambiado()) await guardarPlantilla();
      const r = await llamarFuncion('felicitaciones', { modo: 'prueba' });
      aviso('#app-msg', 'ok', `Prueba enviada a ${r.enviado_a}. Revisa tu bandeja (y la carpeta de spam).`);
      await cargarFelicitaciones();
    } catch (e) { aviso('#app-msg', 'ko', errorTexto(e)); }
    b.disabled = false;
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
    await cargarFelicitaciones();
    const limite = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const [obl, tar, hechos] = await Promise.all([
      sb.from('obligaciones').select('id, cliente_id, modelo, ejercicio, periodo, fecha_limite').eq('estado', 'pendiente').lte('fecha_limite', limite).order('fecha_limite'),
      sb.from('tareas').select('id, cliente_id, accion, fecha, prioridad').eq('hecha', false).order('fecha'),
      sb.from('tramites').select('cliente_id, aviso, fecha')
    ]);
    const recs = await sb.from('recordatorios').select('id, cliente_id, titulo, fecha, aviso_dias, notas').eq('hecho', false).order('fecha');
    // Avisos ya atendidos (si aún no se ha ejecutado fase8.sql, no se oculta ninguno)
    const atendidos = new Set((hechos.error ? [] : hechos.data || []).filter((h) => h.aviso).map((h) => h.cliente_id + '|' + h.aviso));
    if (obl.error || tar.error) return aviso('#app-msg', 'ko', errorTexto(obl.error || tar.error));
    const activos = new Map(clientes.filter((c) => c.estado === 'activo').map((c) => [c.id, c]));
    const filas = [];
    const add = (cliente, dias, tipo, texto, hecho) => { if (!hecho || !atendidos.has(cliente.id + '|' + hecho.clave)) filas.push({ cliente, dias, tipo, texto, hecho }); };
    for (const c of activos.values()) {
      const dt = diasHasta(c.fin_tarifa_plana);
      if (dt != null && dt <= 90 && dt >= -30) add(c, dt, 'Tarifa plana', `Termina el ${fechaES(c.fin_tarifa_plana)}. Si prevé rendimientos netos inferiores al salario mínimo, puede pedir 12 meses más de cuota reducida (art. 38 ter de la Ley 20/2007 del Trabajo Autónomo, redacción del RDL 13/2022). Comprueba requisitos y plazo vigentes.`,
        { clave: 'tarifa_plana:' + c.fin_tarifa_plana, fecha: c.fin_tarifa_plana });
      const dc = diasHasta(certificados.get(c.id));
      if (dc != null && dc <= 60) add(c, dc, 'Certificado digital', dc < 0 ? `Caducado el ${fechaES(certificados.get(c.id))}.` : `Caduca el ${fechaES(certificados.get(c.id))}.`,
        { clave: 'certificado:' + certificados.get(c.id), fecha: certificados.get(c.id) });
      const traC = (hechos.error ? [] : hechos.data || []).filter((h) => h.cliente_id === c.id);
      avisosFicha(c, certificados.has(c.id), traC).forEach((f) => {
        const d = f.sinPlazo ? 0 : diasHasta(f.fecha);
        if (d <= 30) add(c, d, f.tipo, `${f.titulo}. ${f.detalle}`, { clave: f.clave, fecha: f.fecha, tituloHecho: f.tituloHecho });
      });
      const db = proximoCumple(c.fecha_nacimiento);
      if (db != null && db <= 30) add(c, db, 'Cumpleaños', db === 0 ? '¡Hoy es su cumpleaños!' : `Cumple años el ${fechaES(c.fecha_nacimiento).slice(0, 5)}. ${textoFelicitacion(c)}`);
    }
    (obl.data || []).forEach((o) => { const c = activos.get(o.cliente_id); if (c) add(c, diasHasta(o.fecha_limite), 'Obligación fiscal', `Modelo ${o.modelo} · ${o.periodo} ${o.ejercicio}: vence el ${fechaES(o.fecha_limite)}.`, { obligacion: o }); });
    (recs.error ? [] : recs.data || []).forEach((r) => { const c = activos.get(r.cliente_id), d = diasHasta(r.fecha);
      if (c && d <= (r.aviso_dias ?? 30)) add(c, d, 'Recordatorio', `${r.titulo}${r.notas ? ' · ' + r.notas : ''} (${d < 0 ? 'venció' : 'vence'} el ${fechaES(r.fecha)}).`, { recordatorio: r }); });
    (tar.data || []).forEach((t) => { const c = activos.get(t.cliente_id), d = t.fecha ? diasHasta(t.fecha) : 0;
      if (c && d <= 0) add(c, d, 'Tarea', `${t.accion} (${t.fecha ? 'prioridad ' + (t.prioridad || 'media') : 'sin fecha, prioridad ' + (t.prioridad || 'media')}).`, { tarea: t }); });
    filas.sort((a, b) => a.dias - b.dias);
    const GRUPO = { 'Revisión anual': 'Datos de la ficha', 'Sin certificado': 'Certificado digital' };
    const cuenta = (t) => filas.filter((f) => (GRUPO[f.tipo] || f.tipo) === t).length;
    $('#alertas-kpis').innerHTML = ['Obligación fiscal', 'Tarifa plana', 'Certificado digital', 'Datos de la ficha', 'Mercantil', 'Recordatorio', 'Tarea', 'Cumpleaños']
      .map((t) => `<div class="kpi${cuenta(t) && t !== 'Cumpleaños' ? ' alerta' : ''}"><div class="t">${t}</div><div class="v">${cuenta(t)}</div></div>`).join('');
    const cuando = (d) => (d < 0 ? `<span class="etiqueta baja">hace ${-d} días</span>` : d === 0 ? '<span class="etiqueta baja">hoy</span>' : `<span class="etiqueta ${d <= 15 ? 'aviso' : ''}">en ${d} días</span>`);
    filasAlertas = filas;
    $('#t-alertas').innerHTML = filas.map((f, i) => `<tr class="clic" data-id="${esc(f.cliente.id)}"><td>${cuando(f.dias)}</td><td><span class="etiqueta">${esc(f.tipo)}</span></td>
      <td><strong>${esc(f.cliente.razon_social)}</strong></td><td>${esc(f.texto)}</td>
      <td>${f.hecho ? `<button class="btn" type="button" style="white-space:nowrap" data-hecho="${i}">Ya está hecho</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5">No hay nada pendiente en los próximos 30 días.</td></tr>';
  }
  let filasAlertas = [];
  const masMeses = (iso, n) => { const [a, m, d] = iso.split('-').map(Number); const f = new Date(Date.UTC(a, m - 1 + n, d)); return f.toISOString().slice(0, 10); };
  const TITULO_HECHO = { 'Tarifa plana': 'Renovación de la tarifa plana solicitada', 'Certificado digital': 'Certificado digital renovado' };

  // «Marcar como hecho»: una fila con fecha, nota, documento opcional y, si toca, la nueva fecha.
  function abrirHecho(tr, f) {
    const sig = tr.nextElementSibling;
    if (sig && sig.classList.contains('fila-hecho')) { sig.remove(); return; }
    $$('#t-alertas .fila-hecho').forEach((x) => x.remove());
    const h = f.hecho;
    const titulo = h.tarea ? h.tarea.accion : h.recordatorio ? h.recordatorio.titulo : h.obligacion ? `Modelo ${h.obligacion.modelo} · ${h.obligacion.periodo} ${h.obligacion.ejercicio} presentado` : h.tituloHecho || TITULO_HECHO[f.tipo];
    const nuevaFecha = f.tipo === 'Tarifa plana' ? `<div class="campo"><label>Nueva fecha de fin, si se ha renovado</label><input name="nueva_fecha" type="date" value="${masMeses(h.fecha, 12)}"><div class="ayuda">La prórroga es de 12 meses más. Déjalo vacío si no se renueva.</div></div>`
      : f.tipo === 'Certificado digital' ? '<div class="campo"><label>Nueva fecha de caducidad</label><input name="nueva_fecha" type="date"></div>' : '';
    const fila = document.createElement('tr');
    fila.className = 'fila-hecho';
    fila.innerHTML = `<td colspan="5"><form class="rejilla" data-hecho-form="${filasAlertas.indexOf(f)}">
      <div class="campo"><label>Fecha en que se hizo</label><input name="fecha" type="date" value="${hoy()}" required></div>
      ${nuevaFecha}
      <div class="campo" style="grid-column:1/-1"><label>Qué se ha hecho</label><input name="titulo" maxlength="160" value="${esc(titulo)}" required></div>
      <div class="campo" style="grid-column:1/-1"><label>${h.obligacion ? 'Justificante (PDF), opcional' : 'Documento (PDF o imagen), opcional'}</label><input name="archivo" type="file" accept=".pdf,application/pdf,image/*"></div>
      ${h.obligacion ? '' : `<label class="casilla" style="grid-column:1/-1"><input type="checkbox" name="visible" ${f.tipo === 'Tarifa plana' ? 'checked' : ''}> Que el cliente lo vea en su portal («Mis impuestos», trámites)</label>`}
      <div class="fila-botones" style="grid-column:1/-1"><button class="btn btn-oro" type="submit">Guardar como hecho</button><button class="btn" type="button" data-hecho-cancelar="1">Cancelar</button></div>
    </form></td>`;
    tr.after(fila);
  }

  async function guardarHecho(form) {
    const f = filasAlertas[Number(form.dataset.hechoForm)], h = f.hecho, cid = f.cliente.id;
    const v = (k) => (form.elements[k] ? form.elements[k].value.trim() : '');
    const archivo = form.elements.archivo.files[0];
    let ruta = null;
    try {
      if (h.obligacion) {
        if (archivo) {
          if (archivo.size > 20 * 1024 * 1024) throw new Error('El documento supera 20 MB.');
          ruta = `${cid}/declaraciones/${h.obligacion.ejercicio}/${Date.now()}-modelo-${h.obligacion.modelo}-${h.obligacion.periodo}.${extension(archivo)}`;
          const up = await sb.storage.from('documentos').upload(ruta, archivo, { contentType: archivo.type || 'application/pdf', upsert: false });
          if (up.error) throw up.error;
        }
        const cambios = { estado: 'presentada', fecha_presentacion: v('fecha') || hoy() };
        if (ruta) cambios.justificante_path = ruta;
        const { error } = await sb.from('obligaciones').update(cambios).eq('id', h.obligacion.id);
        if (error) throw error;
        ruta = null;
        aviso('#app-msg', 'ok', 'Obligación marcada como presentada.' + (archivo ? ' Para que el cliente la vea con su resultado, súbela también en «Impuestos y fiscalidad».' : ''));
      } else {
        if (h.tarea) { const { error } = await sb.from('tareas').update({ hecha: true }).eq('id', h.tarea.id); if (error) throw error; }
        if (h.recordatorio) { const { error } = await sb.from('recordatorios').update({ hecho: true, hecho_en: v('fecha') || hoy() }).eq('id', h.recordatorio.id); if (error) throw error; }
        ruta = await subirTramite(cid, archivo);
        if (h.clave || ruta) {
          const { error } = await sb.from('tramites').insert({ cliente_id: cid, tipo: f.tipo === 'Tarifa plana' ? 'seguridad_social' : 'otro', titulo: v('titulo') || TITULO_HECHO[f.tipo] || 'Trámite hecho',
            fecha: v('fecha') || hoy(), archivo_path: ruta, visible_cliente: Boolean(form.elements.visible && form.elements.visible.checked), aviso: h.clave || null });
          if (error) throw /tramites/.test(error.message || '') ? new Error('No se pudo guardar el aviso como hecho. Inténtalo de nuevo.') : error;
          ruta = null;
        }
        const nueva = v('nueva_fecha');
        if (nueva && f.tipo === 'Tarifa plana') {
          const { error } = await sb.from('clientes').update({ fin_tarifa_plana: nueva }).eq('id', cid);
          if (error) throw error;
          f.cliente.fin_tarifa_plana = nueva;
        }
        if (nueva && f.tipo === 'Certificado digital') {
          const { error } = await sb.from('certificados_digitales').update({ fecha_caducidad: nueva }).eq('cliente_id', cid).eq('fecha_caducidad', h.fecha);
          if (error) throw error;
          certificados.set(cid, nueva);
        }
        aviso('#app-msg', 'ok', `Hecho: ${v('titulo') || f.tipo}. ` + (h.clave || ruta ? 'Queda apuntado en los trámites del cliente' + (form.elements.visible && form.elements.visible.checked ? ', visible en su portal.' : '.') : ''));
      }
      await cargarAlertas();
    } catch (e) {
      if (ruta) await sb.storage.from('documentos').remove([ruta]);
      aviso('#app-msg', 'ko', errorTexto(e));
    }
  }

  $('#t-alertas').addEventListener('click', (ev) => {
    if (ev.target.closest('.fila-hecho')) { if (ev.target.dataset.hechoCancelar) ev.target.closest('.fila-hecho').remove(); return; }
    const bh = ev.target.closest('[data-hecho]');
    if (bh) { abrirHecho(bh.closest('tr'), filasAlertas[Number(bh.dataset.hecho)]); return; }
    const tr = ev.target.closest('tr[data-id]'); if (tr) abrirFicha(tr.dataset.id);
  });
  $('#t-alertas').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const b = ev.submitter; if (b) b.disabled = true;
    guardarHecho(ev.target).finally(() => { if (b) b.disabled = false; });
  });

  comprobarSesion();
})();
