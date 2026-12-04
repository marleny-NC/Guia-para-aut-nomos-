/*
 * Función «motor-noticias» (Supabase Edge Functions) · Negocios con Claridad
 * ------------------------------------------------------------------------
 * Lee cada día las fuentes oficiales (BOE, Agencia Tributaria, Base de Datos
 * Nacional de Subvenciones y los boletines autonómicos que se pueden leer de forma
 * fiable), se queda con lo que puede afectar a autónomos y empresas y lo publica en
 * el portal de los clientes a los que afecta (forma jurídica, comunidad y CNAE).
 *
 * Comunidades autónomas: las leyes y decretos-leyes autonómicos (tramo autonómico
 * del IRPF, Transmisiones Patrimoniales, Sucesiones y Donaciones…) se publican
 * también en el BOE, así que se leen de ahí para TODAS las comunidades. Las ayudas
 * autonómicas se leen de la BDNS. Solo se guardan las de comunidades donde el
 * despacho tiene algún cliente activo: si entra un cliente de una comunidad nueva,
 * a partir de la siguiente lectura recibe las noticias de la suya sin hacer nada. Con la IA activada,
 * además lo resume en lenguaje sencillo y, si es una oportunidad, crea una
 * ESTRATEGIA ORIENTATIVA para cada cliente afectado.
 *
 *  - modo "programado": la llama la base de datos (db/fase6-programar-noticias.sql)
 *    con la clave secreta clave_cron.
 *  - modo "manual": la asesora pulsa «Buscar novedades ahora» en el CRM.
 *
 * Modo gratuito (por defecto): clasifica por reglas, sin IA y sin coste. No crea
 * estrategias. Modo con IA (opcional, se activa en el CRM y necesita ANTHROPIC_API_KEY):
 * resúmenes en lenguaje sencillo y estrategias orientativas; tiene un coste por uso.
 * Al publicarla, desactiva «Verify JWT» (la protege la clave o la sesión de la asesora).
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (cuerpo, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

export const MODELO = 'claude-haiku-5-5';   // el más económico: céntimos al mes
export const AVISO_ORIENTATIVO = 'Estrategia orientativa. Se recomienda, antes de implementarla, tener una reunión con la asesora Marleny Gómez.';
export const FORMAS = ['autonomo', 'sl', 'slu', 'cooperativa', 'comerciante', 'cb', 'otra'];
export const CCAA = ['Andalucía', 'Aragón', 'Canarias', 'Cantabria', 'Castilla y León', 'Castilla-La Mancha', 'Cataluña', 'Ceuta',
  'Comunidad de Madrid', 'Comunidad Foral de Navarra', 'Comunitat Valenciana', 'Extremadura', 'Galicia', 'Illes Balears',
  'La Rioja', 'Melilla', 'País Vasco', 'Principado de Asturias', 'Región de Murcia'];
export const CATEGORIAS = ['fiscal', 'contable', 'laboral', 'ayudas', 'financiera'];

/** Cómo aparece cada comunidad en el BOE y en la BDNS («COMUNITAT VALENCIANA», «COMUNIDAD AUTÓNOMA DE LA REGIÓN DE MURCIA»…). */
const PATRONES_CCAA = [
  ['Andalucía', /andaluc/], ['Aragón', /arag[oó]n/], ['Canarias', /canarias/], ['Cantabria', /cantabria/],
  ['Castilla y León', /castilla y le[oó]n/], ['Castilla-La Mancha', /castilla.{0,3}la mancha/], ['Cataluña', /catalu[nñ]a|catalunya/],
  ['Ceuta', /ceuta/], ['Comunidad de Madrid', /madrid/], ['Comunidad Foral de Navarra', /navarra/],
  ['Comunitat Valenciana', /valencia/], ['Extremadura', /extremadura/], ['Galicia', /galicia/], ['Illes Balears', /balears|baleares/],
  ['La Rioja', /rioja/], ['Melilla', /melilla/], ['País Vasco', /pa[ií]s vasco|euskadi/], ['Principado de Asturias', /asturias/],
  ['Región de Murcia', /murcia/]
];
/** Nombre de la comunidad autónoma a partir del nombre del departamento u organismo; null si es estatal. */
export function comunidadDe(nombre) {
  const t = String(nombre || '').toLowerCase();
  if (!/comunidad|comunitat|regi[oó]n|principado|junta|generalitat|gobierno de|xunta|ciudad de|ciudad aut|diputaci|illes|pa[ií]s vasco|andaluc|extremadura|canarias|galicia|cantabria|arag[oó]n|navarra|rioja|catalu|castilla|murcia|madrid|valencia|asturias|balear|ceuta|melilla/.test(t)) return null;
  if (/ministerio|jefatura del estado|cortes generales|tribunal/.test(t)) return null;
  const hit = PATRONES_CCAA.find(([, re]) => re.test(t));
  return hit ? hit[0] : null;
}

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------
/** 'AAAA-MM-DD' en España. */
export function hoyEnEspana(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
}
/** Días del BOE a consultar: hoy y los dos anteriores (el BOE no sale los domingos). */
export function diasBoe(hoy, cuantos = 3) {
  const base = Date.parse(hoy + 'T12:00:00Z');
  return Array.from({ length: cuantos }, (_, i) => new Date(base - i * 864e5).toISOString().slice(0, 10));
}
const MESES = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** «Thu, 26 Nov 2026 13:07:50 +0100» → '2026-11-26'. */
export function fechaRss(texto) {
  const m = String(texto || '').match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/);
  if (m && MESES[m[2].toLowerCase()]) return `${m[3]}-${String(MESES[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const iso = String(texto || '').match(/\d{4}-\d{2}-\d{2}/);
  return iso ? iso[0] : null;
}

// ---------------------------------------------------------------------------
// Lectura de fuentes
// ---------------------------------------------------------------------------
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function limpiarTexto(t) {
  return String(t || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTIDADES[n.toLowerCase()] ?? m)
    .replace(/<\/?[a-z][^>]*>/gi, ' ')                       // HTML que venía escapado dentro del RSS
    .replace(/\s+/g, ' ').trim();
}
const etiqueta = (xml, nombre) => {
  const m = xml.match(new RegExp(`<${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</${nombre}>`, 'i'));
  return m ? limpiarTexto(m[1]) : '';
};
const atributo = (cabecera, nombre) => {
  const m = cabecera.match(new RegExp(`${nombre}="([^"]*)"`, 'i'));
  return m ? limpiarTexto(m[1]) : '';
};

