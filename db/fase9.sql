-- =============================================================================
-- Fase 9 · Fechas importantes: recordatorios personalizados por cliente
-- -----------------------------------------------------------------------------
-- Pégalo en Supabase → SQL Editor → Run. Se puede ejecutar varias veces.
-- Necesita fase8.sql (tabla tramites) para marcar como hechos el certificado
-- digital y la tarifa plana.
--
--   En la ficha del cliente, la pestaña «Fechas importantes» reúne todo lo que
--   vence (certificado digital, fin de la tarifa plana, impuestos pendientes,
--   tareas) y deja añadir recordatorios propios, por ejemplo «Renovar el
--   seguro del local» o «Revisar el alquiler». Cada recordatorio sale en
--   Alertas con la antelación que elijas y se marca como «Gestionado» cuando
--   ya está hecho. Solo los ve la asesora.
-- =============================================================================

create table if not exists recordatorios (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references clientes(id) on delete cascade,
  titulo       text not null check (char_length(titulo) between 1 and 160),
  fecha        date not null,
  aviso_dias   integer not null default 30 check (aviso_dias between 0 and 365),
  notas        text check (char_length(notas) <= 1000),
  hecho        boolean not null default false,
  hecho_en     date,
  creado_por   uuid references usuarios(id) default auth.uid(),
  creado_en    timestamptz not null default now()
);
create index if not exists recordatorios_cliente on recordatorios (cliente_id, fecha);
create index if not exists recordatorios_pendientes on recordatorios (fecha) where not hecho;

alter table recordatorios enable row level security;
drop policy if exists asesora_todo on recordatorios;
create policy asesora_todo on recordatorios for all using (es_asesora()) with check (es_asesora());

drop trigger if exists auditar on recordatorios;
create trigger auditar after insert or update or delete on recordatorios for each row execute function auditar_cambio();

grant select, insert, update, delete on recordatorios to authenticated;
grant all on recordatorios to service_role;
