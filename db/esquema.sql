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
  modelos_habituales   text[],                -- p. ej. {303,130,349}
  frecuencia_pago      text,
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
  -- Fase 3: resto de partidas del PGC, comprobación de cuadre y publicación
  fecha_inicio               date,
  clientes_comerciales       numeric(14,2),
  inversiones_financieras_cp numeric(14,2),
  otros_activos_corrientes   numeric(14,2),
  activo_total               numeric(14,2),
  capital_social             numeric(14,2),
  proveedores_comerciales    numeric(14,2),
  pasivo_total               numeric(14,2),
  otros_ingresos_explotacion numeric(14,2),
  otros_resultados_explotacion numeric(14,2),
  deterioro_enajenaciones_inmovilizado numeric(14,2),
  resultado_explotacion      numeric(14,2),
  ebitda                     numeric(14,2),
  ingresos_financieros       numeric(14,2),
  otros_resultados_financieros numeric(14,2),
  resultado_financiero       numeric(14,2),
  impuesto_beneficios        numeric(14,2),
  activos_mantenidos_venta   numeric(14,2),
  deuda_financiera_cp        numeric(14,2),
  iva_medio                  numeric(5,4) not null default 0.21, -- para homogeneizar cobros y pagos (CEF p. 382)
  tiene_balance              boolean not null default true,
  cuadre                     jsonb,           -- diferencia, sumas, cuentas sin clasificar
  version_formula            text,
  estado                     estado_publicacion not null default 'borrador', -- el cliente solo ve lo publicado
  creado_en                  timestamptz not null default now(),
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

