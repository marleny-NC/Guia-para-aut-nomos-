-- =============================================================================
-- Fase 3 · Ratios financieros. Ejecutar UNA vez en el proyecto que ya tiene
-- instaladas las Fases 1 y 2 (Supabase → SQL Editor → New query → Run).
-- Se puede ejecutar dos veces sin romper nada.
-- =============================================================================

-- 1) Nuevas partidas del balance y de la cuenta de resultados
alter table estados_financieros
  add column if not exists fecha_inicio               date,
  add column if not exists clientes_comerciales       numeric(14,2),
  add column if not exists inversiones_financieras_cp numeric(14,2),
  add column if not exists otros_activos_corrientes   numeric(14,2),
  add column if not exists activo_total               numeric(14,2),
  add column if not exists capital_social             numeric(14,2),
  add column if not exists proveedores_comerciales    numeric(14,2),
  add column if not exists pasivo_total               numeric(14,2),
  add column if not exists otros_ingresos_explotacion numeric(14,2),
  add column if not exists otros_resultados_explotacion numeric(14,2),
  add column if not exists deterioro_enajenaciones_inmovilizado numeric(14,2),
  add column if not exists resultado_explotacion      numeric(14,2),
  add column if not exists ebitda                     numeric(14,2),
  add column if not exists ingresos_financieros       numeric(14,2),
  add column if not exists otros_resultados_financieros numeric(14,2),
  add column if not exists resultado_financiero       numeric(14,2),
  add column if not exists impuesto_beneficios        numeric(14,2),
  add column if not exists activos_mantenidos_venta   numeric(14,2),
  add column if not exists deuda_financiera_cp        numeric(14,2),
  add column if not exists iva_medio                  numeric(5,4) not null default 0.21,
  add column if not exists tiene_balance              boolean not null default true,
  add column if not exists cuadre                     jsonb,
  add column if not exists version_formula            text,
  add column if not exists estado                     estado_publicacion not null default 'borrador',
  add column if not exists creado_en                  timestamptz not null default now();

-- 2) El cliente solo verá sus estados financieros y ratios cuando los publiques
drop policy if exists cliente_lee on estados_financieros;
create policy cliente_lee on estados_financieros for select
  using (cliente_id = mi_cliente() and estado = 'publicada');
drop policy if exists cliente_lee on ratios;
create policy cliente_lee on ratios for select
  using (cliente_id = mi_cliente() and exists (select 1 from estados_financieros e
         where e.cliente_id = ratios.cliente_id and e.periodo = ratios.periodo and e.estado = 'publicada'));

-- 3) Guardado de una importación de sumas y saldos (todo o nada)
-- Guardar de una vez (todo o nada) una importación de sumas y saldos, sus
-- partidas agregadas y sus ratios. Si el periodo ya existía, se sustituye y
-- vuelve a quedar en BORRADOR hasta que la asesora lo publique.
create or replace function guardar_estado_financiero(
  p_cliente uuid, p_periodo text, p_fecha_inicio date, p_fecha_cierre date, p_origen text,
  p_cuentas jsonb, p_agregados jsonb, p_cuadre jsonb, p_ratios jsonb, p_version text)
  returns uuid language plpgsql security invoker set search_path = public as $$
declare v_imp uuid; v_ef uuid; a jsonb := p_agregados;
  n numeric(14,2);
