// API de cálculo fiscal y financiero · Negocios con Claridad
//   GET  /api/parametros            → parámetros normativos y calendario fiscal
//   POST /api/calcular              → diagnóstico completo (body JSON con los datos del negocio)
//   POST /api/calcular?accion=reda  → solo comprobación REDA (IVA anual)
//   POST /api/calcular?accion=pagos-fraccionados | modulos | autonomo-vs-sl
const M = require('../../assets/motor-fiscal.js');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8'
};
const responder = (statusCode, body) => ({ statusCode, headers: CORS, body: JSON.stringify(body, (k, v) => (v === Infinity ? null : v), 2) });

const ACCIONES = {
  diagnostico: (d) => M.diagnostico(d),
  reda: (d) => M.reda(d),
  'pagos-fraccionados': (d) => M.pagosFraccionados2027(d),
  modulos: (d) => M.limitesModulos(d),
  'autonomo-vs-sl': (d) => M.comparativaAutonomoVsSL(d),
  'extraccion-socio': (d) => M.extraccionSocio(d)
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
  const accion = (event.queryStringParameters && event.queryStringParameters.accion) ||
    (/\/parametros\/?$/.test(event.path || '') ? 'parametros' : 'diagnostico');

  if (event.httpMethod === 'GET') {
    if (accion === 'parametros') return responder(200, { parametros: M.PARAMETROS, calendario: M.CALENDARIO });
    return responder(200, {
      api: 'Negocios con Claridad · Motor Fiscal y Financiero',
      version: M.PARAMETROS.version,
      uso: 'POST /api/calcular con un JSON. Acciones (?accion=): ' + Object.keys(ACCIONES).join(', '),
      campos: M.CAMPOS,
      aviso: 'Estimaciones orientativas. No sustituyen al asesoramiento profesional.'
    });
  }
  if (event.httpMethod !== 'POST') return responder(405, { error: 'Método no permitido' });
  if (!ACCIONES[accion]) return responder(400, { error: `Acción desconocida: ${accion}` });
  if ((event.body || '').length > 20000) return responder(413, { error: 'Petición demasiado grande' });

  let datos;
  try {
    datos = JSON.parse(event.body || '{}');
  } catch (e) {
    return responder(400, { error: 'El cuerpo debe ser JSON válido' });
  }
  try {
    return responder(200, { accion, version: M.PARAMETROS.version, resultado: ACCIONES[accion](datos) });
  } catch (e) {
    return responder(500, { error: 'Error de cálculo', detalle: String(e.message || e) });
  }
};
