/*
 * Subvenciones para empresas y autónomos · Negocios con Claridad
 * -------------------------------------------------------------
 * Lee la Base de Datos Nacional de Subvenciones (BDNS, Ministerio de Hacienda), que recoge
 * TODAS las convocatorias de ayudas públicas de España: estatales, autonómicas y locales.
 * API pública: https://www.infosubvenciones.es/bdnstrans/api/convocatorias/busqueda
 *   tipoAdministracion=C → Estado · tipoAdministracion=A → comunidades autónomas.
 * Solo se quedan las que interesan a empresas y autónomos (no a ayuntamientos, asociaciones,
 * fundaciones o particulares) y, de las autonómicas, las de la comunidad del cliente.
 * Funciones puras: se prueban en tests/worker.test.mjs.
 */

export const API_BDNS = 'https://www.infosubvenciones.es/bdnstrans/api/convocatorias/busqueda';
/** Palabras con las que se buscan en la BDNS las convocatorias para empresas y autónomos. */
export const PALABRAS_BUSQUEDA = ['pymes', 'autónomos', 'empresas', 'emprendedores', 'contratación', 'digitalización'];
export const urlBdns = (tipo, palabra, tam = 60) => `${API_BDNS}?page=0&pageSize=${tam}&tipoAdministracion=${tipo}`
  + (palabra ? `&descripcion=${encodeURIComponent(palabra)}&descripcionTipoBusqueda=1` : '') + '&order=fechaRecepcion&direccion=desc';
export const urlConvocatoria = (n) => `https://www.infosubvenciones.es/bdnstrans/GE/es/convocatorias/${encodeURIComponent(n)}`;

/** Las 17 comunidades y 2 ciudades autónomas, con cómo aparecen en la BDNS. */
export const PATRONES_CCAA = [
  ['Andalucía', /andaluc/], ['Aragón', /arag[oó]n/], ['Canarias', /canarias/], ['Cantabria', /cantabria/],
  ['Castilla y León', /castilla y le[oó]n/], ['Castilla-La Mancha', /castilla.{0,3}la mancha/], ['Cataluña', /catalu[nñ]a|catalunya/],
  ['Ceuta', /ceuta/], ['Comunidad de Madrid', /madrid/], ['Comunidad Foral de Navarra', /navarra/],
  ['Comunitat Valenciana', /valencia/], ['Extremadura', /extremadura/], ['Galicia', /galicia/], ['Illes Balears', /balears|baleares/],
  ['La Rioja', /rioja/], ['Melilla', /melilla/], ['País Vasco', /pa[ií]s vasco|euskadi/], ['Principado de Asturias', /asturias/],
  ['Región de Murcia', /murcia/]
];
/** Nombre oficial de la comunidad a partir de un texto («COMUNITAT VALENCIANA», «Valencia», «Murcia»…). */
export function comunidadDe(texto) {
  const t = String(texto || '').toLowerCase();
  const hit = PATRONES_CCAA.find(([, re]) => re.test(t));
  return hit ? hit[0] : null;
}

// Ayudas que interesan a empresas y autónomos, y las que no (mismas reglas que el motor de noticias).
const AYUDA_EMPRESA = /empresa|pyme|aut[oó]nom|emprend|trabajo aut[oó]nomo|cuenta propia|comerci|industri|digitali|contrataci[oó]n|fomento del empleo|creaci[oó]n de empleo|econom[ií]a social|cooperativ|hosteler|turism|artesan|exporta|internacionaliza|innovaci[oó]n|i\+d|kit digital|eficiencia energ[eé]tica|autoconsumo|start ?up|relevo generacional|inversi[oó]n productiva|competitividad|sociedades laborales/i;
const AYUDA_NO = /ayuntamiento|entidades locales|municipios|asociaciones?\b|entidades sin [aá]nimo|fundaci[oó]n|universidad|investigador|tesis|becas?\b|premios?\b|deportiv|federaci|club|alumnado|estudiantes|familias|vivienda habitual|cofrad|parroquia|di[oó]cesis|ong\b|subvenci[oó]n (?:directa|nominativa|nominada) (?:a|al|a la) |concesi[oó]n directa|nominativa|corporaciones locales|entidades? locales|reafianzamiento|anticipo reembolsable|uni[oó]n temporal de empresas|empresas circenses|buques pesqueros|jubilaci[oó]n|mozambique|bolivia|per[uú]\b|senegal|marruecos|colombia|ecuador|guatemala|honduras|paraguay|filipinas|mauritania|cooperaci[oó]n (?:internacional|al desarrollo)|certamen/i;

