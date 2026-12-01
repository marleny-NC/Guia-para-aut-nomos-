-- =============================================================================
-- Plataforma Negocios con Claridad · Esquema de base de datos (Fase 1)
-- PostgreSQL (Supabase, región Frankfurt / UE)
--
-- Una base de datos, dos servicios:
--   Servicio 1 · CRM + Portal del cliente
--   Servicio 2 · Motor fiscal (propuestas SIEMPRE en BORRADOR hasta aprobación)
--
-- RGPD: cifrado en reposo del proveedor + cifrado de campos sensibles (pgcrypto),
-- seguridad a nivel de fila (RLS) y registro de accesos inmutable.
-- Documento de arquitectura: docs/arquitectura.md
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type rol_usuario        as enum ('asesora', 'cliente');
create type forma_juridica     as enum ('autonomo', 'sl', 'slu', 'cooperativa', 'comerciante', 'cb', 'otra');
create type estado_cliente     as enum ('activo', 'baja', 'potencial');
create type estado_obligacion  as enum ('pendiente', 'presentada', 'aplazada', 'no_aplica');
create type estado_propuesta   as enum ('borrador', 'aprobada', 'rechazada', 'caducada');
create type nivel_confianza    as enum ('alta', 'media', 'baja');
create type estado_publicacion as enum ('borrador', 'publicada');

-- -----------------------------------------------------------------------------
-- CRM
-- -----------------------------------------------------------------------------
create table clientes (
  id                   uuid primary key default gen_random_uuid(),
  razon_social         text not null,
  nif_cifrado          bytea,                 -- pgp_sym_encrypt(nif, clave)
  nif_hash             text unique,           -- sha256 para buscar sin descifrar
  forma_juridica       forma_juridica not null,
  epigrafe_iae         text,
  cnae                 text,
  regimen_iva          text,                  -- general, simplificado, recargo equivalencia, REDA...
  regimen_directo      text,                  -- ED normal, ED simplificada, módulos, IS
  direccion_cifrada    bytea,
  codigo_postal        text,
  municipio            text,                  -- población exacta (Sueca, Lorca, Torino...)
  provincia            text,
  comunidad_autonoma   text,
  pais                 char(2) not null default 'ES',
  telefono_cifrado     bytea,
  email                text,
  fecha_nacimiento     date,                  -- solo autónomos
  sector               text,
  web                  text,
  fuente_contacto      text,                  -- networking, referido...
  servicio_contratado  text,
  fin_tarifa_plana     date,
  fecha_baja           date,
  motivo_baja          text,
  num_trabajadores     integer default 0,
  facturacion_anual    numeric(14,2),
  fecha_alta           date not null default current_date,
  estado               estado_cliente not null default 'activo',
  creado_en            timestamptz not null default now(),
  actualizado_en       timestamptz not null default now()
);

create table usuarios (
  id            uuid primary key references auth.users(id) on delete cascade,
  rol           rol_usuario not null,
  cliente_id    uuid references clientes(id),  -- obligatorio si rol = cliente
  nombre        text,
  constraint cliente_tiene_empresa check (rol = 'asesora' or cliente_id is not null)
);

create table contactos (
  id                 uuid primary key default gen_random_uuid(),
  cliente_id         uuid not null references clientes(id) on delete cascade,
  nombre             text not null,
  cargo              text,
  email_cifrado      bytea,
  telefono_cifrado   bytea
);

create table suscripciones (
  id                       uuid primary key default gen_random_uuid(),
  cliente_id               uuid not null references clientes(id) on delete cascade,
  plan                     text not null default 'Plan Autónomo Claridad',
  cuota_base               numeric(10,2) not null default 100.00,
  tipo_iva                 numeric(5,4) not null default 0.21,
  tipo_retencion           numeric(5,4) not null default 0.15,
  importe_neto             numeric(10,2) generated always as
                             (round(cuota_base * (1 + tipo_iva - tipo_retencion), 2)) stored,
  stripe_customer_id       text,
  stripe_subscription_id   text unique,
  estado_pago              text,             -- active, past_due, canceled... (webhook Stripe)
  ultimo_cobro             timestamptz
);

