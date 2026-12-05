/*
 * Funciones de la base de datos que la web llama con sb.rpc(...) (antes funciones
 * PL/pgSQL de Supabase). Mismos nombres y parámetros.
 */
import { cifrar, huellaNif, UUID } from './util.js';
import { ErrorDatos, auditarFilas, lotes } from './datos.js';

const soloAsesora = (c) => { if (!c || c.rol !== 'asesora') throw new ErrorDatos('permission denied: solo la asesora', 403, '42501'); };
const vacio = (v) => v == null || (typeof v === 'string' && v.trim() === '');
const num = (v) => (vacio(v) ? null : Number(v));

export async function llamarRpc(nombre, a, c) {
  const db = c.env.DB;
  switch (nombre) {
    case 'es_asesora': return c.rol === 'asesora';

    case 'registrar_acceso': {
      if (!c.usuarioId) throw new ErrorDatos('Auth session missing!', 401);
      const cliente = c.rol === 'cliente' ? c.clienteId : (UUID.test(String(a.p_cliente || '')) ? a.p_cliente : null);
      await db.prepare('INSERT INTO registro_accesos (usuario_id, accion, tabla, cliente_id, ip) VALUES (?, ?, ?, ?, ?)')
        .bind(c.usuarioId, String(a.p_accion || '').slice(0, 60), String(a.p_tabla || '').slice(0, 60), cliente, c.ip || null).run();
      return null;
    }

    case 'buscar_cliente_por_nif': {
      soloAsesora(c);
      const h = await huellaNif(a.p_nif);
      if (!h) return null;
      const r = await db.prepare('SELECT id FROM clientes WHERE nif_hash = ?').bind(h).first();
      return r ? r.id : null;
    }

    case 'guardar_nota': {
      soloAsesora(c);
      const id = crypto.randomUUID();
      await db.prepare('INSERT INTO notas (id, cliente_id, texto_cifrado) VALUES (?, ?, ?)').bind(id, a.p_cliente, await cifrar(c.env, a.p_texto)).run();
      await auditarFilas(db, c, 'notas', 'insert', [{ id, cliente_id: a.p_cliente }]);
      return id;
    }

    case 'guardar_cliente': return guardarCliente(a.datos || {}, a.p_id || null, c);

    case 'guardar_estado_financiero': return guardarEstadoFinanciero(a, c);

    case 'accesos_portal': {
      soloAsesora(c);
      const r = await db.prepare(
        `SELECT u.id AS usuario_id, k.email, u.nombre, k.ultimo_acceso, k.creado_en AS invitado_en, k.bloqueada AS bloqueado
         FROM usuarios u JOIN cuentas k ON k.id = u.id WHERE u.rol = 'cliente' AND u.cliente_id = ? ORDER BY k.creado_en`
      ).bind(a.p_cliente).all();
      return r.results.map((x) => ({ ...x, bloqueado: x.bloqueado === 1 }));
    }
  }
  throw new ErrorDatos(`function ${nombre} does not exist`, 404, '42883');
}

// Campos de texto: si llegan vacíos se guardan vacíos (null). «Fijos»: si llegan vacíos se conserva lo que había.
const TEXTO = ['email', 'codigo_postal', 'municipio', 'provincia', 'comunidad_autonoma', 'epigrafe_iae', 'cnae', 'regimen_iva',
  'regimen_directo', 'sector', 'web', 'fuente_contacto', 'servicio_contratado', 'frecuencia_pago', 'motivo_baja',
  'fecha_nacimiento', 'fin_tarifa_plana', 'fecha_baja', 'nombre_saludo'];
const FIJOS = ['razon_social', 'forma_juridica', 'pais', 'fecha_alta', 'estado'];

async function guardarCliente(d, id, c) {
  soloAsesora(c);
  const db = c.env.DB;
  const set = {};
  for (const k of FIJOS) if (!vacio(d[k])) set[k] = String(d[k]).trim();
  for (const k of TEXTO) if (k in d) set[k] = vacio(d[k]) ? null : String(d[k]).trim();
  if ('num_trabajadores' in d && !vacio(d.num_trabajadores)) set.num_trabajadores = parseInt(d.num_trabajadores, 10);
  if ('facturacion_anual' in d) set.facturacion_anual = num(d.facturacion_anual);
  if ('modelos_habituales' in d) set.modelos_habituales = JSON.stringify(Array.isArray(d.modelos_habituales) ? d.modelos_habituales.map(String) : []);
  if ('recibe_felicitacion' in d) set.recibe_felicitacion = d.recibe_felicitacion ? 1 : 0;
  if ('nif' in d) { set.nif_cifrado = await cifrar(c.env, d.nif); set.nif_hash = await huellaNif(d.nif); }
  if ('direccion' in d) set.direccion_cifrada = await cifrar(c.env, d.direccion);
  if ('telefono' in d) set.telefono_cifrado = await cifrar(c.env, d.telefono);

  let accion = 'update';
  if (!id) {
    id = crypto.randomUUID();
    accion = 'insert';
    await db.prepare('INSERT INTO clientes (id, razon_social, forma_juridica) VALUES (?, ?, ?)')
      .bind(id, set.razon_social || String(d.razon_social || '').trim(), set.forma_juridica || 'autonomo').run();
  }
  const cols = Object.keys(set);
  if (cols.length) {
    try {
      await db.prepare(`UPDATE clientes SET ${cols.map((k) => `"${k}" = ?`).join(', ')} WHERE id = ?`).bind(...cols.map((k) => set[k]), id).run();
    } catch (e) {
      if (/UNIQUE.*nif_hash/i.test(e.message)) throw new ErrorDatos('duplicate key value violates unique constraint "clientes_nif_hash_key": ya hay un cliente con ese NIF', 409, '23505');
      throw e;
    }
  }
  await auditarFilas(db, c, 'clientes', accion, [{ id }]);
  return id;
}