/** Elementos de un canal RSS 2.0. */
export function parsearRss(xml) {
  return [...String(xml || '').matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map(([, it]) => {
    const url = etiqueta(it, 'link');
    return {
      identificador: (etiqueta(it, 'guid') || url).slice(0, 300),
      titulo: etiqueta(it, 'title'),
      url,
      fecha: fechaRss(etiqueta(it, 'pubDate')),
      texto: etiqueta(it, 'description').slice(0, 1500),
      departamento: '', seccion: ''
    };
  }).filter((x) => x.titulo && x.url);
}

const lista = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const textoDe = (v) => (v && typeof v === 'object' ? v.texto ?? v['#text'] ?? '' : v ?? '');

/** Sumario del BOE en JSON (API de datos abiertos). */
export function itemsBoeJson(datos, fecha) {
  const res = [];
  const sumario = datos && datos.data && datos.data.sumario;
  for (const diario of lista(sumario && sumario.diario)) {
    for (const sec of lista(diario.seccion)) {
      for (const dep of lista(sec.departamento)) {
        const grupos = [...lista(dep.epigrafe).map((e) => e.item), dep.item];
        for (const it of grupos.flatMap(lista)) {
          if (!it || !it.identificador) continue;
          res.push({
            identificador: it.identificador, titulo: limpiarTexto(textoDe(it.titulo)),
            url: textoDe(it.url_html) || `https://www.boe.es/diario_boe/txt.php?id=${it.identificador}`,
            fecha, texto: dep.nombre ? 'Departamento: ' + limpiarTexto(dep.nombre) : '', departamento: limpiarTexto(dep.nombre || ''), seccion: String(sec.codigo || ''),
            comunidad: String(sec.codigo || '') === '1' ? comunidadDe(dep.nombre) : null
          });
        }
      }
    }
  }
  return res;
}

/** Sumario del BOE en XML (por si la API responde en XML). */
export function itemsBoeXml(xml, fecha) {
  const res = [];
  for (const [, cabSec, cuerpoSec] of String(xml || '').matchAll(/<seccion([^>]*)>([\s\S]*?)<\/seccion>/gi)) {
    for (const [, cabDep, cuerpoDep] of cuerpoSec.matchAll(/<departamento([^>]*)>([\s\S]*?)<\/departamento>/gi)) {
      for (const [, it] of cuerpoDep.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
        const id = etiqueta(it, 'identificador');
        if (!id) continue;
        res.push({ identificador: id, titulo: etiqueta(it, 'titulo'), url: etiqueta(it, 'url_html') || `https://www.boe.es/diario_boe/txt.php?id=${id}`,
          fecha, texto: atributo(cabDep, 'nombre') ? 'Departamento: ' + atributo(cabDep, 'nombre') : '', departamento: atributo(cabDep, 'nombre'), seccion: atributo(cabSec, 'codigo'),
          comunidad: atributo(cabSec, 'codigo') === '1' ? comunidadDe(atributo(cabDep, 'nombre')) : null });
      }
    }
  }
  return res;
}

/** Convocatorias de la Base de Datos Nacional de Subvenciones (API JSON pública de infosubvenciones.es). */
export function itemsBdns(datos) {
  return lista(datos && datos.content).filter((c) => c && c.numeroConvocatoria && c.descripcion).map((c) => {
    const nivel = String(c.nivel1 || '').toUpperCase();
    return {
      identificador: String(c.numeroConvocatoria), titulo: limpiarTexto(c.descripcion),
      url: `https://www.infosubvenciones.es/bdnstrans/GE/es/convocatorias/${encodeURIComponent(c.numeroConvocatoria)}`,
      fecha: /^\d{4}-\d{2}-\d{2}/.test(c.fechaRecepcion || '') ? c.fechaRecepcion.slice(0, 10) : null,
      texto: 'Convoca: ' + [c.nivel2, c.nivel3].filter(Boolean).map((x) => limpiarTexto(x)).join(' · '),
      departamento: limpiarTexto(c.nivel3 || ''), seccion: '', nivel,
      comunidad: nivel === 'AUTONOMICA' ? comunidadDe(c.nivel2) : null
    };
  });
}

/** Canal Atom (boletines autonómicos, por ejemplo el BOJA). */
export function parsearAtom(xml, comunidad = null) {
  return [...String(xml || '').matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)].map(([, it]) => {
    const enlace = (it.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || etiqueta(it, 'id');
    const contenido = etiqueta(it, 'summary') || etiqueta(it, 'content');
    const org = (contenido.match(/Organismo:\s*(.+?)(?:\s+Administraci[oó]n:|\s+Secci[oó]n:|$)/) || [])[1] || '';
    return {
      identificador: (etiqueta(it, 'id') || enlace).slice(0, 300), titulo: etiqueta(it, 'title'), url: limpiarTexto(enlace),
      fecha: (etiqueta(it, 'updated') || etiqueta(it, 'published')).slice(0, 10) || null,
      texto: org ? 'Departamento: ' + org.trim() : '', departamento: org.trim(), seccion: '', comunidad
    };
  }).filter((x) => x.titulo && x.url);
}

// ---------------------------------------------------------------------------
// Primer filtro (sin IA): solo lo que puede afectar a autónomos y empresas
// ---------------------------------------------------------------------------
const DEP_INTERES = /hacienda|trabajo|seguridad social|inclusi[oó]n|econom[ií]a|industria|comercio|turismo|jefatura del estado|presidencia|vivienda|agricultura|transportes|transformaci[oó]n digital/i;
const TEMA = /tribut|impuest|\bIVA\b|valor a[ñn]adido|IRPF|renta de las personas|sociedades|retenci|recargo|modelo \d{3}|declaraci[oó]n|autoliquidaci|aduan|factura|verifactu|seguridad social|cotizaci|aut[oó]nom|trabajo aut|salario m[ií]nimo|contrataci[oó]n laboral|contratos? de trabajo|despido|jornada|n[oó]mina|salarios?\b|estatuto de los trabajadores|trabajadores por cuenta ajena|prevenci[oó]n de riesgos|incapacidad temporal|desempleo|\bERTE\b|expedientes? de regulaci[oó]n|bases? (?:m[ií]nimas? y m[aá]ximas? )?de cotizaci|mecanismo de equidad|permisos? (?:de|por) (?:nacimiento|cuidado)|formaci[oó]n profesional para el empleo|ayuda|subvenci|bonificaci|deducci|incentiv|pyme|peque[ñn]as y medianas|emprend|kit digital|digitalizaci|contabilid|plan general de contabilidad|auditor|registro mercantil|morosidad|plazos de pago|financiaci|ICO\b/i;
const RUIDO = /nombra|\bcese\b|oposici|proceso selectivo|personal funcionario|tribunal calificador|recurso de inconstitucionalidad|cuesti[oó]n de inconstitucionalidad|condecor|premio|correcci[oó]n de errores|universidad|becas? de|deportiv|indulto|militar|guardia civil|polic[ií]a/i;

// Convenios colectivos de sector (no los de una empresa concreta): afectan a quien tiene trabajadores.
const CONVENIO_SECTORIAL = /convenio colectivo (?:general|estatal|marco|sectorial|del sector|de (?:la|las|los) (?:industrias?|empresas|comercio|oficinas|hosteler|sector))/i;
/** Noticias que solo interesan a quien tiene trabajadores (nóminas, contratos, convenios…). */
export function esSoloEmpleadores(t) {
  if (/aut[oó]nom|RETA|trabajo aut|tarifa plana/i.test(t)) return false;
  return /n[oó]mina|contratos? de trabajo|contrataci[oó]n laboral|despido|registro de jornada|jornada laboral|convenio colectivo|estatuto de los trabajadores|trabajadores por cuenta ajena|prevenci[oó]n de riesgos|\bERTE\b|expedientes? de regulaci[oó]n|permisos? (?:de|por) (?:nacimiento|cuidado)|formaci[oó]n profesional para el empleo/i.test(t);
}

// Normas autonómicas: los tributos cedidos se cambian por ley (medidas fiscales, presupuestos).
const TEMA_CCAA = new RegExp(TEMA.source + '|fiscal|tributos cedidos|sucesiones|donaciones|transmisiones patrimoniales|actos jur[ií]dicos documentados|presupuestos|tramo auton', 'i');
const RUIDO_CCAA = /bien de inter[eé]s cultural|espacio natural|parque natural|zona especial de conservaci|declaraci[oó]n de impacto|estatuto de autonom[ií]a|elecciones|ley electoral/i;
// Ayudas de la BDNS que interesan a empresas y autónomos (no a ayuntamientos, asociaciones ni particulares).
const AYUDA_EMPRESA = /empresa|pyme|aut[oó]nom|emprend|trabajo aut[oó]nomo|cuenta propia|comerci|industri|digitali|contrataci[oó]n|fomento del empleo|creaci[oó]n de empleo|econom[ií]a social|cooperativ|hosteler|turism|artesan|exporta|internacionaliza|innovaci[oó]n empresarial|eficiencia energ[eé]tica en (?:empresas|pymes)/i;
const AYUDA_NO = /ayuntamiento|entidades locales|municipios|asociaciones|entidades sin [aá]nimo|fundaci[oó]n|universidad|investigador|tesis|becas?\b|premios?\b|deportiv|federaci|club|alumnado|estudiantes|familias|vivienda habitual|j[oó]venes agricultores|cofrad|parroquia|ong\b/i;

export function esCandidata(it, fuente) {
  if (fuente === 'aeat') return true;                          // todo lo de Hacienda interesa
  const t = it.titulo || '';
  if (RUIDO.test(t)) return false;
  // Las estatales ya llegan por el BOE: de la BDNS solo las autonómicas, para no repetir.
  if (fuente === 'bdns') return String(it.nivel || '').toUpperCase() === 'AUTONOMICA' && Boolean(it.comunidad)
    && AYUDA_EMPRESA.test(t) && !AYUDA_NO.test(t);
  if (it.comunidad) return TEMA_CCAA.test(t) && !RUIDO_CCAA.test(t);   // ley o decreto autonómico (BOE) o boletín autonómico
  if (it.seccion === '1') return DEP_INTERES.test(it.departamento) && TEMA.test(t);
  if (it.seccion === '3') return DEP_INTERES.test(it.departamento) && (
    (/ayuda|subvenci|convocatoria|bases reguladoras/i.test(t) && /empresa|pyme|aut[oó]nom|emprend|digital|comerci|industri/i.test(t))
    || CONVENIO_SECTORIAL.test(t));
  return false;
}

// ---------------------------------------------------------------------------
// Clasificación con IA
// ---------------------------------------------------------------------------
export const INSTRUCCIONES = `Eres el analista fiscal de Negocios con Claridad, una asesoría fiscal y financiera de Valencia que lleva a autónomos y sociedades limitadas pequeñas.
Recibes publicaciones oficiales recientes (BOE, Agencia Tributaria, Base de Datos Nacional de Subvenciones y boletines autonómicos). Si la publicación indica una comunidad autónoma (después de la fuente), es autonómica: pon esa comunidad en "comunidades". Para cada una decide si es útil para los clientes del despacho y, si lo es, prepárala para su portal.

Reglas:
- "relevante" es true solo si cambia algo práctico para autónomos o pequeñas empresas: impuestos, plazos, modelos, Seguridad Social, cotizaciones, obligaciones contables o laborales, facturación, ayudas o financiación pública. Nombramientos, convenios de otros organismos, normas técnicas sectoriales sin efecto en impuestos, o asuntos internos de la Administración: false.
- Usa SOLO lo que dice el título y el texto recibidos. No inventes importes, porcentajes, fechas ni requisitos. Si el texto no da un dato, no lo pongas y di que se consulte la fuente oficial.
- "titulo": claro y corto, en español de España, sin siglas sin explicar (máximo 110 caracteres).
- "resumen": 2 a 4 frases sencillas para alguien que no es experto: qué cambia, a quién afecta y desde cuándo, si se sabe.
- "categoria": fiscal, contable, laboral, ayudas o financiera. Laboral incluye nóminas, salario mínimo, cotizaciones, contratos, despidos, jornada, convenios colectivos de sector, prevención de riesgos y permisos de los trabajadores.
- "formas_juridicas": deja la lista vacía si afecta a todos. Rellénala solo si es claramente de un tipo: Impuesto sobre Sociedades → sl, slu, cooperativa; estimación directa o módulos del IRPF, RETA o tarifa plana → autonomo, comerciante, cb.
- "comunidades": vacía si es de ámbito estatal. Rellénala solo si solo aplica en unas comunidades concretas (por ejemplo, normas forales de País Vasco o Navarra, o una ayuda autonómica), con estos nombres exactos: ${CCAA.join(', ')}.
- "cnaes": vacía salvo que sea de un sector muy concreto y conozcas con seguridad sus códigos CNAE de 4 cifras. Ante la duda, vacía.
- "oportunidad": true solo si el cliente puede hacer algo para ahorrar impuestos o conseguir dinero (deducción, bonificación, reducción, ayuda, subvención, aplazamiento). Entonces rellena "estrategia": un título de acción, el texto para el cliente (qué podría hacer y por qué le conviene, 2 a 4 frases, sin prometer resultados), los requisitos que diga el texto, el plazo como AAAA-MM-DD si el texto lo da (si no, vacío) y la confianza: "media" si el texto es claro, "baja" si falta información. Si no es oportunidad, deja los textos de "estrategia" vacíos.
- Devuelve un resultado por cada publicación, con su mismo "indice".`;

export const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['resultados'],
  properties: {
    resultados: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['indice', 'relevante', 'titulo', 'resumen', 'categoria', 'formas_juridicas', 'comunidades', 'cnaes', 'oportunidad', 'estrategia'],
        properties: {
          indice: { type: 'integer' },
          relevante: { type: 'boolean' },
          titulo: { type: 'string' },
          resumen: { type: 'string' },
          categoria: { type: 'string', enum: CATEGORIAS },
          formas_juridicas: { type: 'array', items: { type: 'string', enum: FORMAS } },
          comunidades: { type: 'array', items: { type: 'string', enum: CCAA } },
          cnaes: { type: 'array', items: { type: 'string' } },
          oportunidad: { type: 'boolean' },
          estrategia: {
            type: 'object',
            additionalProperties: false,
            required: ['titulo', 'texto_cliente', 'requisitos', 'plazo', 'nivel_confianza'],
            properties: {
              titulo: { type: 'string' },
              texto_cliente: { type: 'string' },
              requisitos: { type: 'string' },
              plazo: { type: 'string' },
              nivel_confianza: { type: 'string', enum: ['media', 'baja'] }
            }
          }
        }
      }
    }
  }
};

