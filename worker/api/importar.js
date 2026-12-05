/*
 * M4 · Copia única de los datos de Supabase a D1.
 *
 * La asesora (con doble factor) abre /crm/importar.html, elige el CSV que exporta
 * db/migracion/exportar-supabase.sql y la página manda las filas por tandas aquí.
 * El cifrado (NIF, dirección, teléfonos, notas) se hace en el servidor con DATA_KEY,
 * igual que al guardar desde el CRM. Se puede repetir sin duplicar: cada fila se
 * inserta o se actualiza por su clave.
 */
import { json, cifrar } from './util.js';
import { esquema, aSqlite, lotes, ErrorDatos } from './datos.js';

// Tablas que se pueden copiar, en el orden en que deben llegar (por las referencias).
export const ORDEN = [
  'clientes', 'usuarios', 'contactos', 'suscripciones', 'certificados_digitales', 'notas', 'actividades',
  'tareas', 'documentos', 'obligaciones', 'importaciones', 'saldos_cuentas', 'estados_financieros', 'ratios',
  'acciones_mejora', 'proyecciones', 'fuentes', 'novedades', 'propuestas', 'ejecuciones_motor', 'noticias',
  'ajustes_motor', 'registro_accesos', 'consultas_asistente', 'plantillas_correo', 'correos_enviados',
  'declaraciones', 'mayor_mensual', 'tramites', 'recordatorios'
];

// Campos que llegan descifrados y se guardan cifrados.
const CIFRAR = {
  clientes: { nif: 'nif_cifrado', direccion: 'direccion_cifrada', telefono: 'telefono_cifrado' },
  contactos: { email: 'email_cifrado', telefono: 'telefono_cifrado' },
  notas: { texto: 'texto_cifrado' }
};

// Columnas que apuntan a un usuario: el id de la asesora en Supabase pasa a ser el suyo en Cloudflare.
const COLUMNAS_USUARIO = new Set(['usuario_id', 'subido_por', 'creado_por', 'cargado_por', 'importado_por', 'aprobada_por']);

const FECHA_HORA = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?([+-]\d{2}(:?\d{2})?|Z)$/;
export function normalizar(v) {
  if (typeof v === 'string' && FECHA_HORA.test(v)) {
    const d = new Date(v.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
    if (!isNaN(d)) return d.toISOString();
  }
  return v;
}

const UUID = /^[0-9a-f-]{36}$/i;

/** Prepara una fila exportada de Supabase para D1 (sin tocar la base). */
export async function prepararFila(env, t, tabla, fila, asesoras, usuarioId) {
  const f = { ...fila };
  const cif = CIFRAR[tabla];
  if (cif) for (const [claro, cifrado] of Object.entries(cif)) {
    if (claro in f) {
      const v = f[claro] == null || String(f[claro]).trim() === '' ? null : String(f[claro]).trim();
      f[cifrado] = v == null ? null : await cifrar(env, v);
      delete f[claro];
    }
  }
  const out = {};
  for (const [k, v] of Object.entries(f)) {
    if (!t.columnas.has(k)) continue;           // columnas que no existen en D1 (o calculadas)
    let valor = normalizar(v);
    if (COLUMNAS_USUARIO.has(k) && valor && asesoras.includes(valor)) valor = usuarioId;
    out[k] = aSqlite(t.columnas.get(k), valor);
  }
  return out;
}

export async function rutasImportar(sub, req, env, c) {
  if (!c || c.rol !== 'asesora') throw new ErrorDatos('Solo la asesora, con el doble factor activo, puede copiar los datos.', 403, '42501');
  const db = env.DB;
  const esq = await esquema(db);

  if (sub === 'contar') {
    const r = await db.batch(ORDEN.filter((x) => esq[x]).map((x) => db.prepare(`SELECT '${x}' AS tabla, count(*) AS n FROM "${x}"`)));
    return json({ data: Object.fromEntries(r.map((x) => [x.results[0].tabla, x.results[0].n])) });
  }

  if (sub !== 'filas' || req.method !== 'POST') return json({ error: 'No existe' }, 404);
  const { tabla, filas, asesoras = [] } = await req.json();
  if (!ORDEN.includes(tabla) || !esq[tabla]) throw new ErrorDatos(`No se puede copiar la tabla ${tabla}.`, 400);
  if (!Array.isArray(filas) || filas.length > 200) throw new ErrorDatos('Manda entre 0 y 200 filas por tanda.', 400);
  if (!Array.isArray(asesoras) || asesoras.some((x) => !UUID.test(x))) throw new ErrorDatos('Lista de asesoras no válida.', 400);
  const t = esq[tabla];
  const sentencias = [];
  let omitidas = 0;

  for (const original of filas) {
    if (tabla === 'usuarios') {
      if (original.rol === 'asesora') { omitidas++; continue; }   // la asesora ya tiene su cuenta nueva
      if (!original.email) { omitidas++; continue; }
      sentencias.push(db.prepare('INSERT INTO cuentas (id, email) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET email = excluded.email')
        .bind(original.id, String(original.email).trim().toLowerCase()));
    }
    const fila = await prepararFila(env, t, tabla, original, asesoras, c.usuarioId);
    if (tabla === 'registro_accesos') {
      delete fila.id;   // el número lo pone D1; se evita duplicar si se repite la copia
      const cols = Object.keys(fila);
      const cond = ['accion', 'tabla', 'registro_id', 'ocurrido_en'].map((k) => `"${k}" IS ?`).join(' AND ');
      sentencias.push(db.prepare(
        `INSERT INTO registro_accesos (${cols.map((k) => `"${k}"`).join(', ')}) SELECT ${cols.map(() => '?').join(', ')}
         WHERE NOT EXISTS (SELECT 1 FROM registro_accesos WHERE ${cond})`
      ).bind(...cols.map((k) => fila[k]), fila.accion ?? null, fila.tabla ?? null, fila.registro_id ?? null, fila.ocurrido_en ?? null));
      continue;
    }
    const cols = Object.keys(fila);
    const pk = t.pk.length ? t.pk : ['id'];
    if (!pk.every((k) => k in fila)) { omitidas++; continue; }
    const resto = cols.filter((k) => !pk.includes(k));
    const sql = `INSERT INTO "${tabla}" (${cols.map((k) => `"${k}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
      ON CONFLICT(${pk.map((k) => `"${k}"`).join(', ')}) DO ${resto.length ? 'UPDATE SET ' + resto.map((k) => `"${k}" = excluded."${k}"`).join(', ') : 'NOTHING'}`;
    sentencias.push(db.prepare(sql).bind(...cols.map((k) => fila[k])));
  }
  if (sentencias.length) await lotes(db, sentencias);
  if (tabla === 'clientes' || tabla === 'usuarios') {
    await db.prepare("INSERT INTO registro_accesos (usuario_id, accion, tabla, ip) VALUES (?, 'importacion_supabase', ?, ?)")
      .bind(c.usuarioId, tabla, c.ip || null).run();
  }
  return json({ data: { copiadas: filas.length - omitidas, omitidas } });
}
