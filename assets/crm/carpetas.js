/*
 * Subida de carpetas de impuestos · Negocios con Claridad
 * ---------------------------------------------------------
 * Lógica pura (sin pantalla): a partir de la ruta del archivo dentro de la carpeta
 * (p. ej. «Clientes/Ana Ruiz/IMPUESTOS 2026/2 T 2026/IVA 2T.pdf») y del texto del PDF
 * (sacado en el navegador con pdf.js, sin IA), decide qué es cada documento:
 *   declaración · justificante de pago · solicitud o concesión de aplazamiento/fraccionamiento
 *   · 036 · otro (no se publica sin revisar).
 * El NIF solo se usa en memoria para saber de qué cliente es; nunca se guarda.
 */
(function (root, factory) {
  const api = factory(root && root.Justificante ? root.Justificante : (typeof require === 'function' ? require('./justificante.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Carpetas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Justificante) {
  'use strict';

  const sinAcentos = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const plano = (s) => sinAcentos(s).toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();

  // Palabras de los nombres de archivo o carpeta → modelo
  const PALABRAS_MODELO = [[/\b(iva|303)\b/, '303'], [/\b390\b/, '390'], [/\b(renta|100)\b/, '100'], [/\b(sociedades|200)\b/, '200'], [/\b202\b/, '202'],
    [/\b130\b/, '130'], [/\b131\b/, '131'], [/\b111\b/, '111'], [/\b115\b/, '115'], [/\b190\b/, '190'], [/\b180\b/, '180'], [/\b347\b/, '347'], [/\b349\b/, '349'],
    [/\b(036|037|censal)\b/, '036']];

  /** Lo que dicen la ruta y el nombre: ejercicio, periodo, modelo y la carpeta del cliente. */
  function pistasRuta(ruta) {
    const partes = String(ruta || '').split('/').filter(Boolean);
    const archivo = partes.pop() || '';
    const p = { archivo, carpetas: partes, ejercicio: null, periodo: null, modelo: null, carpetaCliente: null };
    const todo = plano(partes.concat(archivo.replace(/\.[a-z0-9]{1,5}$/i, '')).join(' / '));
    const nombre = plano(archivo.replace(/\.[a-z0-9]{1,5}$/i, ''));
    // Periodo: «2 T 2026», «2T», «2º trimestre», «4T»… (el nombre del archivo manda sobre la carpeta)
    for (const s of [nombre, ...partes.map(plano).reverse()]) {
      const t = s.match(/\b([1-4])\s*(?:o\s*)?t(?:rimestre)?\b/);
      if (t) { p.periodo = t[1] + 'T'; break; }
      if (/\b(anual|resumen anual|renta)\b/.test(s)) { p.periodo = '0A'; break; }
    }
    const anos = [...todo.matchAll(/\b(20\d\d)\b/g)].map((m) => Number(m[1]));
    if (anos.length) p.ejercicio = anos[anos.length - 1];
    for (const [re, m] of PALABRAS_MODELO) if (re.test(nombre)) { p.modelo = m; break; }
    // Carpeta del cliente: la que va después de «Clientes»; si no, la primera que no sea de impuestos ni de periodo.
    const i = partes.findIndex((x) => /^clientes?$/i.test(sinAcentos(x).trim()));
    const candidatas = i >= 0 ? partes.slice(i + 1) : partes;
    p.carpetaCliente = candidatas.find((x) => !/impuesto|trimestre|^\s*[1-4]\s*t\b|^20\d\d$|declaraci|modelo/i.test(sinAcentos(x))) || null;
    return p;
  }

  /** NIF/NIE/CIF que aparecen en el texto, sin contar el del presentador (la asesora). */
  function nifsDe(texto) {
    const lineas = String(texto || '').split('\n').filter((l) => !/presentador/i.test(l));
    const re = /\b([0-9XYZ]\d{7}[A-Z]|[A-HJ-NP-SUVW]\d{7}[0-9A-J])\b/g;
    return [...new Set(lineas.flatMap((l) => [...l.toUpperCase().matchAll(re)].map((m) => m[1])))];
  }

  /** ¿El nombre de la carpeta es este cliente? Todas las palabras de la carpeta (de 3 letras o más) están en la razón social. */
  function coincideNombre(carpeta, razonSocial) {
    const pal = plano(carpeta).split(' ').filter((x) => x.length >= 3);
    const rs = new Set(plano(razonSocial).split(' '));
    return pal.length > 0 && pal.every((x) => rs.has(x));
  }

  const ETIQUETA = { declaracion: 'Declaración', pago: 'Justificante de pago', solicitud_aplazamiento: 'Solicitud de aplazamiento o fraccionamiento',
    concesion_aplazamiento: 'Concesión de aplazamiento o fraccionamiento', censal: 'Trámite censal (036)', otro: 'Otro documento' };

  /**
   * Clasifica un PDF. texto puede ser '' (PDF escaneado): entonces se decide solo por el nombre.
   * Devuelve { clase, modelo, ejercicio, periodo, fecha, tipo_resultado, importe, titulo, resumen, faltan[] }.
   */
  function clasificar(texto, ruta, modelosValidos) {
    const pista = pistasRuta(ruta);
    const nombre = plano(pista.archivo);
    const t = sinAcentos(texto || '').replace(/\s+/g, ' ');
    const r = texto ? Justificante.leer(texto, modelosValidos) : { faltan: [] };
    let clase = null;
    // 1) El nombre que le pone la asesora manda
    if (/fraccion|aplaza/.test(nombre)) clase = /con[cs]e[cs]i|acuerdo|resoluci|concedid|aprobad/.test(nombre) ? 'concesion_aplazamiento' : 'solicitud_aplazamiento';
    else if (/(justificante|comprobante|recibo|carta)\s*(de\s*)?pago|\bpago\b|\bnrc\b/.test(nombre)) clase = 'pago';
    // 2) Si no, el texto
    if (!clase && texto) {
      if (/acuerdo de concesion|concesion de(?:l)? (?:aplazamiento|fraccionamiento)/i.test(t)) clase = 'concesion_aplazamiento';
      else if (/^(?:(?!presentacion de la declaracion).)*solicitud de (?:aplazamiento|fraccionamiento)/i.test(t) && !/informacion de la presentacion de la declaracion/i.test(t)) clase = 'solicitud_aplazamiento';
      else if ((r.modelo === '036' || r.modelo === '037') || /declaracion censal/i.test(t)) clase = 'censal';
      else if (/informacion de la presentacion de la declaracion/i.test(t) || (r.modelo && r.ejercicio && r.periodo && r.tipo_resultado)) clase = 'declaracion';
      else if (/justificante de pago|\bN\.?R\.?C\.?\b|numero de referencia completo/i.test(t)) clase = 'pago';
    }
    if (!clase) clase = pista.modelo === '036' ? 'censal' : 'otro';

    const d = { clase, etiqueta: ETIQUETA[clase], archivo: pista.archivo, carpetaCliente: pista.carpetaCliente,
      modelo: (clase === 'declaracion' && r.modelo) || pista.modelo || r.modelo || null,
      ejercicio: r.ejercicio || pista.ejercicio || null, periodo: r.periodo || pista.periodo || null,
      fecha: r.fecha_presentacion || null, tipo_resultado: r.tipo_resultado || null, importe: r.importe != null ? r.importe : null, faltan: [] };
    if (clase === 'declaracion') {
      if (r.modelo && r.modelo_no_listado) d.modelo = 'otro';
      if (d.modelo && ['100', '200', '390', '347', '190', '180', '184', '232', '714', '720'].includes(d.modelo)) d.periodo = '0A';
      ['modelo', 'ejercicio', 'periodo', 'tipo_resultado'].forEach((k) => { if (d[k] == null) d.faltan.push(k); });
      if (d.importe == null && d.tipo_resultado === 'cero') d.importe = 0;
      d.saldo_a_favor = Boolean(r.saldo_a_favor);
    } else if (clase === 'censal') {
      const c = texto ? Justificante.leer036(texto) : null;
      d.titulo = c && c.modelo ? c.titulo : 'Modelo 036';
      d.resumen = c ? c.resumen : '';
      d.fecha = (c && c.fecha_presentacion) || d.fecha;
      d.lectura036 = c;
      d.modelo = (c && c.modelo) || '036';
    } else {
      const quePer = [d.modelo && 'modelo ' + d.modelo, d.periodo && d.ejercicio ? `${d.periodo === '0A' ? 'anual' : d.periodo} ${d.ejercicio}` : d.ejercicio].filter(Boolean).join(' · ');
      d.titulo = clase === 'otro' ? pista.archivo.replace(/\.[a-z0-9]{1,5}$/i, '') : ETIQUETA[clase] + (quePer ? ' · ' + quePer : '');
      if (!d.fecha) {   // primera fecha dd/mm/aaaa o dd-mm-aaaa del texto
        const f = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d)\b/);
        if (f) { const x = new Date(Date.UTC(+f[3], +f[2] - 1, +f[1])); if (x.getUTCDate() === +f[1]) d.fecha = x.toISOString().slice(0, 10); }
      }
    }
    return d;
  }

  // ---------------------------------------------------------------------------
  // Vista por trimestres (CRM y portal): ejercicio → 1T, 2T, 3T, 4T y anual
  // ---------------------------------------------------------------------------
  const ESC = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fechaES = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
  const eur = (v) => Number(v || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, useGrouping: 'always' });
  /** Trimestre en que se presenta: meses al suyo; pagos fraccionados del 202 (abril, octubre, diciembre) a 2T y 4T. */
  function trimestreDe(periodo) {
    const p = String(periodo || '');
    if (/^[1-4]T$/.test(p) || p === '0A') return p;
    if (/^(0[1-9]|1[0-2])$/.test(p)) return Math.ceil(Number(p) / 3) + 'T';
    return { '1P': '2T', '2P': '4T', '3P': '4T' }[p] || 'otros';
  }
  const BLOQUES = [['1T', '1.er trimestre'], ['2T', '2.º trimestre'], ['3T', '3.er trimestre'], ['4T', '4.º trimestre'], ['0A', 'Declaraciones anuales'], ['otros', 'Otros documentos del año']];
  const ETIQ_TRAMITE = { pago: 'Justificante de pago', aplazamiento: 'Aplazamiento o fraccionamiento', otro: 'Documento' };

  /**
   * HTML de un ejercicio por trimestres. o = { modelos, resultados, asesora (bool), yo (id del usuario, portal) }.
   * Los botones llevan data-decl-pdf / data-tram-doc (y, en el CRM, publicar, retirar y borrar).
   */
  function htmlTrimestres(decl, tram, ano, o) {
    const M = o.modelos || {}, R = o.resultados || {};
    const ds = decl.filter((d) => Number(d.ejercicio) === Number(ano));
    const ts = tram.filter((t) => Number(t.ejercicio) === Number(ano) && ['pago', 'aplazamiento', 'otro'].includes(t.tipo));
    const orden = (a, b) => String(a.modelo || '').localeCompare(String(b.modelo || '')) || String(a.periodo || '').localeCompare(String(b.periodo || ''));
    return '<div class="trimestres">' + BLOQUES.map(([k, titulo]) => {
      const d = ds.filter((x) => trimestreDe(x.periodo) === k).sort(orden);
      const t = ts.filter((x) => trimestreDe(x.periodo) === k).sort(orden);
      if (!d.length && !t.length && (k === '0A' || k === 'otros')) return '';
      const filas = d.map((x) => {
        const m = M[x.modelo] || M.otro || {};
        const res = x.tipo_resultado ? `${ESC(R[x.tipo_resultado] || x.tipo_resultado)}${x.tipo_resultado !== 'cero' && Number(x.importe) ? ' ' + eur(x.importe) : ''}` : '';
        const per = /^(0[1-9]|1[0-2])$/.test(x.periodo) ? ' · mes ' + x.periodo : /P$/.test(x.periodo) ? ' · ' + x.periodo : '';
        return `<li><div><strong>Modelo ${ESC(x.modelo)}</strong> · ${ESC(m.nombre || '')}${per}
          <div class="meta"><span class="etiqueta activo">presentada${x.fecha_presentacion ? ' el ' + fechaES(x.fecha_presentacion) : ''}</span>${res ? ' · ' + res : ''}${o.asesora && x.estado !== 'publicada' ? ' <span class="etiqueta borrador">borrador</span>' : ''}${x.origen === 'cliente' ? ' <span class="etiqueta aviso">subida por el cliente</span>' : ''}</div>
          ${x.nota_cliente ? `<div class="meta"><strong>${o.asesora ? 'Nota para el cliente' : 'Tu asesora'}:</strong> <span data-auto>${ESC(x.nota_cliente)}</span></div>` : ''}</div>
          <div class="fila-botones">${x.archivo_path ? `<button class="btn" type="button" data-decl-pdf="${ESC(x.id)}">${o.asesora ? 'PDF' : 'Descargar'}</button>` : ''}
          ${o.asesora ? (x.estado === 'publicada' ? `<button class="btn" type="button" data-decl-retirar="${ESC(x.id)}">Retirar</button>` : `<button class="btn btn-oro" type="button" data-decl-publicar="${ESC(x.id)}">Publicar</button>`) + `<button class="btn btn-peligro" type="button" data-decl-borrar="${ESC(x.id)}">Borrar</button>`
            : (x.origen === 'cliente' && o.yo && x.creado_por === o.yo ? `<button class="btn btn-peligro" type="button" data-decl-borrar="${ESC(x.id)}">Borrar</button>` : '')}</div></li>`;
      }).concat(t.map((x) => `<li class="doc-extra"><div>${ESC(ETIQ_TRAMITE[x.tipo] || 'Documento')}${x.modelo ? ' · modelo ' + ESC(x.modelo) : ''}
          <div class="meta">${ESC(x.titulo)}${x.fecha ? ' · ' + fechaES(x.fecha) : ''}${o.asesora && !x.visible_cliente ? ' <span class="etiqueta borrador">solo tú</span>' : ''}</div></div>
          <div class="fila-botones">${x.archivo_path ? `<button class="btn" type="button" data-tram-doc="${ESC(x.id)}">${o.asesora ? 'Documento' : 'Descargar'}</button>` : ''}${o.asesora ? `<button class="btn btn-peligro" type="button" data-tram-borrar="${ESC(x.id)}">Borrar</button>` : ''}</div></li>`));
      return `<section class="trimestre"><h4>${titulo} ${ESC(ano)}</h4>` + (filas.length ? `<ul class="lista-simple">${filas.join('')}</ul>` : '<p class="meta">Sin documentos.</p>') + '</section>';
    }).join('') + '</div>';
  }

  /** Años con algo subido, del más reciente al más antiguo. */
  const ejercicios = (decl, tram) => [...new Set([...decl, ...tram].map((x) => Number(x.ejercicio)).filter(Boolean))].sort((a, b) => b - a);

  return { pistasRuta, nifsDe, coincideNombre, clasificar, ETIQUETA, trimestreDe, htmlTrimestres, ejercicios };
});