const NOMBRE_FUENTE = { boe: 'BOE', aeat: 'Agencia Tributaria', bdns: 'Base de Datos Nacional de Subvenciones', boja: 'Boletín Oficial de la Junta de Andalucía' };
/** Texto que recibe la IA: una publicación por bloque, numerada. */
export function prepararLote(novedades) {
  return novedades.map((n, i) => `<publicacion indice="${i}">
Fuente: ${NOMBRE_FUENTE[n.fuente_id] || n.fuente_id}${n.ambito_territorial ? ' · ' + n.ambito_territorial : ''}
Fecha: ${n.fecha_publicacion}
Título: ${n.titulo}${n.texto ? '\nTexto: ' + n.texto : ''}
</publicacion>`).join('\n');
}

const corta = (t, n) => { const s = String(t || '').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const vacia = (a) => (a && a.length ? a : null);

/** Comprueba y limpia lo que devuelve la IA antes de guardarlo. */
export function normalizar(r) {
  if (!r || !r.relevante || !String(r.titulo || '').trim() || !String(r.resumen || '').trim()) return null;
  const e = r.estrategia || {};
  const plazo = /^\d{4}-\d{2}-\d{2}$/.test(e.plazo || '') && !Number.isNaN(Date.parse(e.plazo)) ? e.plazo : null;
  return {
    titulo: corta(r.titulo, 140),
    resumen: corta(r.resumen, 1200),
    categoria: CATEGORIAS.includes(r.categoria) ? r.categoria : 'fiscal',
    solo_con_empleados: esSoloEmpleadores(`${r.titulo} ${r.resumen}`),
    formas_juridicas: vacia([...new Set((r.formas_juridicas || []).filter((f) => FORMAS.includes(f)))]),
    comunidades: vacia([...new Set((r.comunidades || []).filter((c) => CCAA.includes(c)))]),
    cnaes: vacia([...new Set((r.cnaes || []).map((c) => String(c).replace(/\D/g, '')).filter((c) => c.length === 4))]),
    estrategia: r.oportunidad && String(e.titulo || '').trim() && String(e.texto_cliente || '').trim() ? {
      titulo: corta(e.titulo, 140), texto_cliente: corta(e.texto_cliente, 1500), requisitos: corta(e.requisitos, 1000) || null,
      plazo, nivel_confianza: e.nivel_confianza === 'media' ? 'media' : 'baja'
    } : null
  };
}

// ---------------------------------------------------------------------------
// Modo gratuito (sin IA): clasificación por reglas
// ---------------------------------------------------------------------------
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const PEQUENAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'para', 'a', 'el']);
const nombrePropio = (t) => t.toLowerCase().split(' ').map((w, i) => (i && PEQUENAS.has(w) ? w : capital(w))).join(' ');
/**
 * Convierte una publicación en noticia sin usar IA. Es más prudente: no crea
 * estrategias y solo restringe por perfil cuando el título no deja dudas.
 */