create table certificados_digitales (
  id               uuid primary key default gen_random_uuid(),
  cliente_id       uuid not null references clientes(id) on delete cascade,
  titular          text not null,
  tipo             text,                     -- persona física, representante de PJ...
  emisor           text default 'FNMT',
  fecha_caducidad  date not null,
  aviso_enviado_en timestamptz
);

create table notas (
  id              uuid primary key default gen_random_uuid(),
  cliente_id      uuid not null references clientes(id) on delete cascade,
  texto_cifrado   bytea not null,            -- solo asesora
  creado_en       timestamptz not null default now()
);

create table actividades (
  id              uuid primary key default gen_random_uuid(),
  cliente_id      uuid not null references clientes(id) on delete cascade,
  epigrafe_iae    text,
  cnae            text,
  descripcion     text,
  principal       boolean not null default false,
  fecha_alta      date,
  fecha_baja      date,
  modelo_censal   text                       -- 036 / 037 presentado
);

create table tareas (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references clientes(id) on delete cascade,
  accion       text not null,
  fecha        date,
  prioridad    text,                         -- alta, media, baja
  hecha        boolean not null default false
);

create table documentos (
  id            uuid primary key default gen_random_uuid(),
  cliente_id    uuid not null references clientes(id) on delete cascade,
  tipo          text not null,               -- factura_emitida, factura_recibida, extracto, nomina, balance, justificante...
  periodo       text,
  archivo_path  text not null,               -- bucket privado: documentos/<cliente_id>/...
  subido_por    uuid not null references usuarios(id) default auth.uid(),
  subido_en     timestamptz not null default now(),
  estado        text not null default 'recibido'  -- recibido, revisado
);

-- -----------------------------------------------------------------------------
-- Calendario fiscal
-- -----------------------------------------------------------------------------
create table modelos_fiscales (
  codigo        text primary key,            -- '303', '130', '111', '200'...
  nombre        text not null,
  periodicidad  text not null,               -- trimestral, mensual, anual
  regla_plazo   text                          -- descripción del plazo
);

create table obligaciones (
  id                  uuid primary key default gen_random_uuid(),
  cliente_id          uuid not null references clientes(id) on delete cascade,
  modelo              text not null references modelos_fiscales(codigo),
  ejercicio           integer not null,
  periodo             text not null,         -- '1T', '2T', '3T', '4T', '0A', '01'...
  fecha_limite        date not null,
  estado              estado_obligacion not null default 'pendiente',
  fecha_presentacion  date,
  justificante_path   text,                  -- archivo en almacenamiento privado
  enviado_por_email   boolean not null default false,
  unique (cliente_id, modelo, ejercicio, periodo)
);

-- -----------------------------------------------------------------------------
-- Contabilidad y ratios
-- -----------------------------------------------------------------------------
create table importaciones (
  id             uuid primary key default gen_random_uuid(),
  cliente_id     uuid not null references clientes(id) on delete cascade,
  origen         text not null,              -- excel, csv, cegid_oneconnect
  tipo           text not null,              -- sumas_saldos, pyg
  periodo_desde  date not null,
  periodo_hasta  date not null,
  archivo_path   text,
  importado_por  uuid references usuarios(id),
  importado_en   timestamptz not null default now(),
  resultado      jsonb                        -- filas cargadas, errores
);

create table saldos_cuentas (
  id              bigint generated always as identity primary key,
  importacion_id  uuid not null references importaciones(id) on delete cascade,
  cliente_id      uuid not null references clientes(id) on delete cascade,
  cuenta          text not null,             -- código PGC
  descripcion     text,
  debe            numeric(14,2) default 0,
  haber           numeric(14,2) default 0,
  saldo           numeric(14,2) default 0
);