const PARTIDAS = ['activo_no_corriente', 'activo_corriente', 'existencias', 'deudores', 'clientes_comerciales', 'inversiones_financieras_cp',
  'otros_activos_corrientes', 'tesoreria', 'activo_total', 'capital_social', 'patrimonio_neto', 'activos_mantenidos_venta', 'deuda_financiera_cp',
  'pasivo_no_corriente', 'pasivo_corriente', 'proveedores_comerciales', 'deuda_financiera', 'pasivo_total', 'importe_neto_cifra_negocios',
  'aprovisionamientos', 'otros_ingresos_explotacion', 'gastos_personal', 'otros_gastos_explotacion', 'amortizaciones',
  'deterioro_enajenaciones_inmovilizado', 'otros_resultados_explotacion', 'resultado_explotacion', 'ebitda', 'ingresos_financieros',
  'gastos_financieros', 'otros_resultados_financieros', 'resultado_financiero', 'resultado_antes_impuestos', 'impuesto_beneficios',
  'resultado_ejercicio'];

/** Guarda de una vez (todo o nada) sumas y saldos, partidas y ratios. Vuelve a BORRADOR. */
async function guardarEstadoFinanciero(a, c) {
  soloAsesora(c);
  const db = c.env.DB;
  const cuadre = a.p_cuadre || {};
  if (!(cuadre.cuadra === true || cuadre.cuadra === 'true'))
    throw new ErrorDatos(`El balance no cuadra (diferencia ${cuadre.diferencia_balance}). No se guarda nada.`, 400);
  const ag = a.p_agregados || {};
  const cuentas = Array.isArray(a.p_cuentas) ? a.p_cuentas : [];
  const ratios = Array.isArray(a.p_ratios) ? a.p_ratios : [];
  const imp = crypto.randomUUID();
  const efNuevo = crypto.randomUUID();
  const s = [];
  s.push(db.prepare(`INSERT INTO importaciones (id, cliente_id, origen, tipo, periodo_desde, periodo_hasta, importado_por, resultado)
                     VALUES (?, ?, ?, 'sumas_saldos', ?, ?, ?, ?)`)
    .bind(imp, a.p_cliente, a.p_origen, a.p_fecha_inicio, a.p_fecha_cierre, c.usuarioId, JSON.stringify({ cuentas: cuentas.length, cuadre })));
  const ins = db.prepare('INSERT INTO saldos_cuentas (importacion_id, cliente_id, cuenta, descripcion, debe, haber, saldo) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const x of cuentas) s.push(ins.bind(imp, a.p_cliente, String(x.cuenta), x.descripcion == null ? null : String(x.descripcion), num(x.debe) || 0, num(x.haber) || 0, num(x.saldo)));
  const cols = ['id', 'cliente_id', 'periodo', 'fecha_inicio', 'fecha_cierre', 'importacion_id', 'tiene_balance', 'cuadre', 'version_formula', 'estado', 'iva_medio', ...PARTIDAS];
  const vals = [efNuevo, a.p_cliente, a.p_periodo, a.p_fecha_inicio, a.p_fecha_cierre, imp,
    ag.tiene_balance === false || ag.tiene_balance === 'false' ? 0 : 1, JSON.stringify(cuadre), a.p_version, 'borrador',
    vacio(ag.iva_medio) ? 0.21 : Number(ag.iva_medio), ...PARTIDAS.map((k) => num(ag[k]))];
  const actualizar = cols.filter((k) => !['id', 'cliente_id', 'periodo'].includes(k));
  s.push(db.prepare(`INSERT INTO estados_financieros (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
                     ON CONFLICT (cliente_id, periodo) DO UPDATE SET ${actualizar.map((k) => `${k} = excluded.${k}`).join(', ')}`).bind(...vals));
  s.push(db.prepare('DELETE FROM ratios WHERE cliente_id = ? AND periodo = ?').bind(a.p_cliente, a.p_periodo));
  const insR = db.prepare('INSERT INTO ratios (id, cliente_id, periodo, ratio, valor, valor_anterior, semaforo, version_formula) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const r of ratios) s.push(insR.bind(crypto.randomUUID(), a.p_cliente, a.p_periodo, String(r.clave), num(r.valor), num(r.anterior), r.semaforo || null, a.p_version));
  s.push(db.prepare('SELECT id FROM estados_financieros WHERE cliente_id = ? AND periodo = ?').bind(a.p_cliente, a.p_periodo));
  if (s.length > 3000) throw new ErrorDatos('Demasiadas cuentas en una sola importación (máximo unas 2.900).');
  const res = await db.batch(s);   // un solo lote = todo o nada
  const ef = res[res.length - 1].results[0].id;
  await auditarFilas(db, c, 'importaciones', 'insert', [{ id: imp, cliente_id: a.p_cliente }]);
  await auditarFilas(db, c, 'estados_financieros', 'upsert', [{ id: ef, cliente_id: a.p_cliente }]);
  return ef;
}

export { lotes };