export function clasificarSinIA(nov) {
  const t = `${nov.titulo} ${nov.texto || ''}`;
  const categoria = nov.fuente_id === 'bdns' || /ayuda|subvenci|convocatoria|bases reguladoras/i.test(t) ? 'ayudas'
    : /seguridad social|cotizaci|salario|contrataci[oó]n|contratos? de trabajo|despido|jornada|laboral|n[oó]mina|convenio colectivo|trabajadores|prevenci[oó]n de riesgos|\bERTE\b|desempleo|incapacidad temporal/i.test(t) ? 'laboral'
      : /contabilid|auditor|cuentas anuales|registro mercantil/i.test(t) ? 'contable'
        : /financiaci|\bICO\b|morosidad|pr[eé]stamo|aval/i.test(t) ? 'financiera' : 'fiscal';
  const sociedades = /impuesto sobre sociedades/i.test(t);
  const personas = /renta de las personas f[ií]sicas|IRPF|aut[oó]nom|RETA|tarifa plana|estimaci[oó]n objetiva|m[oó]dulos/i.test(t);
  const formas = sociedades && !personas ? ['sl', 'slu', 'cooperativa'] : personas && !sociedades ? ['autonomo', 'comerciante', 'cb'] : null;
  const deCcaa = nov.ambito_territorial && CCAA.includes(nov.ambito_territorial) ? nov.ambito_territorial : null;
  const comunidades = deCcaa ? [deCcaa] : [];
  if (!deCcaa && /navarra/i.test(t)) comunidades.push('Comunidad Foral de Navarra');
  if (!deCcaa && /pa[ií]s vasco|bizkaia|gipuzkoa|[aá]lava|araba|euskadi/i.test(t)) comunidades.push('País Vasco');
  if (!deCcaa && /canarias|IGIC/.test(t)) comunidades.push('Canarias');
  // Título: «Orden HAC/1/2026, de 3 de enero, por la que se aprueba…» → «Se aprueba…»
  const m = String(nov.titulo).match(/^(.{4,120}?),\s+por (?:la|el) que\s+(.+)$/i);
  const titulo = m ? capital(m[2].replace(/\.$/, '')) : String(nov.titulo).replace(/\.$/, '');
  const dep = (String(nov.texto || '').match(/^Departamento: (.+)$/) || [])[1];
  const soloCcaa = deCcaa ? ` Es una norma de ${deCcaa}: solo afecta a quien tiene allí su domicilio fiscal o su actividad.` : '';
  const resumen = nov.fuente_id === 'bdns'
    ? `Convocatoria de ayuda publicada en la Base de Datos Nacional de Subvenciones. ${nov.texto ? nov.texto.replace(/^Convoca:/, 'La convoca:') + '.' : ''} Pulsa en «Fuente oficial» para ver los requisitos y el plazo.${deCcaa ? ` Es una ayuda de ${deCcaa}.` : ''}`
    : nov.fuente_id === 'boe'
    ? `${m ? m[1] + '. ' : ''}Publicado en el BOE${dep ? ' (' + nombrePropio(dep) + ')' : ''}. Pulsa en «Fuente oficial» para leer el texto completo.${soloCcaa}`
    : deCcaa
    ? `${m ? m[1] + '. ' : ''}Publicado en el boletín oficial de ${deCcaa}${dep ? ' (' + nombrePropio(dep) + ')' : ''}. Pulsa en «Fuente oficial» para leer el texto completo.${soloCcaa}`
    : (nov.texto && !/^Departamento:/.test(nov.texto) ? nov.texto : 'Novedad publicada por la Agencia Tributaria. Pulsa en «Fuente oficial» para leerla completa.');
  const n = normalizar({ relevante: true, titulo, resumen, categoria, formas_juridicas: formas || [], comunidades, cnaes: [], oportunidad: false, estrategia: null });
  return n && { ...n, solo_con_empleados: esSoloEmpleadores(t) };
}

