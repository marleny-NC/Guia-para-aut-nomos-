-- =============================================================================
-- Fase 7 · Mis impuestos y documentos de empresa · Negocios con Claridad
-- -----------------------------------------------------------------------------
-- Pégalo en Supabase → SQL Editor → Run. Se puede ejecutar varias veces.
--
--   1. Declaraciones presentadas: la asesora o el propio cliente suben el PDF y
--      apuntan el resultado.
--      El cliente ve las publicadas, sus totales por impuesto y estrategias
--      orientativas (se calculan en la web por reglas, sin coste).
--   2. Documentos: el cliente ya no sube facturas (las tiene en su Drive), solo
--      documentos de empresa: alta, escrituras, certificados, contratos…
--      Los que ya subió se conservan.
--   3. Gráficas de ventas por producto y de gastos: el cliente lee sus cuentas de
--      los grupos 6 y 7 de los periodos publicados.
--   4. Libro mayor mes a mes: solo el total de cada cuenta de los grupos 6 y 7 por
--      mes (sin conceptos, documentos ni nombres de clientes o proveedores).
-- =============================================================================

-- 1) Declaraciones presentadas
create table if not exists declaraciones (
  id                  uuid primary key default gen_random_uuid(),
  cliente_id          uuid not null references clientes(id) on delete cascade,
  modelo              text not null,                 -- 303, 130, 100, 200, 111…
  ejercicio           integer not null check (ejercicio between 2000 and 2100),
  periodo             text not null,                 -- 1T…4T, 1P…3P, 0A (anual) o mes 01…12
  fecha_presentacion  date,
  base_imponible      numeric(14,2),
  cuota               numeric(14,2),
  tipo_resultado      text not null check (tipo_resultado in ('ingresar','devolver','compensar','cero')),
  importe             numeric(14,2) not null default 0 check (importe >= 0),
  archivo_path        text,                          -- PDF en el bucket privado documentos/<cliente_id>/declaraciones/…
  nota_cliente        text,                          -- comentario de la asesora que verá el cliente
  estado              text not null default 'publicada' check (estado in ('borrador','publicada')),
  origen              text not null default 'asesora' check (origen in ('asesora','cliente')),   -- quién la subió
  creado_por          uuid references usuarios(id) default auth.uid(),
  creado_en           timestamptz not null default now(),
  unique (cliente_id, modelo, ejercicio, periodo)
);
create index if not exists declaraciones_cliente on declaraciones (cliente_id, ejercicio desc);

alter table declaraciones enable row level security;
drop policy if exists asesora_todo on declaraciones;
create policy asesora_todo on declaraciones for all using (es_asesora()) with check (es_asesora());
drop policy if exists cliente_lee on declaraciones;
create policy cliente_lee on declaraciones for select using (cliente_id = mi_cliente() and estado = 'publicada');
-- El cliente también puede subir sus declaraciones (quedan marcadas como suyas) y borrar las que subió él.
alter table declaraciones add column if not exists origen text not null default 'asesora' check (origen in ('asesora','cliente'));
drop policy if exists cliente_sube on declaraciones;
create policy cliente_sube on declaraciones for insert with check (
  cliente_id = mi_cliente() and origen = 'cliente' and estado = 'publicada' and creado_por = auth.uid());
drop policy if exists cliente_borra on declaraciones;
create policy cliente_borra on declaraciones for delete using (cliente_id = mi_cliente() and origen = 'cliente' and creado_por = auth.uid());

drop trigger if exists auditar on declaraciones;
create trigger auditar after insert or update or delete on declaraciones for each row execute function auditar_cambio();

grant select, insert, update, delete on declaraciones to authenticated;
grant all on declaraciones to service_role;

-- 2) Documentos: el cliente solo sube documentos de empresa
drop policy if exists cliente_sube on documentos;
create policy cliente_sube on documentos for insert with check (
  cliente_id = mi_cliente() and subido_por = auth.uid()
  and tipo in ('alta_censal','escrituras','certificado','contrato','licencia','otro_empresa')
);

-- 3) Ventas por producto y gastos por partida: el cliente puede leer las cuentas de
--    los grupos 6 y 7 (no el balance cuenta a cuenta) de sus periodos ya publicados.
drop policy if exists cliente_lee on saldos_cuentas;
create policy cliente_lee on saldos_cuentas for select using (
  cliente_id = mi_cliente() and left(cuenta, 1) in ('6', '7')
  and exists (select 1 from estados_financieros e
              where e.importacion_id = saldos_cuentas.importacion_id and e.cliente_id = saldos_cuentas.cliente_id and e.estado = 'publicada')
);
grant select on saldos_cuentas to authenticated;

-- 4) Libro mayor mes a mes (gráficas de ingresos y gastos por meses).
--    Se guarda solo debe y haber de cada cuenta 6/7 por mes; los apuntes se quedan en el
--    ordenador de la asesora. El cliente lo ve cuando la asesora lo publica.
create table if not exists mayor_mensual (
  id          uuid primary key default gen_random_uuid(),
  cliente_id  uuid not null references clientes(id) on delete cascade,
  ejercicio   integer not null check (ejercicio between 2000 and 2100),
  mes         integer not null check (mes between 1 and 12),
  cuenta      text not null check (cuenta ~ '^[67][0-9.]*$'),
  nombre      text,
  debe        numeric(14,2) not null default 0,
  haber       numeric(14,2) not null default 0,
  estado      text not null default 'borrador' check (estado in ('borrador','publicada')),
  cargado_por uuid references usuarios(id) default auth.uid(),
  cargado_en  timestamptz not null default now(),
  unique (cliente_id, ejercicio, mes, cuenta)
);
create index if not exists mayor_mensual_cliente on mayor_mensual (cliente_id, ejercicio desc);

alter table mayor_mensual enable row level security;
drop policy if exists asesora_todo on mayor_mensual;
create policy asesora_todo on mayor_mensual for all using (es_asesora()) with check (es_asesora());
drop policy if exists cliente_lee on mayor_mensual;
create policy cliente_lee on mayor_mensual for select using (cliente_id = mi_cliente() and estado = 'publicada');

grant select, insert, update, delete on mayor_mensual to authenticated;
grant all on mayor_mensual to service_role;