create table estados_financieros (
  id                         uuid primary key default gen_random_uuid(),
  cliente_id                 uuid not null references clientes(id) on delete cascade,
  periodo                    text not null,  -- '2026-11', '2026-4T', '2026'
  fecha_cierre               date not null,
  activo_no_corriente        numeric(14,2),
  activo_corriente           numeric(14,2),
  existencias                numeric(14,2),
  deudores                   numeric(14,2),
  tesoreria                  numeric(14,2),
  patrimonio_neto            numeric(14,2),
  pasivo_no_corriente        numeric(14,2),
  pasivo_corriente           numeric(14,2),
  deuda_financiera           numeric(14,2),
  importe_neto_cifra_negocios numeric(14,2),
  aprovisionamientos         numeric(14,2),
  gastos_personal            numeric(14,2),
  otros_gastos_explotacion   numeric(14,2),
  amortizaciones             numeric(14,2),
  gastos_financieros         numeric(14,2),
  resultado_antes_impuestos  numeric(14,2),
  resultado_ejercicio        numeric(14,2),
  importacion_id             uuid references importaciones(id),
  unique (cliente_id, periodo)
);

create table ratios (
  id                 uuid primary key default gen_random_uuid(),
  cliente_id         uuid not null references clientes(id) on delete cascade,
  periodo            text not null,
  ratio              text not null,          -- roa, roe, margen_bruto, ebitda, liquidez...
  valor              numeric(14,4),
  valor_anterior     numeric(14,4),
  semaforo           text,                   -- verde, ambar, rojo
  version_formula    text not null,
  calculado_en       timestamptz not null default now(),
  unique (cliente_id, periodo, ratio)
);

create table acciones_mejora (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references clientes(id) on delete cascade,
  periodo      text,
  ratio        text,
  texto        text not null,                -- lenguaje sencillo para el cliente
  estado       estado_publicacion not null default 'borrador',
  creado_en    timestamptz not null default now()
);

create table proyecciones (
  id                  uuid primary key default gen_random_uuid(),
  cliente_id          uuid not null references clientes(id) on delete cascade,
  ejercicio           integer not null,
  escenario           text not null default 'base',   -- prudente, base, optimista
  ventas              numeric(14,2),
  gastos              numeric(14,2),
  resultado           numeric(14,2),
  tesoreria_final     numeric(14,2),
  crecimiento_ventas  numeric(7,4),
  hipotesis           text,
  estado              estado_publicacion not null default 'borrador',
  unique (cliente_id, ejercicio, escenario)
);

-- -----------------------------------------------------------------------------
-- Motor fiscal (Servicio 2)
-- -----------------------------------------------------------------------------
create table fuentes (
  id                text primary key,        -- 'boe', 'aeat', 'dgt', 'bdns', 'dogv', 'bocm', 'boja', 'borm', 'gu_it', 'ade_it'
  nombre            text not null,
  url               text not null,
  ambito            text not null,           -- estatal, autonomico, italia
  frecuencia        text not null default 'diaria',
  ultima_revision   timestamptz
);

create table novedades (
  id                    uuid primary key default gen_random_uuid(),
  fuente_id             text not null references fuentes(id),
  identificador_oficial text,                -- p. ej. 'BOE-A-2026-24701'
  titulo                text not null,
  fecha_publicacion     date not null,
  url                   text not null,
  ambito_territorial    text,
  vigencia_desde        date,
  vigencia_hasta        date,
  resumen               text,
  criterios             jsonb,               -- a quién aplica: forma jurídica, CCAA, CNAE, trabajadores...
  detectada_en          timestamptz not null default now(),
  unique (fuente_id, identificador_oficial)
);

