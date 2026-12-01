-- =============================================================================
-- Fase 4 · Portal del cliente, asistente de IA y felicitaciones de cumpleaños.
-- Ejecutar UNA vez después de las Fases 1 a 3 (Supabase → SQL Editor → New query
-- → Run). Se puede ejecutar dos veces sin romper nada.
-- =============================================================================

-- 1) El cliente puede pedir no recibir felicitaciones (por defecto sí las recibe).
--    nombre_saludo: cómo saludarle («María José»); si está vacío se deduce de la razón social.
alter table clientes add column if not exists recibe_felicitacion boolean not null default true;
alter table clientes add column if not exists nombre_saludo text;

-- 2) Preguntas al asistente de IA: quedan guardadas para que la asesora pueda
--    revisar qué se pregunta y qué se responde. Solo las escribe el servidor.
create table if not exists consultas_asistente (
  id             uuid primary key default gen_random_uuid(),
  cliente_id     uuid not null references clientes(id) on delete cascade,
  usuario_id     uuid references usuarios(id) on delete set null,
  pregunta       text not null,
  respuesta      text,
  modelo         text,
  tokens_entrada integer,
  tokens_salida  integer,
  creada_en      timestamptz not null default now()
);
create index if not exists consultas_asistente_cliente on consultas_asistente (cliente_id, creada_en desc);

-- 3) Plantillas de correo. Una plantilla solo envía si la asesora la ha aprobado;
--    si se cambia el texto, vuelve a quedar desactivada hasta nueva aprobación.
create table if not exists plantillas_correo (
  tipo            text primary key check (tipo in ('cumpleanos')),
  asunto          text not null,
  cuerpo          text not null,               -- {{nombre}} se sustituye por el nombre del cliente
  activa          boolean not null default false,
  aprobada_por    uuid references usuarios(id),
  aprobada_en     timestamptz,
  actualizada_en  timestamptz not null default now(),
  constraint activa_aprobada check (not activa or (aprobada_por is not null and aprobada_en is not null))
);
insert into plantillas_correo (tipo, asunto, cuerpo) values ('cumpleanos',
  '¡Feliz cumpleaños, {{nombre}}!',
  E'Hola, {{nombre}}:\n\nHoy es tu día y desde Negocios con Claridad queremos desearte un muy feliz cumpleaños.\n\nGracias por confiarnos tu negocio. Que este nuevo año venga cargado de salud, proyectos y buenas noticias.\n\nUn abrazo,\nNegocios con Claridad Fiscal y Financiero')
on conflict (tipo) do nothing;

create or replace function plantilla_requiere_aprobacion() returns trigger language plpgsql as $$
begin
  new.actualizada_en := now();
  if (new.asunto, new.cuerpo) is distinct from (old.asunto, old.cuerpo)
     and new.aprobada_en is not distinct from old.aprobada_en then
    new.activa := false; new.aprobada_por := null; new.aprobada_en := null;
  end if;
  return new;
end $$;
drop trigger if exists requiere_aprobacion on plantillas_correo;
create trigger requiere_aprobacion before update on plantillas_correo
  for each row execute function plantilla_requiere_aprobacion();

-- 4) Registro de correos enviados (uno por cliente, tipo y año; los errores se
--    pueden reintentar el mismo día).
create table if not exists correos_enviados (
  id          bigint generated always as identity primary key,
  cliente_id  uuid not null references clientes(id) on delete cascade,
  tipo        text not null,
  anio        integer not null,
  estado      text not null check (estado in ('enviado', 'error')),
  detalle     text,
  enviado_en  timestamptz not null default now()
);
create unique index if not exists correos_enviados_una_vez on correos_enviados (cliente_id, tipo, anio) where estado = 'enviado';

-- 5) Seguridad por filas de las tablas nuevas
do $$
declare t text;
begin
  foreach t in array array['consultas_asistente', 'plantillas_correo', 'correos_enviados'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists asesora_todo on %I', t);
    execute format('create policy asesora_todo on %I for all using (es_asesora()) with check (es_asesora())', t);
  end loop;
end $$;
drop policy if exists cliente_lee on consultas_asistente;
create policy cliente_lee on consultas_asistente for select using (cliente_id = mi_cliente());
grant select, insert, update, delete on consultas_asistente, plantillas_correo, correos_enviados to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on consultas_asistente, plantillas_correo, correos_enviados from anon;

-- 6) La asesora ve quién tiene acceso al portal (correo y último acceso) sin
--    tocar la tabla interna de usuarios de Supabase.
create or replace function accesos_portal(p_cliente uuid)
  returns table (usuario_id uuid, email text, nombre text, ultimo_acceso timestamptz, invitado_en timestamptz, bloqueado boolean)
  language plpgsql stable security definer set search_path = public as $$
begin
  if not es_asesora() then raise exception 'Solo la asesora puede ver los accesos'; end if;
  return query
    select u.id, a.email::text, u.nombre, a.last_sign_in_at, a.created_at, coalesce(a.banned_until > now(), false)
    from usuarios u join auth.users a on a.id = u.id
    where u.rol = 'cliente' and u.cliente_id = p_cliente
    order by a.created_at;
end $$;
revoke execute on function accesos_portal(uuid) from public, anon;
grant execute on function accesos_portal(uuid) to authenticated;

-- 7) Clave del aviso diario de felicitaciones: la genera la propia base de datos
--    y solo la puede comprobar el servidor (nunca se copia a mano).
create or replace function clave_cron_valida(p_clave text) returns boolean
  language sql stable security definer set search_path = public as $$
  -- Solo responde a llamadas del propio servidor (rol service_role), aunque más
  -- adelante se vuelvan a conceder permisos generales sobre las funciones.
  select (coalesce(auth.jwt() ->> 'role', '') = 'service_role' or current_setting('role', true) = 'service_role') and coalesce(p_clave, '') <> '' and exists (
    select 1 from vault.decrypted_secrets where name = 'clave_cron' and decrypted_secret = p_clave)
$$;
revoke execute on function clave_cron_valida(text) from public, anon, authenticated;
grant execute on function clave_cron_valida(text) to service_role;

-- 8) Noticias para el cliente: también cuenta el CNAE principal de su ficha
--    (no solo el de la pestaña Actividades).
drop policy if exists cliente_lee on noticias;
create policy cliente_lee on noticias for select using (
  estado = 'publicada' and exists (
    select 1 from clientes c where c.id = mi_cliente()
      and (noticias.formas_juridicas is null or c.forma_juridica = any(noticias.formas_juridicas))
      and (noticias.comunidades is null or c.comunidad_autonoma = any(noticias.comunidades))
      and (noticias.cnaes is null or c.cnae = any(noticias.cnaes) or exists (
             select 1 from actividades a where a.cliente_id = c.id and a.fecha_baja is null
               and a.cnae = any(noticias.cnaes)))
  )
);

-- Permisos (los proyectos nuevos de Supabase no siempre los dan por defecto)
-- El servidor (funciones alta-cliente, motor-noticias, felicitaciones…) usa el rol
-- service_role. Algunos proyectos nuevos de Supabase no le dan permisos sobre las
-- tablas propias y falla con «permission denied». Se lo damos, también para las
-- tablas que se creen más adelante.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
revoke update, delete, truncate on registro_accesos from service_role;   -- el registro no se toca
