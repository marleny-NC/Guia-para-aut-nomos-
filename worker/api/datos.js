/*
 * Consultas a la base de datos D1 con las mismas piezas que usaba la web con Supabase:
 * select / insert / update / upsert / delete con filtros eq, neq, gt, gte, lt, lte,
 * in, is, not, contains, like, ilike, orden y límite.
 *
 * La web manda la consulta «descrita» (nunca SQL). Aquí se comprueba que la tabla y
 * cada columna existen, se añaden las reglas de reglas.js y se monta el SQL con
 * parámetros (?), así que no hay forma de inyectar SQL.
 */
import { INTERNAS, AUDITADAS, AUTOR, LECTURA_CLIENTE, ALTA_CLIENTE, BAJA_CLIENTE, asesoraPuede } from './reglas.js';
import { descifrar } from './util.js';

export class ErrorDatos extends Error {
  constructor(mensaje, estado = 400, codigo) { super(mensaje); this.estado = estado; this.codigo = codigo; }
}
const sinPermiso = (detalle) => new ErrorDatos('permission denied: ' + detalle, 403, '42501');

// ---------------------------------------------------------------------------
// Esquema: columnas y tipos de cada tabla (se lee una vez por instancia)
// ---------------------------------------------------------------------------
let esquemaCache = null;
export async function esquema(db) {
  if (esquemaCache) return esquemaCache;
  const r = await db.prepare(
    `SELECT m.name AS tabla, p.name AS columna, upper(p.type) AS tipo, p.pk AS pk
     FROM sqlite_master m JOIN pragma_table_info(m.name) p
     WHERE m.type = 'table' AND m.name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND m.name NOT LIKE 'sqlite\\_%' ESCAPE '\\'`
  ).all();
  const t = {};
  for (const f of r.results) {
    if (!t[f.tabla]) t[f.tabla] = { columnas: new Map(), pk: [] };
    t[f.tabla].columnas.set(f.columna, f.tipo);
    if (f.pk) t[f.tabla].pk.push(f.columna);
  }
  esquemaCache = t;
  return t;
}
export const olvidarEsquema = () => { esquemaCache = null; };

/** Vistas de solo lectura para la asesora (antes vistas de Supabase con descifrado). */
const VISTAS = {
  clientes_crm: { base: 'clientes', descifrar: { nif: 'nif_cifrado', direccion: 'direccion_cifrada', telefono: 'telefono_cifrado' } },
  notas_crm: { base: 'notas', descifrar: { texto: 'texto_cifrado' }, ocultar: ['texto_cifrado'] }
};

const q = (id) => '"' + id + '"';

function info(esq, tabla) {
  const t = esq[tabla];
  if (!t || INTERNAS.has(tabla)) throw new ErrorDatos(`relation "${tabla}" does not exist`, 404, '42P01');
  return t;
}
function columna(t, tabla, col) {
  if (!t.columnas.has(col)) throw new ErrorDatos(`column ${tabla}.${col} does not exist`, 400, '42703');
  return q(col);
}