create table propuestas (
  id                  uuid primary key default gen_random_uuid(),
  novedad_id          uuid references novedades(id),
  cliente_id          uuid not null references clientes(id) on delete cascade,
  titulo              text not null,
  motivo              text not null,         -- a quién aplica y por qué
  ahorro_estimado     numeric(14,2),
  requisitos          text,
  plazo               date,
  fuente_url          text not null,
  fuente_fecha        date not null,
  nivel_confianza     nivel_confianza not null,
  estado              estado_propuesta not null default 'borrador',  -- REGLA: siempre nace en borrador
  texto_cliente       text,
  aprobada_por        uuid references usuarios(id),
  aprobada_en         timestamptz,
  creada_en           timestamptz not null default now(),
  constraint aprobacion_completa check (
    estado <> 'aprobada' or (aprobada_por is not null and aprobada_en is not null)
  )
);

create table ejecuciones_motor (
  id               uuid primary key default gen_random_uuid(),
  iniciada_en      timestamptz not null default now(),
  finalizada_en    timestamptz,
  fuentes_leidas   text[],
  novedades_nuevas integer default 0,
  propuestas_creadas integer default 0,
  errores          jsonb
);

-- -----------------------------------------------------------------------------
-- RGPD: registro de accesos (solo inserción)
-- -----------------------------------------------------------------------------
create table registro_accesos (
  id          bigint generated always as identity primary key,
  usuario_id  uuid,
  accion      text not null,                 -- select, insert, update, delete, login, export
  tabla       text not null,
  registro_id text,
  cliente_id  uuid,
  ip          inet,
  ocurrido_en timestamptz not null default now()
);
revoke update, delete on registro_accesos from public, authenticated, anon;

-- -----------------------------------------------------------------------------
-- Seguridad a nivel de fila (cada cliente solo ve lo suyo)
-- -----------------------------------------------------------------------------
create or replace function es_asesora() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuarios where id = auth.uid() and rol = 'asesora')
$$;

create or replace function mi_cliente() returns uuid
  language sql stable security definer set search_path = public as $$
  select cliente_id from usuarios where id = auth.uid()
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'clientes','contactos','actividades','tareas','documentos','proyecciones','suscripciones','certificados_digitales','notas',
    'obligaciones','importaciones','saldos_cuentas','estados_financieros',
    'ratios','acciones_mejora','propuestas','novedades','fuentes',
    'ejecuciones_motor','registro_accesos','usuarios','modelos_fiscales'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy asesora_todo on %I for all using (es_asesora()) with check (es_asesora())', t);
  end loop;
end $$;

-- El cliente solo lee (nunca escribe) sus propios datos.
create policy cliente_lee on clientes            for select using (id = mi_cliente());
create policy cliente_lee on obligaciones        for select using (cliente_id = mi_cliente());
create policy cliente_lee on estados_financieros for select using (cliente_id = mi_cliente());
create policy cliente_lee on ratios              for select using (cliente_id = mi_cliente());
create policy cliente_lee on certificados_digitales for select using (cliente_id = mi_cliente());
create policy cliente_lee on modelos_fiscales    for select using (true);
create policy cliente_lee on usuarios            for select using (id = auth.uid());
create policy cliente_lee on actividades         for select using (cliente_id = mi_cliente());
create policy cliente_lee on proyecciones        for select
  using (cliente_id = mi_cliente() and estado = 'publicada');
-- El cliente puede SUBIR documentos a su propia carpeta y ver los suyos.
create policy cliente_lee   on documentos for select using (cliente_id = mi_cliente());
create policy cliente_sube  on documentos for insert
  with check (cliente_id = mi_cliente() and subido_por = auth.uid());
create policy cliente_lee on acciones_mejora     for select
  using (cliente_id = mi_cliente() and estado = 'publicada');
-- REGLA OBLIGATORIA: el cliente nunca ve una propuesta en borrador.
create policy cliente_lee on propuestas          for select
  using (cliente_id = mi_cliente() and estado = 'aprobada');
-- tareas, notas, contactos, suscripciones, importaciones, saldos y motor: solo asesora.
-- El Servicio 2 escribe con una clave de servicio propia y solo puede crear
-- propuestas en estado 'borrador' (se refuerza en la Fase 6 con un trigger).
