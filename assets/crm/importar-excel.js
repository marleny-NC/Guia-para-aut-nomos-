/*
 * Importación del Excel de clientes · Negocios con Claridad
 * ---------------------------------------------------------
 * Convierte las hojas del Excel "CRM Clientes - Gestión Fiscal y Contable"
 * en registros para la base de datos. Lógica pura (sin red ni DOM):
 * se usa en el CRM (navegador) y en los tests (node --test).
 *
 * Entrada: { "Nombre de hoja": [[celda, celda, ...], ...], ... }
 *          (filas tal cual; las fechas pueden venir como Date o número de Excel)
 * Salida:  { clientes: [...], avisos: [...] }
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ImportarExcel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Provincias por los dos primeros dígitos del código postal
  // ---------------------------------------------------------------------------
  const PROVINCIAS = {
    '01': ['Álava', 'País Vasco'], '02': ['Albacete', 'Castilla-La Mancha'],
    '03': ['Alicante', 'Comunitat Valenciana'], '04': ['Almería', 'Andalucía'],
    '05': ['Ávila', 'Castilla y León'], '06': ['Badajoz', 'Extremadura'],
    '07': ['Illes Balears', 'Illes Balears'], '08': ['Barcelona', 'Cataluña'],
    '09': ['Burgos', 'Castilla y León'], '10': ['Cáceres', 'Extremadura'],
    '11': ['Cádiz', 'Andalucía'], '12': ['Castellón', 'Comunitat Valenciana'],
    '13': ['Ciudad Real', 'Castilla-La Mancha'], '14': ['Córdoba', 'Andalucía'],
    '15': ['A Coruña', 'Galicia'], '16': ['Cuenca', 'Castilla-La Mancha'],
    '17': ['Girona', 'Cataluña'], '18': ['Granada', 'Andalucía'],
    '19': ['Guadalajara', 'Castilla-La Mancha'], '20': ['Gipuzkoa', 'País Vasco'],
    '21': ['Huelva', 'Andalucía'], '22': ['Huesca', 'Aragón'],
    '23': ['Jaén', 'Andalucía'], '24': ['León', 'Castilla y León'],
    '25': ['Lleida', 'Cataluña'], '26': ['La Rioja', 'La Rioja'],
    '27': ['Lugo', 'Galicia'], '28': ['Madrid', 'Comunidad de Madrid'],
    '29': ['Málaga', 'Andalucía'], '30': ['Murcia', 'Región de Murcia'],
    '31': ['Navarra', 'Comunidad Foral de Navarra'], '32': ['Ourense', 'Galicia'],
    '33': ['Asturias', 'Principado de Asturias'], '34': ['Palencia', 'Castilla y León'],
    '35': ['Las Palmas', 'Canarias'], '36': ['Pontevedra', 'Galicia'],
    '37': ['Salamanca', 'Castilla y León'], '38': ['Santa Cruz de Tenerife', 'Canarias'],
    '39': ['Cantabria', 'Cantabria'], '40': ['Segovia', 'Castilla y León'],
    '41': ['Sevilla', 'Andalucía'], '42': ['Soria', 'Castilla y León'],
    '43': ['Tarragona', 'Cataluña'], '44': ['Teruel', 'Aragón'],
    '45': ['Toledo', 'Castilla-La Mancha'], '46': ['Valencia', 'Comunitat Valenciana'],
    '47': ['Valladolid', 'Castilla y León'], '48': ['Bizkaia', 'País Vasco'],
    '49': ['Zamora', 'Castilla y León'], '50': ['Zaragoza', 'Aragón'],
    '51': ['Ceuta', 'Ceuta'], '52': ['Melilla', 'Melilla']
  };

  // Municipios frecuentes sin código postal en el Excel → código de provincia.
  const MUNICIPIOS = {
    valencia: '46', sueca: '46', torrent: '46', paterna: '46', gandia: '46', burjassot: '46',
    alicante: '03', 'santa faz': '03', elche: '03', benidorm: '03',
    madrid: '28', sevilla: '41', murcia: '30', lorca: '30', cartagena: '30',
    barcelona: '08', castellon: '12'
  };

  const FORMAS = {
    'autonomo': 'autonomo', 'autonoma': 'autonomo',
    'sociedad limitada': 'sl', 'sl': 'sl', 's.l.': 'sl',
    'sociedad limitada unipersonal': 'slu', 'slu': 'slu',
    'cooperativa': 'cooperativa', 'comerciante': 'comerciante',
    'comunidad de bienes': 'cb', 'cb': 'cb'
  };

  const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7,
    agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };

  // ---------------------------------------------------------------------------
  // Utilidades
  // ---------------------------------------------------------------------------
  const sinAcentos = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '');
  const clave = (t) => sinAcentos(t == null ? '' : t).toLowerCase().replace(/\s+/g, ' ').trim();
  const texto = (v) => {
    if (v == null) return null;
    const t = String(v).trim();
    return t === '' || /^n\/?a$/i.test(t) ? null : t;
  };
  const isoFecha = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

  /** Devuelve 'AAAA-MM-DD' o null. Acepta Date, número de serie de Excel o texto dd/mm/aaaa. */
  function fecha(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) {
      // SheetJS da fechas a medianoche local: se corrige con la hora local.
      return isoFecha(new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())));
    }
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      return isoFecha(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5));
    }
    const t = String(v).trim();
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
    if (m) {
      const a = m[3].length === 2 ? '20' + m[3] : m[3];
      return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    return null;
  }

  function telefono(v) {
    if (v == null || v === '') return null;
    const t = typeof v === 'number' ? String(Math.round(v)) : String(v).trim();
    return t || null;
  }

  function importe(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v;
    const n = Number(String(v).replace(/[€\s]/g, '').replace(/\./g, '').replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  /** "Activo desde enero 2026" / "Inactivo desde abril 2026" → estado y fecha. */
  function estado(v) {
    const t = clave(v);
    const m = t.match(/(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s*(?:de\s*)?(\d{4})?/);
    const desde = m && m[2] ? `${m[2]}-${String(MESES[m[1]]).padStart(2, '0')}-01` : null;
    if (t.startsWith('inactiv') || t.startsWith('baja')) return { estado: 'baja', desde };
    if (t.startsWith('activ')) return { estado: 'activo', desde };
    return { estado: 'activo', desde: null };
  }

  /** Ubicación a partir de dirección y población. */
  function ubicacion(direccion, poblacion) {
    const res = { codigo_postal: null, municipio: null, provincia: null, comunidad_autonoma: null, pais: 'ES' };
    const pob = texto(poblacion);
    if (pob && /italia|ital[iy]/i.test(pob)) {
      res.pais = 'IT';
      res.municipio = pob.replace(/italia\s*-?\s*/i, '').trim() || null;
      return res;
    }
    const cp = String(direccion || '').match(/(?:c\.?\s*p\.?\s*[:.]?\s*)?\b(\d{5})\b/i);
    if (cp) res.codigo_postal = cp[1];
    if (pob) res.municipio = pob.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (a, s, l) => s + l.toUpperCase());
    const prefijo = res.codigo_postal ? res.codigo_postal.slice(0, 2) : MUNICIPIOS[clave(pob)];
    if (prefijo && PROVINCIAS[prefijo]) [res.provincia, res.comunidad_autonoma] = PROVINCIAS[prefijo];
    return res;
  }

  /** Separa epígrafes IAE: "849.9Otros servicios...\n989.2 Servicios..." */
  function epigrafesIAE(v) {
    const t = texto(v);
    if (!t) return [];
    const out = [];
    const re = /(\d{3}(?:\.\d{1,2})?)\s*[-–:.]?\s*([^\n\d][^\n]*)?/g;
    let m;
    for (const linea of t.split(/\n+/)) {
      re.lastIndex = 0;
      m = re.exec(linea.trim());
      if (m) out.push({ codigo: m[1], descripcion: (m[2] || '').trim() || null });
    }
    return out;
  }

  /** Códigos CNAE de 4 dígitos (opcionalmente con punto: 82.99). */
  function codigosCNAE(v) {
    const t = texto(v);
    if (!t) return { codigos: [], descripcion: null };
    const codigos = [...t.matchAll(/\b(\d{2})\.?(\d{2})\b/g)].map((m) => m[1] + m[2]);
    const descripcion = t.split(/\n+/).map((l) => l.replace(/cnae[:\s]*[\d.]+/i, '').trim()).filter(Boolean)[0] || null;
    return { codigos: [...new Set(codigos)], descripcion };
  }

  function modelos(v) {
    const t = texto(v);
    if (!t) return [];
    return [...new Set((t.match(/\b\d{3}\b/g) || []))];
  }

  // ---------------------------------------------------------------------------
  // Hoja principal de clientes
  // ---------------------------------------------------------------------------
  const COLUMNAS = {
    id: ['id'],
    razon_social: ['nombre o razon social', 'razon social', 'nombre'],
    nif: ['n.i.f.', 'nif', 'nif/cif', 'cif', 'dni'],
    estado: ['estado del cliente', 'estado'],
    direccion: ['direccion', 'domicilio'],
    poblacion: ['poblacion', 'municipio', 'ciudad'],
    telefono: ['telefono', 'movil'],
    tipo: ['tipo de cliente', 'forma juridica'],
    fecha_accion: ['fecha proxima accion'],
    accion: ['accion a ejecutar'],
    prioridad: ['nivel de prioridad de la accion', 'prioridad'],
    fecha_nacimiento: ['fecha nacimiento', 'fecha de nacimiento'],
    fecha_alta: ['fecha de alta'],
    firma: ['vencimiento firma digital', 'caducidad certificado'],
    tarifa_plana: ['fecha de renovacion tarifa plana', 'fin tarifa plana'],
    obligaciones: ['obligaciones tributarias'],
    iae: ['iae aeat', 'iae', 'epigrafe iae'],
    cnae: ['cnae'],
    email: ['email', 'correo electronico'],
    fuente: ['fuente del contacto'],
    sector: ['sector/industria', 'sector'],
    web: ['pagina web o red social', 'web'],
    servicio: ['servicio contratado'],
    frecuencia: ['frecuencia de pago'],
    tarifa: ['monto de la tarifa bi (€)', 'monto de la tarifa bi', 'tarifa'],
    facturas_pendientes: ['facturas pendientes'],
    notas: ['notas']
  };

  function mapaColumnas(cabecera) {
    const idx = {};
    const claves = cabecera.map(clave);
    for (const [campo, nombres] of Object.entries(COLUMNAS)) {
      const i = claves.findIndex((c) => nombres.includes(c));
      if (i >= 0) idx[campo] = i;
    }
    return idx;
  }

  function buscarHojaClientes(hojas) {
    for (const [nombre, filas] of Object.entries(hojas)) {
      for (let f = 0; f < Math.min(filas.length, 10); f++) {
        const idx = mapaColumnas(filas[f] || []);
        if (idx.razon_social != null && (idx.nif != null || idx.tipo != null)) return { nombre, filas, fila: f, idx };
      }
    }
    return null;
  }

  function leerCliente(fila, idx, n, avisos) {
    const v = (campo) => (idx[campo] == null ? null : fila[idx[campo]]);
    const nombre = texto(v('razon_social'));
    if (!nombre) return null;
    const aviso = (msg) => avisos.push({ fila: n, cliente: nombre, aviso: msg });

    const est = estado(v('estado'));
    if (!texto(v('estado'))) aviso('Sin estado: se importa como activo, revísalo.');
    const tipoTxt = clave(v('tipo'));
    const forma = FORMAS[tipoTxt] || (/\bs\.?l\.?\b|limitada/.test(tipoTxt) ? 'sl' : null);
    if (!forma) aviso(`Tipo de cliente "${v('tipo') ?? ''}" no reconocido: se importa como autónomo, revísalo.`);
    const nif = texto(v('nif'));
    if (!nif) aviso('Sin NIF/CIF: no se podrá detectar si ya existe al reimportar.');
    const ubi = ubicacion(v('direccion'), v('poblacion'));
    if (ubi.pais === 'ES' && !ubi.comunidad_autonoma) aviso(`No se pudo deducir la provincia de "${v('poblacion') ?? ''}": complétala en la ficha.`);

    const fechaAlta = fecha(v('fecha_alta')) || (est.estado === 'activo' ? est.desde : null);
    const fechaFirma = fecha(v('firma'));
    const firmaTxt = texto(v('firma'));
    if (firmaTxt && !fechaFirma && !/^pendiente$/i.test(firmaTxt)) aviso(`Vencimiento de firma digital "${firmaTxt}" no es una fecha: se guarda en notas.`);
    const finTarifa = fecha(v('tarifa_plana'));

    const iae = epigrafesIAE(v('iae'));
    const cnae = codigosCNAE(v('cnae'));
    const actividades = iae.map((e, i) => ({
      epigrafe_iae: e.codigo, cnae: i === 0 ? cnae.codigos[0] || null : null,
      descripcion: e.descripcion, principal: i === 0
    }));
    cnae.codigos.slice(iae.length ? 1 : 0).forEach((c, i) => actividades.push({
      epigrafe_iae: null, cnae: c, descripcion: iae.length ? null : cnae.descripcion, principal: !iae.length && i === 0
    }));

    const datos = {
      razon_social: nombre,
      forma_juridica: forma || 'autonomo',
      nif,
      direccion: texto(v('direccion')),
      telefono: telefono(v('telefono')),
      email: texto(v('email')),
      ...ubi,
      epigrafe_iae: iae[0] ? iae[0].codigo : null,
      cnae: cnae.codigos[0] || null,
      fecha_nacimiento: fecha(v('fecha_nacimiento')),
      fecha_alta: fechaAlta,
      fin_tarifa_plana: finTarifa,
      sector: texto(v('sector')),
      web: texto(v('web')),
      fuente_contacto: texto(v('fuente')),
      servicio_contratado: texto(v('servicio')),
      frecuencia_pago: texto(v('frecuencia')),
      modelos_habituales: modelos(v('obligaciones')),
      estado: est.estado,
      fecha_baja: est.estado === 'baja' ? est.desde : null
    };

    const tareas = [];
    const accion = texto(v('accion'));
    if (accion) tareas.push({ accion, fecha: fecha(v('fecha_accion')), prioridad: clave(v('prioridad')) || null });

    const notas = [];
    if (firmaTxt && !fechaFirma) notas.push(`Firma digital: ${firmaTxt}`);
    if (texto(v('facturas_pendientes'))) notas.push(`Facturas pendientes: ${texto(v('facturas_pendientes'))}`);
    if (texto(v('notas'))) notas.push(texto(v('notas')));

    const cuota = importe(v('tarifa'));
    return {
      fila: n,
      datos,
      actividades,
      tareas,
      notas,
      certificado: fechaFirma ? { titular: nombre, fecha_caducidad: fechaFirma } : null,
      suscripcion: cuota != null ? { cuota_base: cuota } : null,
      obligaciones: []
    };
  }

  // ---------------------------------------------------------------------------
  // Hojas trimestrales ("1T 2026", "2T 2026"...)
  // ---------------------------------------------------------------------------
  const PLAZO_TRIMESTRE = { '1T': ['04', '20'], '2T': ['07', '20'], '3T': ['10', '20'] };

  function fechaLimite(modelo, ejercicio, periodo) {
    if (modelo === '200') return `${ejercicio + 1}-07-25`;
    if (modelo === 'CCAA') return `${ejercicio + 1}-07-30`;
    if (periodo === '4T') return `${ejercicio + 1}-01-${['111', '115', '123'].includes(modelo) ? '20' : '30'}`;
    const p = PLAZO_TRIMESTRE[periodo];
    return p ? `${ejercicio}-${p[0]}-${p[1]}` : `${ejercicio}-12-31`;
  }

  function estadoObligacion(v) {
    const t = clave(v);
    if (!t) return null;
    if (/^(ok|presentad|hecho|si|enviado)/.test(t)) return 'presentada';
    if (/^n\/?a$|no aplica/.test(t)) return 'no_aplica';
    if (/aplaz/.test(t)) return 'aplazada';
    return 'pendiente';
  }

  function leerTrimestre(nombre, filas, porNombre) {
    const m = clave(nombre).match(/^([1-4])t\s*(\d{4})$/);
    if (!m) return 0;
    const periodo = `${m[1]}T`, ejercicio = Number(m[2]);
    const cab = filas[0] || [];
    const cols = cab.map((c, i) => {
      const k = clave(c);
      if (/cuentas anuales/.test(k)) return { i, modelo: 'CCAA' };
      const mm = k.match(/mod\.?\s*(\d{3})/);
      return mm ? { i, modelo: mm[1] } : null;
    }).filter(Boolean);
    const colEmail = cab.findIndex((c) => /correo/.test(clave(c)));
    let n = 0;
    for (const fila of filas.slice(1)) {
      const cli = porNombre.get(clave(fila[0]));
      if (!cli) continue;
      const enviado = colEmail >= 0 && estadoObligacion(fila[colEmail]) === 'presentada';
      for (const { i, modelo } of cols) {
        const est = estadoObligacion(fila[i]);
        if (!est) continue;
        cli.obligaciones.push({ modelo, ejercicio, periodo: modelo === '200' || modelo === 'CCAA' ? '0A' : periodo,
          fecha_limite: fechaLimite(modelo, modelo === '200' || modelo === 'CCAA' ? ejercicio - 1 : ejercicio, periodo),
          estado: est, enviado_por_email: enviado });
        n++;
      }
    }
    return n;
  }

  // ---------------------------------------------------------------------------
  // Punto de entrada
  // ---------------------------------------------------------------------------
  function interpretar(hojas) {
    const avisos = [];
    const hoja = buscarHojaClientes(hojas);
    if (!hoja) return { clientes: [], avisos: [{ aviso: 'No encuentro una hoja con columnas "Nombre o Razón social" y "N.I.F." o "Tipo de Cliente".' }] };

    const clientes = [];
    const nifs = new Map();
    hoja.filas.slice(hoja.fila + 1).forEach((fila, i) => {
      const c = leerCliente(fila || [], hoja.idx, hoja.fila + i + 2, avisos);
      if (!c) return;
      const k = c.datos.nif ? c.datos.nif.toUpperCase().replace(/[^0-9A-Z]/g, '') : null;
      if (k && nifs.has(k)) {
        avisos.push({ fila: c.fila, cliente: c.datos.razon_social, aviso: `NIF repetido (también en la fila ${nifs.get(k)}): se omite esta fila.` });
        return;
      }
      if (k) nifs.set(k, c.fila);
      clientes.push(c);
    });

    const porNombre = new Map(clientes.map((c) => [clave(c.datos.razon_social), c]));
    let obligaciones = 0;
    for (const [nombre, filas] of Object.entries(hojas)) {
      if (nombre !== hoja.nombre) obligaciones += leerTrimestre(nombre, filas, porNombre);
    }

    return {
      clientes,
      avisos,
      resumen: {
        hoja: hoja.nombre,
        total: clientes.length,
        activos: clientes.filter((c) => c.datos.estado === 'activo').length,
        bajas: clientes.filter((c) => c.datos.estado === 'baja').length,
        obligaciones
      }
    };
  }

  return { interpretar, _util: { fecha, estado, ubicacion, epigrafesIAE, codigosCNAE, modelos, fechaLimite, estadoObligacion } };
});