-- Noticias de actualidad (contable, fiscal, financiera, ayudas) para el portal.
-- Entran como borrador (manuales o del motor) y solo se publican tras aprobación.
create table noticias (
  id                  uuid primary key default gen_random_uuid(),
  titulo              text not null,
  resumen             text not null,         -- lenguaje sencillo
  categoria           text not null,         -- contable, fiscal, financiera, ayudas, laboral
  fuente_id           text references fuentes(id),
  fuente_url          text,
  fuente_fecha        date,
  novedad_id          uuid references novedades(id),
  -- a quién afecta (null = a todos)
  formas_juridicas    forma_juridica[],
  comunidades         text[],
  cnaes               text[],
  estado              estado_publicacion not null default 'borrador',
  aprobada_por        uuid references usuarios(id),
  publicada_en        timestamptz,
  creada_en           timestamptz not null default now()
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
  -- Exige además sesión con doble factor (aal2): sin el código del móvil no hay acceso.
  select exists (select 1 from usuarios where id = auth.uid() and rol = 'asesora')
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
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
    'ejecuciones_motor','registro_accesos','noticias','usuarios','modelos_fiscales'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy asesora_todo on %I for all using (es_asesora()) with check (es_asesora())', t);
  end loop;
end $$;

-- El cliente solo lee (nunca escribe) sus propios datos.
create policy cliente_lee on clientes            for select using (id = mi_cliente());
create policy cliente_lee on obligaciones        for select using (cliente_id = mi_cliente());
create policy cliente_lee on estados_financieros for select
  using (cliente_id = mi_cliente() and estado = 'publicada');
create policy cliente_lee on ratios              for select
  using (cliente_id = mi_cliente() and exists (select 1 from estados_financieros e
         where e.cliente_id = ratios.cliente_id and e.periodo = ratios.periodo and e.estado = 'publicada'));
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
-- Noticias: publicadas y dirigidas a su perfil (forma jurídica, comunidad, CNAE).
create policy cliente_lee on noticias for select using (
  estado = 'publicada' and exists (
    select 1 from clientes c where c.id = mi_cliente()
      and (noticias.formas_juridicas is null or c.forma_juridica = any(noticias.formas_juridicas))
      and (noticias.comunidades is null or c.comunidad_autonoma = any(noticias.comunidades))
      and (noticias.cnaes is null or exists (
             select 1 from actividades a where a.cliente_id = c.id and a.fecha_baja is null
               and a.cnae = any(noticias.cnaes)))
  )
);
-- REGLA OBLIGATORIA: el cliente nunca ve una propuesta en borrador.
create policy cliente_lee on propuestas          for select
  using (cliente_id = mi_cliente() and estado = 'aprobada');
-- tareas, notas, contactos, suscripciones, importaciones, saldos y motor: solo asesora.
-- El Servicio 2 escribe con una clave de servicio propia y solo puede crear
-- propuestas en estado 'borrador' (se refuerza en la Fase 6 con un trigger).

-- -----------------------------------------------------------------------------
-- Registro de accesos automático para cambios en datos de clientes
-- (las lecturas del portal se registran llamando a registrar_acceso()).
-- -----------------------------------------------------------------------------
create or replace function auditar_cambio() returns trigger
  language plpgsql security definer set search_path = public as $$
declare fila jsonb := to_jsonb(coalesce(new, old));
begin
  insert into registro_accesos (usuario_id, accion, tabla, registro_id, cliente_id)
  values (auth.uid(), lower(tg_op), tg_table_name, fila->>'id',
          coalesce((fila->>'cliente_id')::uuid,
                   case when tg_table_name = 'clientes' then (fila->>'id')::uuid end));
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'clientes','contactos','actividades','tareas','documentos','suscripciones',
    'certificados_digitales','notas','obligaciones','importaciones',
    'estados_financieros','proyecciones','propuestas','usuarios'
  ] loop
    execute format('create trigger auditar after insert or update or delete on %I
                    for each row execute function auditar_cambio()', t);
  end loop;
end $$;

create or replace function registrar_acceso(p_accion text, p_tabla text, p_cliente uuid)
  returns void language sql security definer set search_path = public as $$
  insert into registro_accesos (usuario_id, accion, tabla, cliente_id)
  values (auth.uid(), p_accion, p_tabla, p_cliente)
$$;

-- actualizado_en automático
create or replace function tocar_actualizado() returns trigger language plpgsql as $$
begin new.actualizado_en := now(); return new; end $$;
create trigger tocar before update on clientes for each row execute function tocar_actualizado();

-- -----------------------------------------------------------------------------
-- Cifrado de campos sensibles (NIF, dirección, teléfonos, notas)
-- La clave vive en Supabase Vault (secreto 'clave_datos'), nunca en el código.
-- -----------------------------------------------------------------------------
create or replace function clave_datos() returns text
  language sql stable security definer set search_path = public, extensions as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'clave_datos'
$$;
revoke execute on function clave_datos() from public, anon, authenticated;

create or replace function cifrar(texto text) returns bytea
  language sql stable security definer set search_path = public, extensions as $$
  select case when texto is null or btrim(texto) = '' then null
              else pgp_sym_encrypt(btrim(texto), clave_datos()) end
$$;

create or replace function descifrar(dato bytea) returns text
  language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if dato is null then return null; end if;
  if not es_asesora() then raise exception 'Sin permiso para ver datos cifrados'; end if;
  return pgp_sym_decrypt(dato, clave_datos());
end $$;

create or replace function huella_nif(nif text) returns text
  language sql immutable set search_path = public, extensions as $$
  select encode(digest(upper(regexp_replace(nif, '[^0-9A-Za-z]', '', 'g')), 'sha256'), 'hex')
$$;

-- Vista de trabajo del CRM (solo asesora: descifrar() lo impide a otros).
create or replace view clientes_crm with (security_invoker = true) as
  select c.*, descifrar(c.nif_cifrado) as nif, descifrar(c.direccion_cifrada) as direccion,
         descifrar(c.telefono_cifrado) as telefono
  from clientes c;

-- Guardar un cliente desde el CRM con los campos sensibles en claro: se cifran aquí.
create or replace function guardar_cliente(datos jsonb, p_id uuid default null)
  returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  if not es_asesora() then raise exception 'Solo la asesora puede editar clientes'; end if;
  if p_id is null then
    insert into clientes (razon_social, forma_juridica) values (datos->>'razon_social',
      coalesce((datos->>'forma_juridica')::forma_juridica, 'autonomo')) returning id into v_id;
  else v_id := p_id; end if;
  update clientes set
    razon_social        = coalesce(datos->>'razon_social', razon_social),
    forma_juridica      = coalesce((datos->>'forma_juridica')::forma_juridica, forma_juridica),
    nif_cifrado         = case when datos ? 'nif' then cifrar(datos->>'nif') else nif_cifrado end,
    nif_hash            = case when datos ? 'nif' then nullif(huella_nif(coalesce(datos->>'nif','')), huella_nif('')) else nif_hash end,
    direccion_cifrada   = case when datos ? 'direccion' then cifrar(datos->>'direccion') else direccion_cifrada end,
    telefono_cifrado    = case when datos ? 'telefono' then cifrar(datos->>'telefono') else telefono_cifrado end,
    email               = case when datos ? 'email' then nullif(datos->>'email','') else email end,
    codigo_postal       = case when datos ? 'codigo_postal' then nullif(datos->>'codigo_postal','') else codigo_postal end,
    municipio           = case when datos ? 'municipio' then nullif(datos->>'municipio','') else municipio end,
    provincia           = case when datos ? 'provincia' then nullif(datos->>'provincia','') else provincia end,
    comunidad_autonoma  = case when datos ? 'comunidad_autonoma' then nullif(datos->>'comunidad_autonoma','') else comunidad_autonoma end,
    pais                = coalesce(nullif(datos->>'pais',''), pais),
    epigrafe_iae        = case when datos ? 'epigrafe_iae' then nullif(datos->>'epigrafe_iae','') else epigrafe_iae end,
    cnae                = case when datos ? 'cnae' then nullif(datos->>'cnae','') else cnae end,
    regimen_iva         = case when datos ? 'regimen_iva' then nullif(datos->>'regimen_iva','') else regimen_iva end,
    regimen_directo     = case when datos ? 'regimen_directo' then nullif(datos->>'regimen_directo','') else regimen_directo end,
    num_trabajadores    = coalesce((nullif(datos->>'num_trabajadores',''))::int, num_trabajadores),
    facturacion_anual   = case when datos ? 'facturacion_anual' then (nullif(datos->>'facturacion_anual',''))::numeric else facturacion_anual end,
    fecha_nacimiento    = case when datos ? 'fecha_nacimiento' then (nullif(datos->>'fecha_nacimiento',''))::date else fecha_nacimiento end,
    fecha_alta          = coalesce((nullif(datos->>'fecha_alta',''))::date, fecha_alta),
    fin_tarifa_plana    = case when datos ? 'fin_tarifa_plana' then (nullif(datos->>'fin_tarifa_plana',''))::date else fin_tarifa_plana end,
    sector              = case when datos ? 'sector' then nullif(datos->>'sector','') else sector end,
    web                 = case when datos ? 'web' then nullif(datos->>'web','') else web end,
    fuente_contacto     = case when datos ? 'fuente_contacto' then nullif(datos->>'fuente_contacto','') else fuente_contacto end,
    servicio_contratado = case when datos ? 'servicio_contratado' then nullif(datos->>'servicio_contratado','') else servicio_contratado end,
    modelos_habituales  = case when datos ? 'modelos_habituales' then array(select jsonb_array_elements_text(datos->'modelos_habituales')) else modelos_habituales end,
    frecuencia_pago     = case when datos ? 'frecuencia_pago' then nullif(datos->>'frecuencia_pago','') else frecuencia_pago end,
    estado              = coalesce((nullif(datos->>'estado',''))::estado_cliente, estado),
    fecha_baja          = case when datos ? 'fecha_baja' then (nullif(datos->>'fecha_baja',''))::date else fecha_baja end,
    motivo_baja         = case when datos ? 'motivo_baja' then nullif(datos->>'motivo_baja','') else motivo_baja end
  where id = v_id;
  return v_id;
end $$;

create or replace function guardar_nota(p_cliente uuid, p_texto text) returns uuid
  language plpgsql security invoker set search_path = public as $$
declare v uuid;
begin
  if not es_asesora() then raise exception 'Solo la asesora'; end if;
  insert into notas (cliente_id, texto_cifrado) values (p_cliente, cifrar(p_texto)) returning id into v;
  return v;
end $$;

create or replace view notas_crm with (security_invoker = true) as
  select id, cliente_id, descifrar(texto_cifrado) as texto, creado_en from notas;

create or replace function buscar_cliente_por_nif(p_nif text) returns uuid
  language sql stable security invoker set search_path = public as $$
  select id from clientes where nif_hash = huella_nif(p_nif)
$$;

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

-- -----------------------------------------------------------------------------
-- Catálogo inicial de modelos (plazos generales AEAT; revisar cada ejercicio)
-- -----------------------------------------------------------------------------
insert into modelos_fiscales (codigo, nombre, periodicidad, regla_plazo) values
  ('303', 'IVA. Autoliquidación', 'trimestral', '1-20 abr, jul, oct; 1-30 ene'),
  ('130', 'IRPF. Pago fraccionado estimación directa', 'trimestral', '1-20 abr, jul, oct; 1-30 ene'),
  ('131', 'IRPF. Pago fraccionado estimación objetiva', 'trimestral', '1-20 abr, jul, oct; 1-30 ene'),
  ('111', 'Retenciones trabajo y profesionales', 'trimestral', '1-20 abr, jul, oct; 1-20 ene'),
  ('115', 'Retenciones arrendamientos urbanos', 'trimestral', '1-20 abr, jul, oct; 1-20 ene'),
  ('123', 'Retenciones capital mobiliario', 'trimestral', '1-20 abr, jul, oct; 1-20 ene'),
  ('349', 'Operaciones intracomunitarias', 'trimestral', '1-20 abr, jul, oct; 1-30 ene'),
  ('202', 'IS. Pago fraccionado', 'cuatrimestral', '1-20 abr, oct, dic'),
  ('200', 'Impuesto sobre Sociedades', 'anual', '25 días naturales tras 6 meses del cierre'),
  ('390', 'IVA. Resumen anual', 'anual', '1-30 ene'),
  ('190', 'Retenciones. Resumen anual', 'anual', '1-31 ene'),
  ('180', 'Arrendamientos. Resumen anual', 'anual', '1-31 ene'),
  ('347', 'Operaciones con terceros', 'anual', '1-28 feb'),
  ('100', 'IRPF. Declaración de la renta', 'anual', 'abril-30 jun'),
  ('CCAA', 'Cuentas anuales (Registro Mercantil)', 'anual', '1 mes tras aprobación (máx. 30 jul)')
on conflict (codigo) do nothing;

-- Fase 4 (portal, asistente y felicitaciones): ejecutar después db/fase4.sql
-- Fase 6 (noticias y estrategias automáticas): ejecutar después db/fase6.sql (ver docs/activar-motor.md)