/** ¿Afecta esta noticia a este cliente? Misma regla que la base de datos. */
export function afectaA(n, cliente, cnaesCliente) {
  return (!n.solo_con_empleados || Number(cliente.num_trabajadores) > 0)
    && (!n.formas_juridicas || n.formas_juridicas.includes(cliente.forma_juridica))
    && (!n.comunidades || n.comunidades.includes(cliente.comunidad_autonoma))
    && (!n.cnaes || n.cnaes.some((c) => cnaesCliente.includes(c)));
}

/** Por qué se le propone a este cliente (lo ve la asesora). */
export function motivoPara(n, cliente) {
  const partes = [];
  if (n.formas_juridicas) partes.push('su forma jurídica');
  if (n.comunidades) partes.push(`su comunidad (${cliente.comunidad_autonoma})`);
  if (n.cnaes) partes.push('su actividad (CNAE)');
  if (n.solo_con_empleados) partes.push('tener trabajadores');
  return `Propuesta automática del motor: encaja por ${partes.length ? partes.join(', ') : 'ser de ámbito general'}. Falta comprobar que cumple los requisitos.`;
}

// ---------------------------------------------------------------------------
// Petición
// ---------------------------------------------------------------------------
async function leerFuente(f, hoy) {
  if (f.tipo === 'boe_sumario') {
    const res = [];
    for (const dia of diasBoe(hoy)) {
      const r = await fetch(f.url + dia.replace(/-/g, ''), { headers: { Accept: 'application/json' } });
      if (r.status === 404) continue;                         // domingos y festivos sin BOE
      if (!r.ok) throw new Error(`BOE ${dia}: respuesta ${r.status}`);
      const tipo = r.headers.get('content-type') || '';
      res.push(...(tipo.includes('json') ? itemsBoeJson(await r.json(), dia) : itemsBoeXml(await r.text(), dia)));
    }
    return res;
  }
  if (f.tipo === 'bdns') {
    // Las convocatorias llegan de la más reciente a la más antigua: se leen páginas hasta pasar de 3 días.
    const desde = diasBoe(hoy).pop();
    const res = [];
    for (let pagina = 0; pagina < 10; pagina++) {
      const r = await fetch(`${f.url}?page=${pagina}&pageSize=100`, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(`BDNS: respuesta ${r.status}`);
      const datos = await r.json();
      const items = itemsBdns(datos);
      res.push(...items.filter((x) => !x.fecha || x.fecha >= desde));
      if (datos.last || !items.length || items.some((x) => x.fecha && x.fecha < desde)) break;
    }
    return res;
  }
  if (f.tipo === 'atom') {
    const r = await fetch(f.url, { headers: { Accept: 'application/atom+xml, application/xml' } });
    if (!r.ok) throw new Error(`${f.nombre}: respuesta ${r.status}`);
    return parsearAtom(await r.text(), f.comunidad || null);
  }
  if (f.tipo === 'rss') {
    const r = await fetch(f.url, { headers: { Accept: 'application/rss+xml, application/xml' } });
    if (!r.ok) throw new Error(`${f.nombre}: respuesta ${r.status}`);
    return parsearRss(await r.text());
  }
  throw new Error(`Tipo de fuente desconocido: ${f.tipo}`);
}

async function clasificar(ia, lote) {
  const r = await ia.messages.create({
    model: MODELO,
    max_tokens: 16000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
    system: INSTRUCCIONES,
    messages: [{ role: 'user', content: prepararLote(lote) }]
  });
  if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens') throw new Error(`La IA no terminó (${r.stop_reason})`);
  const texto = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(texto).resultados || [];
}

async function manejar(req) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const { createClient } = await import('npm:@supabase/supabase-js@2.45.4');
  const url = Deno.env.get('SUPABASE_URL');
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const body = await req.json().catch(() => ({}));

  // ---- ¿Quién llama? La tarea programada (con su clave) o la asesora ----
  let modo = 'programado';
  const { data: claveOk } = await admin.rpc('clave_cron_valida', { p_clave: req.headers.get('x-clave-cron') || '' });
  if (claveOk !== true) {
    const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') || '' } }, auth: { persistSession: false } });
    const { data: esAsesora } = await comoUsuario.rpc('es_asesora');
    if (esAsesora !== true) return json({ error: 'No autorizado' }, 401);
    modo = 'manual';
  }

  const hoy = hoyEnEspana();
  const { data: ajustes } = await admin.from('ajustes_motor').select('*').eq('id', 1).maybeSingle();
  if (!ajustes) return json({ error: 'Falta ejecutar db/fase6.sql en Supabase.' }, 500);
  const { data: ejec } = await admin.from('ejecuciones_motor').insert({ modo }).select('id').single();
  const errores = [];
  const resumen = { nuevas: 0, revisadas: 0, noticias: 0, propuestas: 0 };

  // ---- 1. Leer fuentes y guardar lo nuevo ----
  // Comunidades con algún cliente activo: solo se guardan noticias autonómicas de esas.
  const [{ data: clientes }, { data: actividades }] = await Promise.all([
    admin.from('clientes').select('id, forma_juridica, comunidad_autonoma, cnae, num_trabajadores').eq('estado', 'activo'),
    admin.from('actividades').select('cliente_id, cnae').is('fecha_baja', null)
  ]);
  const ccaaClientes = new Set((clientes || []).map((c) => c.comunidad_autonoma).filter(Boolean));
  const { data: fuentes } = await admin.from('fuentes').select('*').eq('activa', true).not('tipo', 'is', null);
  const leidas = [];
  for (const f of fuentes || []) {
    if (f.comunidad && !ccaaClientes.has(f.comunidad)) continue;   // boletín autonómico sin clientes allí: no se lee
    try {
      const items = (await leerFuente(f, hoy)).filter((it) => esCandidata(it, f.id) && (!it.comunidad || ccaaClientes.has(it.comunidad)));
      const filas = items.map((it) => ({ fuente_id: f.id, identificador_oficial: it.identificador, titulo: corta(it.titulo, 1000),
        fecha_publicacion: it.fecha || hoy, url: it.url, texto: it.texto || null, ambito_territorial: it.comunidad || f.comunidad || f.ambito }));
      if (filas.length) {
        const { data: ins, error } = await admin.from('novedades')
          .upsert(filas, { onConflict: 'fuente_id,identificador_oficial', ignoreDuplicates: true }).select('id');
        if (error) throw error;
        resumen.nuevas += (ins || []).length;
      }
      await admin.from('fuentes').update({ ultima_revision: new Date().toISOString(), ultimo_error: null }).eq('id', f.id);
      leidas.push(f.id);
    } catch (e) {
      errores.push({ fuente: f.id, error: String(e.message || e).slice(0, 300) });
      await admin.from('fuentes').update({ ultimo_error: String(e.message || e).slice(0, 300) }).eq('id', f.id);
    }
  }

  // ---- 2. Clasificar lo pendiente (con IA solo si está activada en el CRM) ----
  const conIA = Boolean(ajustes.usar_ia && Deno.env.get('ANTHROPIC_API_KEY'));
  if (ajustes.usar_ia && !conIA) errores.push({ fuente: 'ia', error: 'La IA está activada en el CRM pero falta ANTHROPIC_API_KEY: se usa el modo gratuito.' });
  const { data: pendientes } = await admin.from('novedades').select('*').eq('procesada', false)
    .order('detectada_en').limit(conIA ? ajustes.max_por_ejecucion : 500);
  const cnaesDe = new Map();
  for (const c of clientes || []) cnaesDe.set(c.id, [c.cnae].filter(Boolean));
  for (const a of actividades || []) if (a.cnae && cnaesDe.has(a.cliente_id)) cnaesDe.get(a.cliente_id).push(a.cnae);
  const ahora = new Date().toISOString();

  async function guardar(nov, n) {
    await admin.from('novedades').update({ procesada: true, relevante: Boolean(n), resumen: n ? n.resumen : null,
      criterios: n ? { formas_juridicas: n.formas_juridicas, comunidades: n.comunidades, cnaes: n.cnaes, solo_con_empleados: Boolean(n.solo_con_empleados), con_ia: conIA } : null }).eq('id', nov.id);
    resumen.revisadas++;
    if (!n) return;
    const publicar = ajustes.publicar_noticias;
    const { error: en } = await admin.from('noticias').upsert({
      titulo: n.titulo, resumen: n.resumen, categoria: n.categoria, fuente_id: nov.fuente_id, fuente_url: nov.url,
      fuente_fecha: nov.fecha_publicacion, novedad_id: nov.id, formas_juridicas: n.formas_juridicas, comunidades: n.comunidades,
      cnaes: n.cnaes, solo_con_empleados: Boolean(n.solo_con_empleados), origen: 'motor', estado: publicar ? 'publicada' : 'borrador', publicada_en: publicar ? ahora : null
    }, { onConflict: 'novedad_id', ignoreDuplicates: true });
    if (en) { errores.push({ fuente: 'noticias', error: en.message }); return; }
    resumen.noticias++;
    if (!n.estrategia || !ajustes.crear_propuestas) return;
    const pub = ajustes.publicar_propuestas;
    const filas = (clientes || []).filter((c) => afectaA(n, c, cnaesDe.get(c.id) || [])).map((c) => ({
      cliente_id: c.id, novedad_id: nov.id, titulo: n.estrategia.titulo, motivo: motivoPara(n, c),
      texto_cliente: n.estrategia.texto_cliente, requisitos: n.estrategia.requisitos, plazo: n.estrategia.plazo,
      fuente_url: nov.url, fuente_fecha: nov.fecha_publicacion, nivel_confianza: n.estrategia.nivel_confianza,
      origen: 'motor', orientativa: true, estado: pub ? 'aprobada' : 'borrador', aprobada_en: pub ? ahora : null
    }));
    if (!filas.length) return;
    const { data: insP, error: ep } = await admin.from('propuestas')
      .upsert(filas, { onConflict: 'novedad_id,cliente_id', ignoreDuplicates: true }).select('id');
    if (ep) errores.push({ fuente: 'propuestas', error: ep.message });
    else resumen.propuestas += (insP || []).length;
  }

  if (!conIA) {
    for (const nov of pendientes || []) await guardar(nov, clasificarSinIA(nov));
  } else {
    const { default: Anthropic } = await import('npm:@anthropic-ai/sdk@1.16.0');
    const ia = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') });
    const lotes = [];
    for (let i = 0; i < (pendientes || []).length; i += 15) lotes.push(pendientes.slice(i, i + 15));
    await Promise.all(lotes.map(async (lote) => {
      let resultados;
      try { resultados = await clasificar(ia, lote); } catch (e) {
        const msg = e instanceof Anthropic.RateLimitError ? 'IA saturada, se reintenta en la próxima vuelta' : String(e.message || e).slice(0, 300);
        errores.push({ fuente: 'ia', error: msg });
        return;                                                // quedan pendientes para la próxima vuelta
      }
      for (const [i, nov] of lote.entries()) await guardar(nov, normalizar(resultados.find((r) => r.indice === i)));
    }));
  }

  if (ejec) await admin.from('ejecuciones_motor').update({ finalizada_en: new Date().toISOString(), fuentes_leidas: leidas,
    novedades_nuevas: resumen.nuevas, revisadas: resumen.revisadas, noticias_publicadas: resumen.noticias,
    propuestas_creadas: resumen.propuestas, errores: errores.length ? errores : null }).eq('id', ejec.id);
  return json({ ok: true, modo, ...resumen, errores });
}

if (typeof Deno !== 'undefined') Deno.serve(manejar);
