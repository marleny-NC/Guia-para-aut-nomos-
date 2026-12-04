-- =============================================================================
-- Fase 6 · Motor de noticias y estrategias automáticas · Negocios con Claridad
-- -----------------------------------------------------------------------------
-- Pégalo en Supabase → SQL Editor → Run. Se puede ejecutar varias veces.
--
-- Qué hace el motor (función «motor-noticias»), cada mañana y a mediodía:
--   1. Lee el BOE y las novedades de la Agencia Tributaria.
--   2. Se queda con lo que puede afectar a autónomos y empresas.
--   3. Lo publica a los clientes de ese perfil. Modo gratuito por defecto (reglas,
--      sin coste). Con la IA activada (opcional, de pago por uso) además lo resume y,
--      si es una oportunidad, crea una estrategia ORIENTATIVA.
-- Decisión de la asesora (2026-12-01): todo automático, con aviso de que antes de
-- aplicar una estrategia hay que hablarlo con ella. Puede volver al modo con
-- aprobación desde el CRM (Noticias → Motor automático).
-- =============================================================================

-- 1) Fuentes: tipo de lectura y si están activas
alter table fuentes
  add column if not exists tipo         text,               -- boe_sumario | rss
  add column if not exists activa       boolean not null default true,
  add column if not exists ultimo_error text,
  add column if not exists comunidad    text;               -- boletín autonómico: solo se lee si hay clientes en esa comunidad

insert into fuentes (id, nombre, url, ambito, frecuencia, tipo) values
  ('boe',  'Boletín Oficial del Estado (incluye las leyes autonómicas de todas las comunidades)',  'https://www.boe.es/datosabiertos/api/boe/sumario/',              'estatal', 'diaria', 'boe_sumario'),
  ('aeat', 'Agencia Tributaria · Todas las novedades', 'https://sede.agenciatributaria.gob.es/Sede/todas-noticias.xml', 'estatal', 'diaria', 'rss'),
  -- Ayudas autonómicas para empresas y autónomos de TODAS las comunidades (Ministerio de Hacienda, API pública diaria).
  ('bdns', 'Base de Datos Nacional de Subvenciones · ayudas autonómicas', 'https://www.infosubvenciones.es/bdnstrans/api/convocatorias/busqueda', 'autonomico', 'diaria', 'bdns')
on conflict (id) do update set nombre = excluded.nombre, url = excluded.url, tipo = excluded.tipo;

-- Boletines autonómicos con canal oficial comprobado. Solo se leen si hay algún cliente activo en esa comunidad.
-- (Las leyes autonómicas de todas las comunidades ya llegan por el BOE.)
insert into fuentes (id, nombre, url, ambito, frecuencia, tipo, comunidad) values
  ('boja', 'Boletín Oficial de la Junta de Andalucía · Disposiciones generales', 'https://www.juntadeandalucia.es/boja/distribucion/s51.xml', 'autonomico', 'diaria', 'atom', 'Andalucía')
on conflict (id) do update set nombre = excluded.nombre, url = excluded.url, tipo = excluded.tipo, comunidad = excluded.comunidad;

-- 2) Novedades: ¿ya las ha revisado la IA?
alter table novedades
  add column if not exists procesada  boolean not null default false,
  add column if not exists relevante  boolean,
  add column if not exists texto      text;                 -- extracto que acompaña al título (RSS)
create index if not exists novedades_pendientes on novedades (detectada_en) where not procesada;

-- 3) Noticias y propuestas: de dónde vienen
alter table noticias   add column if not exists origen text not null default 'manual';   -- manual | motor
alter table propuestas add column if not exists origen text not null default 'manual';   -- manual | motor
alter table propuestas add column if not exists orientativa boolean not null default false;

-- Una propuesta automática puede quedar publicada sin firma personal: la aprobó la
-- regla «todo automático» y queda marcada como orientativa.
alter table propuestas drop constraint if exists aprobacion_completa;
alter table propuestas add constraint aprobacion_completa check (
  estado <> 'aprobada' or aprobada_en is not null and (aprobada_por is not null or (origen = 'motor' and orientativa))
);
-- Nunca dos veces la misma estrategia al mismo cliente
create unique index if not exists propuestas_novedad_cliente on propuestas (novedad_id, cliente_id);   -- sin novedad (manuales) no cuenta: los nulos no chocan
create unique index if not exists noticias_novedad on noticias (novedad_id);

-- 4) Ajustes del motor (una sola fila)
create table if not exists ajustes_motor (
  id                    integer primary key default 1 check (id = 1),
  usar_ia               boolean not null default false,  -- false = modo gratuito por reglas (sin coste, sin estrategias)
  publicar_noticias     boolean not null default true,   -- false = las noticias llegan como borrador
  publicar_propuestas   boolean not null default true,   -- false = las estrategias llegan como borrador
  crear_propuestas      boolean not null default true,   -- false = solo noticias
  max_por_ejecucion     integer not null default 40 check (max_por_ejecucion between 1 and 200),
  actualizado_en        timestamptz not null default now()
);
insert into ajustes_motor (id) values (1) on conflict (id) do nothing;
alter table ajustes_motor enable row level security;
drop policy if exists asesora_todo on ajustes_motor;
create policy asesora_todo on ajustes_motor for all using (es_asesora()) with check (es_asesora());

-- 5) Registro de cada ejecución
alter table ejecuciones_motor
  add column if not exists modo                text,
  add column if not exists noticias_publicadas integer default 0,
  add column if not exists revisadas           integer default 0;

-- Permisos (los proyectos nuevos de Supabase no siempre los dan por defecto)
grant select, insert, update, delete on ajustes_motor to authenticated;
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

-- 6) Noticias laborales (nóminas, contratos, convenios, prevención…): solo las ven los
--    clientes con trabajadores (ficha → «Nº de trabajadores» mayor que 0).
alter table noticias add column if not exists solo_con_empleados boolean not null default false;
drop policy if exists cliente_lee on noticias;
create policy cliente_lee on noticias for select using (
  estado = 'publicada' and exists (
    select 1 from clientes c where c.id = mi_cliente()
      and (noticias.formas_juridicas is null or c.forma_juridica = any(noticias.formas_juridicas))
      and (noticias.comunidades is null or c.comunidad_autonoma = any(noticias.comunidades))
      and (not noticias.solo_con_empleados or coalesce(c.num_trabajadores, 0) > 0)
      and (noticias.cnaes is null or c.cnae = any(noticias.cnaes) or exists (
             select 1 from actividades a where a.cliente_id = c.id and a.fecha_baja is null
               and a.cnae = any(noticias.cnaes)))
  )
);
