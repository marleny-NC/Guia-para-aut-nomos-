-- =============================================================================
-- M4 · Exportar todos los datos de Supabase para copiarlos a Cloudflare D1.
-- Pegar ENTERO en Supabase > SQL Editor > Run. Solo LEE: no cambia nada.
-- Sale una fila por tabla (tabla, filas, datos en JSON). Descargar con
-- «Export > Download CSV» y entregar el archivo. Contiene datos personales
-- descifrados: no subirlo al repositorio ni compartirlo.
-- =============================================================================
create or replace function pg_temp.exportar(t text) returns table (tabla text, filas bigint, datos text)
language plpgsql as $$
declare
  extra text := '';
  quitar text := '';
begin
  if to_regclass('public.' || t) is null then
    return query select t, -1::bigint, null::text;   -- la tabla no existe en este proyecto
    return;
  end if;
  if t = 'clientes' then
    quitar := ' - ''nif_cifrado'' - ''direccion_cifrada'' - ''telefono_cifrado''';
    extra := ' || jsonb_build_object(''nif'', extensions.pgp_sym_decrypt(x.nif_cifrado, k.c), ''direccion'', extensions.pgp_sym_decrypt(x.direccion_cifrada, k.c), ''telefono'', extensions.pgp_sym_decrypt(x.telefono_cifrado, k.c))';
  elsif t = 'contactos' then
    quitar := ' - ''email_cifrado'' - ''telefono_cifrado''';
    extra := ' || jsonb_build_object(''email'', extensions.pgp_sym_decrypt(x.email_cifrado, k.c), ''telefono'', extensions.pgp_sym_decrypt(x.telefono_cifrado, k.c))';
  elsif t = 'notas' then
    quitar := ' - ''texto_cifrado''';
    extra := ' || jsonb_build_object(''texto'', extensions.pgp_sym_decrypt(x.texto_cifrado, k.c))';
  elsif t = 'usuarios' then
    extra := ' || jsonb_build_object(''email'', (select u.email from auth.users u where u.id = x.id))';
  end if;
  return query execute format(
    'select %L::text, count(*)::bigint, coalesce(jsonb_agg((to_jsonb(x)%s)%s), ''[]''::jsonb)::text
       from public.%I x cross join (select public.clave_datos() as c) k', t, quitar, extra, t);
end $$;

select r.* from unnest(array[
  'clientes','usuarios','contactos','suscripciones','certificados_digitales','notas','actividades',
  'tareas','documentos','obligaciones','importaciones','saldos_cuentas','estados_financieros','ratios',
  'acciones_mejora','proyecciones','fuentes','novedades','propuestas','ejecuciones_motor','noticias',
  'ajustes_motor','registro_accesos','consultas_asistente','plantillas_correo','correos_enviados',
  'declaraciones','mayor_mensual','tramites','recordatorios'
]) with ordinality as l(t, n), lateral pg_temp.exportar(l.t) r
order by l.n;
