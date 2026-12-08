/*
 * Quién puede ver y cambiar qué (antes, las reglas RLS de Supabase).
 *
 *   · La asesora, con su doble factor, puede todo en las tablas de trabajo.
 *   · El cliente solo LEE lo suyo, y solo lo que la asesora ha publicado o aprobado.
 *     Excepciones: puede subir sus documentos de empresa y sus declaraciones,
 *     borrar las declaraciones que subió él y guardar sus preguntas al asistente.
 *   · Las tablas internas (cuentas, sesiones, archivos...) nunca salen por la API.
 *
 * Cada regla de lectura del cliente devuelve un trozo de SQL (con ? para los
 * parámetros) que se añade al WHERE de su consulta. `t` es el nombre de la tabla.
 */

export const INTERNAS = new Set([
  'cuentas', 'sesiones', 'enlaces_acceso', 'archivos', 'archivos_trozos', 'descargas', 'sqlite_sequence', '_cf_KV', 'd1_migrations', 'token_importacion', 'traducciones'
]);

/** Tablas cuyos cambios quedan en el registro de accesos (RGPD). */
export const AUDITADAS = new Set([
  'clientes', 'contactos', 'actividades', 'tareas', 'documentos', 'suscripciones', 'certificados_digitales', 'notas',
  'obligaciones', 'importaciones', 'estados_financieros', 'proyecciones', 'propuestas', 'usuarios',
  'declaraciones', 'tramites', 'recordatorios'
]);

/** Columnas que se rellenan solas con el usuario que hace el cambio (antes default auth.uid()). */
export const AUTOR = { documentos: 'subido_por', declaraciones: 'creado_por', mayor_mensual: 'cargado_por', tramites: 'creado_por', recordatorios: 'creado_por' };

const propio = (c) => ({ sql: 'cliente_id = ?', params: [c.clienteId] });
const propioY = (extra) => (c) => ({ sql: `cliente_id = ? AND ${extra}`, params: [c.clienteId] });

/** Lectura del cliente: tabla → función que da el filtro obligatorio. Si no está, no puede leer. */
export const LECTURA_CLIENTE = {
  clientes: (c) => ({ sql: 'id = ?', params: [c.clienteId] }),
  usuarios: (c) => ({ sql: 'id = ?', params: [c.usuarioId] }),
  modelos_fiscales: () => ({ sql: '1 = 1', params: [] }),
  obligaciones: propio,
  certificados_digitales: propio,
  actividades: propio,
  documentos: propio,
  consultas_asistente: propio,
  estados_financieros: propioY("estado = 'publicada'"),
  proyecciones: propioY("estado = 'publicada'"),
  acciones_mejora: propioY("estado = 'publicada'"),
  declaraciones: propioY("estado = 'publicada'"),
  mayor_mensual: propioY("estado = 'publicada'"),
  tramites: propioY('visible_cliente = 1'),
  propuestas: propioY("estado = 'aprobada'"),
  ratios: (c) => ({
    sql: `cliente_id = ? AND EXISTS (SELECT 1 FROM estados_financieros e WHERE e.cliente_id = ratios.cliente_id
          AND e.periodo = ratios.periodo AND e.estado = 'publicada')`,
    params: [c.clienteId]
  }),
  saldos_cuentas: (c) => ({
    sql: `cliente_id = ? AND substr(cuenta, 1, 1) IN ('6', '7') AND EXISTS (SELECT 1 FROM estados_financieros e
          WHERE e.importacion_id = saldos_cuentas.importacion_id AND e.cliente_id = saldos_cuentas.cliente_id AND e.estado = 'publicada')`,
    params: [c.clienteId]
  }),
  // Noticias publicadas y dirigidas a su perfil (forma jurídica, comunidad, CNAE, si tiene trabajadores).
  // noticias.cnaes guarda el principio del código (p. ej. '56' = hostelería): encaja si su CNAE empieza así.
  noticias: (c) => ({
    sql: `estado = 'publicada'
      AND (formas_juridicas IS NULL OR EXISTS (SELECT 1 FROM json_each(noticias.formas_juridicas) j
           WHERE j.value = (SELECT forma_juridica FROM clientes WHERE id = ?)))
      AND (comunidades IS NULL OR EXISTS (SELECT 1 FROM json_each(noticias.comunidades) j
           WHERE j.value = (SELECT comunidad_autonoma FROM clientes WHERE id = ?)))
      AND (solo_con_empleados = 0 OR COALESCE((SELECT num_trabajadores FROM clientes WHERE id = ?), 0) > 0)
      AND (cnaes IS NULL OR EXISTS (SELECT 1 FROM json_each(noticias.cnaes) j
           WHERE (SELECT substr(replace(replace(cnae, '.', ''), ' ', ''), 1, length(j.value)) FROM clientes WHERE id = ?) = j.value
              OR EXISTS (SELECT 1 FROM actividades a WHERE a.cliente_id = ? AND a.fecha_baja IS NULL
                         AND substr(replace(replace(a.cnae, '.', ''), ' ', ''), 1, length(j.value)) = j.value)))`,
    params: [c.clienteId, c.clienteId, c.clienteId, c.clienteId, c.clienteId]
  })
};

const TIPOS_DOC_CLIENTE = ['alta_censal', 'escrituras', 'certificado', 'contrato', 'licencia', 'otro_empresa'];

/** Altas que puede hacer el cliente: tabla → comprobación de cada fila (true = permitida). */
export const ALTA_CLIENTE = {
  documentos: (f, c) => f.cliente_id === c.clienteId && f.subido_por === c.usuarioId && TIPOS_DOC_CLIENTE.includes(f.tipo),
  declaraciones: (f, c) => f.cliente_id === c.clienteId && f.origen === 'cliente' && (f.estado == null || f.estado === 'publicada')
    && f.creado_por === c.usuarioId,
  consultas_asistente: (f, c) => f.cliente_id === c.clienteId && f.usuario_id === c.usuarioId
};

/** Bajas que puede hacer el cliente: tabla → filtro obligatorio. */
export const BAJA_CLIENTE = {
  declaraciones: (c) => ({ sql: "cliente_id = ? AND origen = 'cliente' AND creado_por = ?", params: [c.clienteId, c.usuarioId] })
};

/** Lo que la asesora no puede hacer ni siquiera ella. */
export function asesoraPuede(tabla, op) {
  if (tabla === 'registro_accesos') return op === 'select' || op === 'insert';
  return true;
}