begin
  if not es_asesora() then raise exception 'Solo la asesora puede importar estados financieros'; end if;
  if not coalesce((p_cuadre->>'cuadra')::boolean, false) then
    raise exception 'El balance no cuadra (diferencia %). No se guarda nada.', p_cuadre->>'diferencia_balance';
  end if;

  insert into importaciones (cliente_id, origen, tipo, periodo_desde, periodo_hasta, importado_por, resultado)
  values (p_cliente, p_origen, 'sumas_saldos', p_fecha_inicio, p_fecha_cierre, auth.uid(),
          jsonb_build_object('cuentas', jsonb_array_length(p_cuentas), 'cuadre', p_cuadre))
  returning id into v_imp;

  insert into saldos_cuentas (importacion_id, cliente_id, cuenta, descripcion, debe, haber, saldo)
  select v_imp, p_cliente, c->>'cuenta', c->>'descripcion', coalesce((c->>'debe')::numeric, 0),
         coalesce((c->>'haber')::numeric, 0), (c->>'saldo')::numeric
  from jsonb_array_elements(p_cuentas) c;

  insert into estados_financieros as e (cliente_id, periodo, fecha_inicio, fecha_cierre, importacion_id, tiene_balance, cuadre, version_formula, estado,
    activo_no_corriente, activo_corriente, existencias, deudores, clientes_comerciales, inversiones_financieras_cp, otros_activos_corrientes,
    tesoreria, activo_total, capital_social, patrimonio_neto, activos_mantenidos_venta, deuda_financiera_cp, iva_medio, pasivo_no_corriente, pasivo_corriente, proveedores_comerciales, deuda_financiera,
    pasivo_total, importe_neto_cifra_negocios, aprovisionamientos, otros_ingresos_explotacion, gastos_personal, otros_gastos_explotacion,
    amortizaciones, deterioro_enajenaciones_inmovilizado, otros_resultados_explotacion, resultado_explotacion, ebitda, ingresos_financieros,
    gastos_financieros, otros_resultados_financieros, resultado_financiero, resultado_antes_impuestos, impuesto_beneficios, resultado_ejercicio)
  values (p_cliente, p_periodo, p_fecha_inicio, p_fecha_cierre, v_imp, coalesce((a->>'tiene_balance')::boolean, true), p_cuadre, p_version, 'borrador',
    (a->>'activo_no_corriente')::numeric, (a->>'activo_corriente')::numeric, (a->>'existencias')::numeric, (a->>'deudores')::numeric,
    (a->>'clientes_comerciales')::numeric, (a->>'inversiones_financieras_cp')::numeric, (a->>'otros_activos_corrientes')::numeric,
    (a->>'tesoreria')::numeric, (a->>'activo_total')::numeric, (a->>'capital_social')::numeric, (a->>'patrimonio_neto')::numeric,
    (a->>'activos_mantenidos_venta')::numeric, (a->>'deuda_financiera_cp')::numeric, coalesce((a->>'iva_medio')::numeric, 0.21),
    (a->>'pasivo_no_corriente')::numeric, (a->>'pasivo_corriente')::numeric, (a->>'proveedores_comerciales')::numeric,
    (a->>'deuda_financiera')::numeric, (a->>'pasivo_total')::numeric, (a->>'importe_neto_cifra_negocios')::numeric,
    (a->>'aprovisionamientos')::numeric, (a->>'otros_ingresos_explotacion')::numeric, (a->>'gastos_personal')::numeric,
    (a->>'otros_gastos_explotacion')::numeric, (a->>'amortizaciones')::numeric, (a->>'deterioro_enajenaciones_inmovilizado')::numeric,
    (a->>'otros_resultados_explotacion')::numeric, (a->>'resultado_explotacion')::numeric, (a->>'ebitda')::numeric,
    (a->>'ingresos_financieros')::numeric, (a->>'gastos_financieros')::numeric, (a->>'otros_resultados_financieros')::numeric,
    (a->>'resultado_financiero')::numeric, (a->>'resultado_antes_impuestos')::numeric, (a->>'impuesto_beneficios')::numeric,
    (a->>'resultado_ejercicio')::numeric)
  on conflict (cliente_id, periodo) do update set
    fecha_inicio = excluded.fecha_inicio, fecha_cierre = excluded.fecha_cierre, importacion_id = excluded.importacion_id,
    tiene_balance = excluded.tiene_balance, cuadre = excluded.cuadre, version_formula = excluded.version_formula, estado = 'borrador',
    activo_no_corriente = excluded.activo_no_corriente, activo_corriente = excluded.activo_corriente, existencias = excluded.existencias,
    deudores = excluded.deudores, clientes_comerciales = excluded.clientes_comerciales, inversiones_financieras_cp = excluded.inversiones_financieras_cp,
    otros_activos_corrientes = excluded.otros_activos_corrientes, tesoreria = excluded.tesoreria, activo_total = excluded.activo_total,
    capital_social = excluded.capital_social, patrimonio_neto = excluded.patrimonio_neto,
    activos_mantenidos_venta = excluded.activos_mantenidos_venta, deuda_financiera_cp = excluded.deuda_financiera_cp, iva_medio = excluded.iva_medio, pasivo_no_corriente = excluded.pasivo_no_corriente,
    pasivo_corriente = excluded.pasivo_corriente, proveedores_comerciales = excluded.proveedores_comerciales, deuda_financiera = excluded.deuda_financiera,
    pasivo_total = excluded.pasivo_total, importe_neto_cifra_negocios = excluded.importe_neto_cifra_negocios,
    aprovisionamientos = excluded.aprovisionamientos, otros_ingresos_explotacion = excluded.otros_ingresos_explotacion,
    gastos_personal = excluded.gastos_personal, otros_gastos_explotacion = excluded.otros_gastos_explotacion, amortizaciones = excluded.amortizaciones,
    deterioro_enajenaciones_inmovilizado = excluded.deterioro_enajenaciones_inmovilizado,
    otros_resultados_explotacion = excluded.otros_resultados_explotacion, resultado_explotacion = excluded.resultado_explotacion,
    ebitda = excluded.ebitda, ingresos_financieros = excluded.ingresos_financieros, gastos_financieros = excluded.gastos_financieros,
    otros_resultados_financieros = excluded.otros_resultados_financieros, resultado_financiero = excluded.resultado_financiero,
    resultado_antes_impuestos = excluded.resultado_antes_impuestos, impuesto_beneficios = excluded.impuesto_beneficios,
    resultado_ejercicio = excluded.resultado_ejercicio
  returning id into v_ef;

  delete from ratios where cliente_id = p_cliente and periodo = p_periodo;
  insert into ratios (cliente_id, periodo, ratio, valor, valor_anterior, semaforo, version_formula)
  select p_cliente, p_periodo, r->>'clave', (r->>'valor')::numeric, (r->>'anterior')::numeric, r->>'semaforo', p_version
  from jsonb_array_elements(p_ratios) r;

  return v_ef;
end $$;

grant execute on function guardar_estado_financiero(uuid, text, date, date, text, jsonb, jsonb, jsonb, jsonb, text) to authenticated;
revoke execute on function guardar_estado_financiero(uuid, text, date, date, text, jsonb, jsonb, jsonb, jsonb, text) from anon, public;
