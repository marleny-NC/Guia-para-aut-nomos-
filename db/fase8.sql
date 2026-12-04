-- =============================================================================
-- Fase 8 · Trámites hechos (036, Seguridad Social…) y «Marcar como hecho»
-- -----------------------------------------------------------------------------
-- Pégalo en Supabase → SQL Editor → Run. Se puede ejecutar varias veces.
--
--   Cada trámite que haces por un cliente queda apuntado con su fecha, un
--   resumen corto y el PDF (por ejemplo, un 036 de alta de actividad o la
--   renovación de la tarifa plana en la Seguridad Social). El cliente ve y
--   descarga los que marques como visibles. Cuando un aviso de Alertas se
--   marca como hecho, el trámite guarda qué aviso atendió para que deje de salir.
--
--   Subida de carpetas: los justificantes de pago y los aplazamientos o
--   fraccionamientos se guardan aquí con su modelo, ejercicio y periodo, para
--   verlos junto a su declaración en la vista por trimestres. Una declaración
--   puede guardarse sin resultado si el PDF no lo dice (no hay que rellenar nada).
-- =============================================================================

create table if not exists tramites (
  id               uuid primary key default gen_random_uuid(),
  cliente_id       uuid not null references clientes(id) on delete cascade,
  tipo             text not null check (tipo in ('036','037','seguridad_social','otro')),
  titulo           text not null check (char_length(titulo) between 1 and 160),
  resumen          text check (char_length(resumen) <= 2000),
  fecha            date not null,
  archivo_path     text,                     -- documentos/<cliente_id>/tramites/…
  visible_cliente  boolean not null default true,
  aviso            text,                     -- aviso de Alertas atendido, p. ej. tarifa_plana:2026-12-31
  creado_por       uuid references usuarios(id) default auth.uid(),
  creado_en        timestamptz not null default now()
);
-- Columnas y tipos de la subida de carpetas (para quien ya ejecutó la primera versión)
alter table tramites add column if not exists modelo text;
alter table tramites add column if not exists ejercicio integer check (ejercicio between 2000 and 2100);
alter table tramites add column if not exists periodo text;
alter table tramites drop constraint if exists tramites_tipo_check;
alter table tramites add constraint tramites_tipo_check check (tipo in ('036','037','seguridad_social','pago','aplazamiento','otro'));
alter table declaraciones alter column tipo_resultado drop not null;
create index if not exists tramites_cliente on tramites (cliente_id, fecha desc);

alter table tramites enable row level security;
drop policy if exists asesora_todo on tramites;
create policy asesora_todo on tramites for all using (es_asesora()) with check (es_asesora());
drop policy if exists cliente_lee on tramites;
create policy cliente_lee on tramites for select using (cliente_id = mi_cliente() and visible_cliente);

drop trigger if exists auditar on tramites;
create trigger auditar after insert or update or delete on tramites for each row execute function auditar_cambio();

grant select, insert, update, delete on tramites to authenticated;
grant all on tramites to service_role;