// ---------------------------------------------------------------------------
// Conversión de valores entre la web (JSON) y SQLite
// ---------------------------------------------------------------------------
export function aSqlite(tipo, v) {
  if (v === undefined) return null;
  if (v === null) return null;
  if (tipo === 'BOOLINT') return v === true || v === 1 || v === 'true' ? 1 : 0;
  if (tipo === 'JSONTEXT') return typeof v === 'string' ? v : JSON.stringify(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}
export function deSqlite(t, fila) {
  const out = {};
  for (const [k, v] of Object.entries(fila)) {
    const tipo = t.columnas.get(k);
    if (v == null) out[k] = null;
    else if (tipo === 'BOOLINT') out[k] = v === 1 || v === true;
    else if (tipo === 'JSONTEXT') { try { out[k] = JSON.parse(v); } catch { out[k] = v; } }
    else out[k] = v;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Filtros
// ---------------------------------------------------------------------------
function filtroSql(t, tabla, [col, op, valor], negado = false) {
  const c = columna(t, tabla, col);
  const tipo = t.columnas.get(col);
  const v = (x) => aSqlite(tipo === 'JSONTEXT' ? 'TEXT' : tipo, x);
  let sql, params = [];
  switch (op) {
    case 'eq': sql = `${c} = ?`; params = [v(valor)]; break;
    case 'neq': sql = `${c} <> ?`; params = [v(valor)]; break;
    case 'gt': sql = `${c} > ?`; params = [v(valor)]; break;
    case 'gte': sql = `${c} >= ?`; params = [v(valor)]; break;
    case 'lt': sql = `${c} < ?`; params = [v(valor)]; break;
    case 'lte': sql = `${c} <= ?`; params = [v(valor)]; break;
    case 'like': sql = `${c} LIKE ?`; params = [String(valor)]; break;
    case 'ilike': sql = `lower(${c}) LIKE lower(?)`; params = [String(valor)]; break;
    case 'in': {
      const lista = Array.isArray(valor) ? valor : [];
      if (!lista.length) { sql = '0 = 1'; break; }
      if (lista.length > 90) throw new ErrorDatos('Demasiados valores en un filtro «in» (máximo 90).');
      sql = `${c} IN (${lista.map(() => '?').join(', ')})`; params = lista.map(v); break;
    }
    case 'is':
      if (valor === null || valor === 'null') sql = `${c} IS NULL`;
      else if (valor === true || valor === 'true') sql = `${c} = 1`;
      else if (valor === false || valor === 'false') sql = `${c} = 0`;
      else throw new ErrorDatos('Valor no válido para «is».');
      break;
    case 'contains': {
      const lista = Array.isArray(valor) ? valor : [valor];
      if (!lista.length) { sql = '1 = 1'; break; }
      sql = lista.map(() => `EXISTS (SELECT 1 FROM json_each(${c}) WHERE value = ?)`).join(' AND ');
      params = lista;
      break;
    }
    default: throw new ErrorDatos(`Operador no admitido: ${op}`);
  }
  return { sql: negado ? `NOT (${sql})` : sql, params };
}
function where(t, tabla, filtros, extra) {
  const partes = [], params = [];
  for (const f of filtros || []) {
    const r = f[0] === 'not' ? filtroSql(t, tabla, f.slice(1), true) : filtroSql(t, tabla, f);
    partes.push(r.sql); params.push(...r.params);
  }
  if (extra) { partes.push(`(${extra.sql})`); params.push(...extra.params); }
  return { sql: partes.length ? ' WHERE ' + partes.join(' AND ') : '', params };
}

function listaColumnas(t, tabla, texto, ocultar = []) {
  const s = String(texto == null ? '*' : texto).trim();
  if (s === '*' || s === '') return [...t.columnas.keys()].filter((c) => !ocultar.includes(c));
  return s.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    if (!/^[a-z_][a-z0-9_]*$/i.test(x)) throw new ErrorDatos(`Columna no válida: ${x}`);
    return x;
  });
}

// ---------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------
/**
 * p = { tabla, op, columnas, filtros, orden, limite, valores, onConflict, devolver, cuenta, head, unico }
 * c = { usuarioId, rol, clienteId, env }
 * Devuelve { data, count }.
 */
export async function ejecutar(db, c, p) {
  const esq = await esquema(db);
  const op = p.op || 'select';
  const vista = VISTAS[p.tabla];
  if (vista) {
    if (c.rol !== 'asesora' || op !== 'select') throw sinPermiso(p.tabla);
    const t = info(esq, vista.base);
    const virtuales = Object.keys(vista.descifrar);
    let pedidas = listaColumnas(t, vista.base, p.columnas, vista.ocultar);
    if (!p.columnas || String(p.columnas).trim() === '*') pedidas = [...new Set([...pedidas, ...virtuales])];
    const reales = pedidas.filter((x) => !virtuales.includes(x));
    const necesarias = [...new Set([...reales, ...pedidas.filter((x) => virtuales.includes(x)).map((x) => vista.descifrar[x])])];
    const r = await seleccionar(db, t, vista.base, { ...p, columnas: necesarias.join(', ') || 'id' }, null);
    for (const fila of r.data) {
      for (const v of virtuales) if (pedidas.includes(v)) fila[v] = await descifrar(c.env, fila[vista.descifrar[v]]);
      for (const x of Object.keys(fila)) if (!pedidas.includes(x)) delete fila[x];
    }
    return r;
  }

  const t = info(esq, p.tabla);
  const esAsesora = c.rol === 'asesora';
  if (esAsesora && !asesoraPuede(p.tabla, op)) throw sinPermiso(`${op} en ${p.tabla}`);

  if (op === 'select') {
    let extra = null;
    if (!esAsesora) {
      const regla = LECTURA_CLIENTE[p.tabla];
      if (!regla) return { data: [], count: 0 };   // como RLS: no ve filas
      extra = regla(c);
    }
    return seleccionar(db, t, p.tabla, p, extra);
  }
  if (op === 'insert' || op === 'upsert') return insertar(db, t, c, p, esAsesora);
  if (op === 'update') {
    if (!esAsesora) throw sinPermiso(`update en ${p.tabla}`);
    return actualizar(db, t, c, p);
  }
  if (op === 'delete') {
    let extra = null;
    if (!esAsesora) {
      const regla = BAJA_CLIENTE[p.tabla];
      if (!regla) throw sinPermiso(`delete en ${p.tabla}`);
      extra = regla(c);
    }
    return borrar(db, t, c, p, extra);
  }
  throw new ErrorDatos('Operación no reconocida.');
}

async function seleccionar(db, t, tabla, p, extra) {
  const w = where(t, tabla, p.filtros, extra);
  if (p.head) {
    const r = await db.prepare(`SELECT count(*) AS n FROM ${q(tabla)}${w.sql}`).bind(...w.params).first();
    return { data: null, count: r ? r.n : 0 };
  }
  const cols = listaColumnas(t, tabla, p.columnas).map((x) => columna(t, tabla, x));
  let sql = `SELECT ${cols.join(', ')} FROM ${q(tabla)}${w.sql}`;
  const orden = (p.orden || []).map(([col, asc]) => {
    const cc = columna(t, tabla, col);
    // Como en PostgreSQL: ascendente con vacíos al final, descendente con vacíos al principio
    return asc === false ? `(${cc} IS NULL) DESC, ${cc} DESC` : `(${cc} IS NULL) ASC, ${cc} ASC`;
  });
  if (orden.length) sql += ' ORDER BY ' + orden.join(', ');
  const limite = Number(p.limite);
  if (Number.isFinite(limite) && limite > 0) sql += ` LIMIT ${Math.min(Math.floor(limite), 10000)}`;
  const r = await db.prepare(sql).bind(...w.params).all();
  const data = r.results.map((f) => deSqlite(t, f));
  let count = null;
  if (p.cuenta) {
    const n = await db.prepare(`SELECT count(*) AS n FROM ${q(tabla)}${w.sql}`).bind(...w.params).first();
    count = n ? n.n : 0;
  }
  return { data, count };
}

function prepararFila(t, tabla, fila, c) {
  if (!fila || typeof fila !== 'object' || Array.isArray(fila)) throw new ErrorDatos('Fila no válida.');
  const f = { ...fila };
  const autor = AUTOR[tabla];
  if (autor && f[autor] == null) f[autor] = c.usuarioId;
  if (t.pk.length === 1 && t.pk[0] === 'id' && t.columnas.get('id') === 'TEXT' && f.id == null) f.id = crypto.randomUUID();
  for (const k of Object.keys(f)) columna(t, tabla, k);
  return f;
}

async function insertar(db, t, c, p, esAsesora) {
  const tabla = p.tabla;
  const filas = (Array.isArray(p.valores) ? p.valores : [p.valores]).map((f) => prepararFila(t, tabla, f, c));
  if (!filas.length) return { data: [], count: 0 };
  if (!esAsesora) {
    const ok = ALTA_CLIENTE[tabla];
    if (!ok || p.op === 'upsert' || !filas.every((f) => ok(f, c))) throw sinPermiso(`insert en ${tabla}`);
  }
  const conflicto = p.op === 'upsert'
    ? String(p.onConflict || t.pk.join(',')).split(',').map((x) => x.trim()).filter(Boolean)
    : null;
  if (conflicto) conflicto.forEach((x) => columna(t, tabla, x));
  const devolverCols = p.devolver ? listaColumnas(t, tabla, p.devolver === true ? '*' : p.devolver).map((x) => columna(t, tabla, x)) : [];
  const auditar = AUDITADAS.has(tabla);
  const ret = [...new Set([...devolverCols, ...(auditar ? ['"id"'].filter(() => t.columnas.has('id')) : []),
    ...(auditar && t.columnas.has('cliente_id') ? ['"cliente_id"'] : [])])];

  const sentencias = filas.map((f) => {
    const cols = Object.keys(f);
    let sql = `INSERT INTO ${q(tabla)} (${cols.map(q).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
    if (conflicto) {
      const actualizar = cols.filter((x) => !conflicto.includes(x));
      sql += ` ON CONFLICT (${conflicto.map(q).join(', ')}) DO ` +
        (actualizar.length ? `UPDATE SET ${actualizar.map((x) => `${q(x)} = excluded.${q(x)}`).join(', ')}` : 'NOTHING');
    }
    if (ret.length) sql += ` RETURNING ${ret.join(', ')}`;
    return db.prepare(sql).bind(...cols.map((k) => aSqlite(t.columnas.get(k), f[k])));
  });
  const res = await lotes(db, sentencias);
  const devueltas = res.flatMap((r) => r.results || []);
  if (auditar) await auditarFilas(db, c, tabla, conflicto ? 'upsert' : 'insert', devueltas);
  return { data: p.devolver ? devueltas.map((f) => recortar(deSqlite(t, f), devolverCols)) : null, count: null };
}

async function actualizar(db, t, c, p) {
  const tabla = p.tabla;
  if (!p.filtros || !p.filtros.length) throw new ErrorDatos('Para cambiar datos hace falta al menos un filtro.');
  const v = p.valores || {};
  const cols = Object.keys(v);
  if (!cols.length) throw new ErrorDatos('No hay nada que cambiar.');
  cols.forEach((x) => columna(t, tabla, x));
  const w = where(t, tabla, p.filtros, null);
  const devolverCols = p.devolver ? listaColumnas(t, tabla, p.devolver === true ? '*' : p.devolver).map((x) => columna(t, tabla, x)) : [];
  const auditar = AUDITADAS.has(tabla);
  const ret = [...new Set([...devolverCols, ...(auditar && t.columnas.has('id') ? ['"id"'] : []), ...(auditar && t.columnas.has('cliente_id') ? ['"cliente_id"'] : [])])];
  const sql = `UPDATE ${q(tabla)} SET ${cols.map((x) => `${q(x)} = ?`).join(', ')}${w.sql}${ret.length ? ' RETURNING ' + ret.join(', ') : ''}`;
  const r = await db.prepare(sql).bind(...cols.map((k) => aSqlite(t.columnas.get(k), v[k])), ...w.params).all();
  if (auditar) await auditarFilas(db, c, tabla, 'update', r.results);
  return { data: p.devolver ? r.results.map((f) => recortar(deSqlite(t, f), devolverCols)) : null, count: null };
}

async function borrar(db, t, c, p, extra) {
  const tabla = p.tabla;
  if (!p.filtros || !p.filtros.length) throw new ErrorDatos('Para borrar datos hace falta al menos un filtro.');
  const w = where(t, tabla, p.filtros, extra);
  const devolverCols = p.devolver ? listaColumnas(t, tabla, p.devolver === true ? '*' : p.devolver).map((x) => columna(t, tabla, x)) : [];
  const auditar = AUDITADAS.has(tabla);
  const ret = [...new Set([...devolverCols, ...(auditar && t.columnas.has('id') ? ['"id"'] : []), ...(auditar && t.columnas.has('cliente_id') ? ['"cliente_id"'] : [])])];
  const r = await db.prepare(`DELETE FROM ${q(tabla)}${w.sql}${ret.length ? ' RETURNING ' + ret.join(', ') : ''}`).bind(...w.params).all();
  if (auditar) await auditarFilas(db, c, tabla, 'delete', r.results);
  return { data: p.devolver ? r.results.map((f) => recortar(deSqlite(t, f), devolverCols)) : null, count: null };
}

const recortar = (fila, cols) => {
  const quiero = cols.map((x) => x.replace(/"/g, ''));
  const out = {};
  for (const k of quiero) if (k in fila) out[k] = fila[k];
  return out;
};

/** db.batch en grupos (cada lote cuenta como una sola consulta para los límites de D1). */
export async function lotes(db, sentencias, tam = 500) {
  const out = [];
  for (let i = 0; i < sentencias.length; i += tam) out.push(...(await db.batch(sentencias.slice(i, i + tam))));
  return out;
}

export async function auditarFilas(db, c, tabla, accion, filas) {
  if (!filas || !filas.length) return;
  const s = db.prepare('INSERT INTO registro_accesos (usuario_id, accion, tabla, registro_id, cliente_id, ip) VALUES (?, ?, ?, ?, ?, ?)');
  await lotes(db, filas.map((f) => s.bind(c.usuarioId || null, accion, tabla, f.id != null ? String(f.id) : null,
    f.cliente_id || (tabla === 'clientes' ? f.id : null) || null, c.ip || null)));
}
