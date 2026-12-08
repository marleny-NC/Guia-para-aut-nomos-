/*
 * Sectores de actividad · Negocios con Claridad
 * ----------------------------------------------
 * Regla de la asesora (5-12-2026): a cada cliente solo le llegan las noticias y subvenciones
 * que le competen por su actividad (CNAE), para no convertirlo en spam.
 *
 * Aquí se decide, por el TÍTULO de una noticia o convocatoria, a qué sectores va dirigida
 * y qué códigos CNAE (o el principio del código) les corresponden. Si un título no nombra
 * ningún sector, la publicación es general.
 *
 * La usan el motor de noticias (Worker), el CRM y el portal (navegador).
 */
(function (raiz) {
  // [id, nombre, inicio de los códigos CNAE, palabras del título]
  const SECTORES = [
    ['agrario', 'Agricultura, ganadería y pesca', ['01', '02', '03'], /agr[ií]col|agrari|ganader|ganado\b|explotaciones? agr|cultivo|regad[ií]o|pesca\b|pesquer|acuicultura|forestal|apicult|viticult|vitivin/],
    ['alimentacion', 'Industria alimentaria', ['10', '11'], /agroaliment|industrias? aliment|transformaci[oó]n de productos agr|bodegas?\b|almazara|panader[ií]a industrial/],
    ['vidrio', 'Vidrio', ['231', '4673'], /vidri|cristaler[ií]a/],
    ['industria', 'Industria', ['1', '2', '30', '31', '32', '33'], /\bindustria(?:s|l|les)?\b(?! y (?:turismo|comercio))|manufactur|sector industrial|f[aá]bricas?\b/],
    ['energia', 'Energía', ['35'], /sector energ[eé]tico|producci[oó]n de energ[ií]a|comercializadoras? de (?:electricidad|energ)|instalaciones? fotovolt|autoconsumo/],
    ['construccion', 'Construcción', ['41', '42', '43'], /construcci[oó]n\b(?! de (?:la|una) )|constructoras?|obras? (?:p[uú]blicas|de edificaci)|edificaci[oó]n|rehabilitaci[oó]n de (?:edificios|viviendas)|reformas? de vivienda/],
    ['automocion', 'Vehículos y talleres', ['45'], /talleres? (?:de reparaci|mec[aá]nic)|automoci[oó]n|concesionari|veh[ií]culos? de motor/],
    ['comercio', 'Comercio', ['45', '46', '47'], /comercio(?:s)? (?:minorista|local|de proximidad|urbano|al por menor|ambulante)|peque[ñn]o comercio|establecimientos? comerciales|sector comercial|comerciantes/],
    ['online', 'Venta a distancia y por internet', ['4791'], /comercio electr[oó]nico|venta (?:a distancia|online|por internet)|e-?commerce|marketplace/],
    ['tabaco', 'Estancos', ['4726'], /tabaco|expendedur[ií]as?|estancos?\b/],
    ['transporte', 'Transporte y logística', ['49', '50', '51', '52', '53'], /transport(?:e|istas?) (?:de mercanc|por carretera|de viajeros|discrecional|mar[ií]timo|a[eé]reo)|\btaxis?\b|\bVTC\b|log[ií]stic|mensajer[ií]a/],
    ['hosteleria', 'Hostelería', ['55', '56'], /hosteler|restauraci[oó]n\b|restaurantes?|\bbares\b|cafeter[ií]as?|alojamientos? tur[ií]stic|hoteles?\b|apartamentos? tur[ií]stic|viviendas? (?:de uso )?tur[ií]stic/],
    ['turismo', 'Turismo', ['55', '56', '79'], /\bturism|tur[ií]stic|agencias? de viaje/],
    ['tecnologia', 'Tecnología e informática', ['58', '62', '63'], /empresas? tecnol[oó]gic|desarrollo de software|programaci[oó]n inform|sector tic\b|telecomunicaci|ciberseguridad|startups?|empresas? emergentes/],
    ['audiovisual', 'Cultura, artes y audiovisual', ['59', '60', '90', '91'], /audiovisual|cinematogr|artes esc[eé]nicas|espect[aá]culos?|m[uú]sica|industrias? culturales|creaci[oó]n art[ií]stica|editorial|libro\b/],
    ['finanzas', 'Banca y seguros', ['64', '65', '66'], /entidades de cr[eé]dito|entidades financieras|aseguradoras|mediadores de seguros|corredur[ií]as?/],
    ['inmobiliario', 'Inmobiliario y alquileres', ['68'], /inmobiliari|arrendamientos? (?:de vivienda|urbanos)|alquiler de vivienda|propietarios? de viviendas/],
    ['profesionales', 'Servicios profesionales', ['69', '70', '71', '72', '73', '74'], /asesor(?:es|[ií]as?) (?:fiscal|contable|laboral)|gestor(?:es|[ií]as) administrativ|abogad|procurador|notari|arquitect|ingenier[ií]as?\b|consultor[ií]a|publicidad|agencias? de marketing|dise[ñn]o gr[aá]fico|traductor|profesionales colegiados/],
    ['eventos', 'Eventos, congresos y ferias', ['8230', '9329'], /\beventos?\b|congresos?|ferias?\b|convenciones|wedding|bodas?\b/],
    ['educacion', 'Educación y formación', ['85'], /academias?|centros? de formaci[oó]n|centros? educativ|ense[ñn]anza|escuelas? infantil|autoescuela/],
    ['sanidad', 'Sanidad y cuidados', ['75', '86', '87', '88', '4773', '4774'], /sanitari|cl[ií]nicas?|farmac|odontol|fisioterap|psic[oó]log|veterinari|dependencia|residencias? de mayores|cuidado de personas/],
    ['deporte', 'Deporte', ['931'], /gimnasios?|instalaciones deportivas|clubes deportivos|entrenadores? personal/],
    ['estetica', 'Estética, belleza y bienestar', ['9602', '9604', '9609', '9699', '9621', '9622', '9623'], /peluquer|est[eé]tica|belleza|tatuaj|piercing|centros? de bienestar|spa\b|masaj|manicur|cosm[eé]tic/]
  ];

  const sinAcentos = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  /** Sectores que nombra un título (lista de ids). Vacía = publicación general. */
  function sectoresDe(titulo) {
    const t = String(titulo || '').toLowerCase();
    return SECTORES.filter((s) => s[3].test(t)).map((s) => s[0]);
  }

  /** Inicios de CNAE de unos sectores (sin repetir). */
  function cnaesDe(ids) {
    const fuera = new Set();
    for (const s of SECTORES) if (ids.includes(s[0])) for (const c of s[2]) fuera.add(c);
    return [...fuera];
  }

  /** ¿Algún CNAE del cliente empieza por alguno de estos inicios? */
  function cnaeEncaja(inicios, cnaesCliente) {
    const propios = (cnaesCliente || []).map((c) => String(c || '').replace(/\D/g, '')).filter(Boolean);
    return (inicios || []).some((i) => propios.some((c) => c.startsWith(i)));
  }

  /**
   * Sectores de un cliente: por sus CNAE y, si no los tiene, por el texto de su sector
   * y de sus actividades («Tatuajes» → estética; «Vidrio» → vidrio).
   */
  function sectoresCliente(cnaesCliente, textos) {
    const ids = new Set();
    for (const s of SECTORES) if (cnaeEncaja(s[2], cnaesCliente)) ids.add(s[0]);
    const t = (textos || []).filter(Boolean).join(' ').toLowerCase();
    for (const s of SECTORES) if (t && s[3].test(t)) ids.add(s[0]);
    if (/bienestar|tatu/.test(sinAcentos(t))) ids.add('estetica');
    if (/organizacion (?:de )?eventos|congres/.test(sinAcentos(t))) ids.add('eventos');
    if (/servicios profesionales/.test(sinAcentos(t))) ids.add('profesionales');
    if (/^comercio|\bcomercio\b/.test(sinAcentos(t))) ids.add('comercio');
    return [...ids];
  }

  /**
   * ¿Le compete a este cliente una ayuda o noticia con este título?
   * Sin sector en el título: sí (es general). Con sector: solo si es el suyo.
   */
  function competeA(titulo, sectoresDelCliente) {
    const s = sectoresDe(titulo);
    return !s.length || s.some((x) => (sectoresDelCliente || []).includes(x));
  }

  const api = { SECTORES, sectoresDe, cnaesDe, cnaeEncaja, sectoresCliente, competeA };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.Sectores = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