// Organismos cuyas convocatorias no son para empresas españolas (cooperación al desarrollo).
const ORGANISMO_NO = /asuntos exteriores|cooperaci[oó]n internacional/i;
export function esParaEmpresas(titulo, organismo = '') {
  const t = String(titulo || '');
  return AYUDA_EMPRESA.test(t) && !AYUDA_NO.test(t) && !ORGANISMO_NO.test(String(organismo || ''));
}

const limpiar = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const capitalizar = (s) => { const t = limpiar(s); return t && t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; };
// Nombres de organismos en mayúsculas → «Ministerio de Industria y Turismo» (siglas cortas como IDAE se quedan igual).
const PEQUENAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'para', 'por', 'a', 'al', 'con']);
const SIGLAS = /^(?:[A-ZÑ]{2,4}|[A-ZÑ]+[.+][A-ZÑ.+]*|ENISA|IVACE|LABORA|ICEX|CDTI|SEPE|IGAPE|SPRI|ACCIÓ|IDAE)$/;
const nombrePropio = (s) => { const t = limpiar(s); if (!t || t !== t.toUpperCase()) return t;
  return t.split(' ').map((w, i) => SIGLAS.test(w.replace(/[(),;:]/g, '')) && !PEQUENAS.has(w.toLowerCase()) ? w
    : PEQUENAS.has(w.toLowerCase()) && i > 0 ? w.toLowerCase() : w.charAt(0) + w.slice(1).toLowerCase()).join(' '); };

/** Convocatorias de la respuesta de la BDNS → lista limpia. */
export function convocatorias(datos) {
  const lista = datos && Array.isArray(datos.content) ? datos.content : [];
  return lista.filter((c) => c && c.numeroConvocatoria && c.descripcion).map((c) => {
    const nivel = String(c.nivel1 || '').toUpperCase();
    return {
      id: String(c.numeroConvocatoria),
      titulo: capitalizar(c.descripcion),
      fecha: /^\d{4}-\d{2}-\d{2}/.test(c.fechaRecepcion || '') ? c.fechaRecepcion.slice(0, 10) : null,
      ambito: nivel === 'ESTADO' ? 'Estatal' : nivel === 'AUTONOMICA' ? (comunidadDe(c.nivel2) || nombrePropio(c.nivel2)) : nombrePropio(c.nivel2),
      nivel: nivel === 'ESTADO' ? 'estatal' : nivel === 'AUTONOMICA' ? 'autonomica' : 'otra',
      comunidad: nivel === 'AUTONOMICA' ? comunidadDe(c.nivel2) : null,
      organismo: [c.nivel2, c.nivel3].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).map(nombrePropio).join(' · '),
      url: urlConvocatoria(c.numeroConvocatoria)
    };
  });
}

/** Estatales + autonómicas de la comunidad indicada, solo para empresas/autónomos, sin repetir, más recientes primero. */
export function filtrar(estatales, autonomicas, comunidad, max = 40, hoy = new Date().toISOString().slice(0, 10)) {
  const ccaa = comunidadDe(comunidad);
  // Solo convocatorias publicadas en los últimos 12 meses (las antiguas suelen estar cerradas).
  const desde = new Date(Date.parse(hoy) - 365 * 864e5).toISOString().slice(0, 10);
  const vale = (s) => s.fecha && s.fecha >= desde && esParaEmpresas(s.titulo, s.organismo);
  const vistas = new Set();
  const unica = (s) => { const k = s.titulo.toLowerCase().slice(0, 120); if (vistas.has(k)) return false; vistas.add(k); return true; };
  const reciente = (a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''));
  const est = estatales.filter((s) => s.nivel === 'estatal' && vale(s)).sort(reciente).filter(unica).slice(0, max);
  const aut = ccaa ? autonomicas.filter((s) => s.nivel === 'autonomica' && s.comunidad === ccaa && vale(s)).sort(reciente).filter(unica).slice(0, max) : [];
  return { comunidad: ccaa, estatales: est, autonomicas: aut };
}

/** Palabras de la actividad del cliente que aparecen en el título (para marcar «encaja con tu actividad»). */
const VACIAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'para', 'por', 'con', 'otros', 'otras', 'servicios', 'actividades', 'actividad', 'venta', 'comercio', 'sin', 'n.c.o.p', 'ncop', 'a', 'al']);
export function palabrasActividad(descripciones) {
  return [...new Set((descripciones || []).join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/[^a-zñ0-9]+/).filter((p) => p.length >= 5 && !VACIAS.has(p)))];
}
export function encaja(titulo, palabras) {
  const t = String(titulo || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return (palabras || []).some((p) => t.includes(p.slice(0, Math.max(5, p.length - 2))));
}
