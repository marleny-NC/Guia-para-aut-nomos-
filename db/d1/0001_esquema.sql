-- =============================================================================
-- Plataforma Negocios con Claridad · Base de datos D1 (Cloudflare, SQLite, UE)
-- Equivale a db/esquema.sql + fases 3 a 9 de Supabase, adaptado a SQLite.
--
-- Convenciones (las usa el Worker para convertir los datos):
--   · Tipo BOOLINT  = verdadero/falso (se guarda 0/1, la web recibe true/false).
--   · Tipo JSONTEXT = listas u objetos (se guardan como texto JSON).
--   · Fechas 'AAAA-MM-DD'; momentos en ISO UTC.
--   · Los campos *_cifrado van cifrados con AES-GCM por el Worker (clave DATA_KEY).
--   · Las reglas de quién ve qué (antes RLS de Supabase) están en worker/api/reglas.js.
-- =============================================================================
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- CRM
-- ---------------------------------------------------------------------------
CREATE TABLE clientes (
  id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  razon_social         TEXT NOT NULL,
  nif_cifrado          TEXT,
  nif_hash             TEXT UNIQUE,
  forma_juridica       TEXT NOT NULL CHECK (forma_juridica IN ('autonomo','sl','slu','cooperativa','comerciante','cb','otra')),
  epigrafe_iae         TEXT,
  cnae                 TEXT,
  regimen_iva          TEXT,
  regimen_directo      TEXT,
  direccion_cifrada    TEXT,
  codigo_postal        TEXT,
  municipio            TEXT,
  provincia            TEXT,
  comunidad_autonoma   TEXT,
  pais                 TEXT NOT NULL DEFAULT 'ES',
  telefono_cifrado     TEXT,
  email                TEXT,
  fecha_nacimiento     TEXT,
  sector               TEXT,
  web                  TEXT,
  fuente_contacto      TEXT,
  servicio_contratado  TEXT,
  modelos_habituales   JSONTEXT,
  frecuencia_pago      TEXT,
  fin_tarifa_plana     TEXT,
  fecha_baja           TEXT,
  motivo_baja          TEXT,
  num_trabajadores     INTEGER DEFAULT 0,
  facturacion_anual    REAL,
  fecha_alta           TEXT NOT NULL DEFAULT (date('now')),
  estado               TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','baja','potencial')),
  recibe_felicitacion  BOOLINT NOT NULL DEFAULT 1,
  nombre_saludo        TEXT,
  creado_en            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  actualizado_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER clientes_tocar AFTER UPDATE ON clientes FOR EACH ROW WHEN NEW.actualizado_en = OLD.actualizado_en
BEGIN UPDATE clientes SET actualizado_en = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.id; END;

-- Cuentas de acceso (antes auth.users de Supabase). Contraseña con PBKDF2-SHA256.
CREATE TABLE cuentas (
  id                TEXT PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  clave_hash        TEXT,                    -- null = aún no eligió contraseña
  totp_id           TEXT,
  totp_secreto      TEXT,                    -- cifrado con DATA_KEY
  totp_estado       TEXT NOT NULL DEFAULT 'sin' CHECK (totp_estado IN ('sin','pendiente','verificado')),
  totp_ultimo_paso  INTEGER,                 -- impide reutilizar el mismo código
  fallos            INTEGER NOT NULL DEFAULT 0,
  bloqueo_hasta     TEXT,                    -- tras muchos fallos seguidos
  bloqueada         BOOLINT NOT NULL DEFAULT 0, -- la asesora cortó el acceso
  ultimo_acceso     TEXT,
  creado_en         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE usuarios (
  id          TEXT PRIMARY KEY REFERENCES cuentas(id) ON DELETE CASCADE,
  rol         TEXT NOT NULL CHECK (rol IN ('asesora','cliente')),
  cliente_id  TEXT REFERENCES clientes(id),
  nombre      TEXT,
  CHECK (rol = 'asesora' OR cliente_id IS NOT NULL)
);

CREATE TABLE sesiones (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  TEXT NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
  aal         TEXT NOT NULL DEFAULT 'aal1' CHECK (aal IN ('aal1','aal2')),
  origen      TEXT NOT NULL DEFAULT 'clave' CHECK (origen IN ('clave','enlace')),
  ultimo_uso  TEXT NOT NULL,
  expira      TEXT NOT NULL,
  creada_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX sesiones_usuario ON sesiones (usuario_id);

-- Enlaces de invitación y de contraseña olvidada (de un solo uso)
CREATE TABLE enlaces_acceso (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  TEXT NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
  tipo        TEXT NOT NULL CHECK (tipo IN ('invite','recovery')),
  expira      TEXT NOT NULL,
  usado_en    TEXT,
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE contactos (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id        TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  nombre            TEXT NOT NULL,
  cargo             TEXT,
  email_cifrado     TEXT,
  telefono_cifrado  TEXT
);

CREATE TABLE suscripciones (
  id                      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id              TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  plan                    TEXT NOT NULL DEFAULT 'Plan Autónomo Claridad',
  cuota_base              REAL NOT NULL DEFAULT 100.00,
  tipo_iva                REAL NOT NULL DEFAULT 0.21,
  tipo_retencion          REAL NOT NULL DEFAULT 0.15,
  importe_neto            REAL GENERATED ALWAYS AS (round(cuota_base * (1 + tipo_iva - tipo_retencion), 2)) STORED,
  stripe_customer_id      TEXT,
  stripe_subscription_id  TEXT UNIQUE,
  estado_pago             TEXT,
  ultimo_cobro            TEXT
);

CREATE TABLE certificados_digitales (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id        TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  titular           TEXT NOT NULL,
  tipo              TEXT,
  emisor            TEXT DEFAULT 'FNMT',
  fecha_caducidad   TEXT NOT NULL,
  aviso_enviado_en  TEXT
);

CREATE TABLE notas (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id     TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  texto_cifrado  TEXT NOT NULL,
  creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE actividades (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id     TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  epigrafe_iae   TEXT,
  cnae           TEXT,
  descripcion    TEXT,
  principal      BOOLINT NOT NULL DEFAULT 0,
  fecha_alta     TEXT,
  fecha_baja     TEXT,
  modelo_censal  TEXT
);

CREATE TABLE tareas (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id  TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  accion      TEXT NOT NULL,
  fecha       TEXT,
  prioridad   TEXT,
  hecha       BOOLINT NOT NULL DEFAULT 0
);

CREATE TABLE documentos (
  id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id    TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  tipo          TEXT NOT NULL,
  periodo       TEXT,
  archivo_path  TEXT NOT NULL,
  subido_por    TEXT NOT NULL REFERENCES usuarios(id),
  subido_en     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  estado        TEXT NOT NULL DEFAULT 'recibido'
);

-- ---------------------------------------------------------------------------
-- Calendario fiscal
-- ---------------------------------------------------------------------------
CREATE TABLE modelos_fiscales (
  codigo        TEXT PRIMARY KEY,
  nombre        TEXT NOT NULL,
  periodicidad  TEXT NOT NULL,
  regla_plazo   TEXT
);

CREATE TABLE obligaciones (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id          TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  modelo              TEXT NOT NULL REFERENCES modelos_fiscales(codigo),
  ejercicio           INTEGER NOT NULL,
  periodo             TEXT NOT NULL,
  fecha_limite        TEXT NOT NULL,
  estado              TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','presentada','aplazada','no_aplica')),
  fecha_presentacion  TEXT,
  justificante_path   TEXT,
  enviado_por_email   BOOLINT NOT NULL DEFAULT 0,
  UNIQUE (cliente_id, modelo, ejercicio, periodo)
);

-- ---------------------------------------------------------------------------
-- Contabilidad y ratios
-- ---------------------------------------------------------------------------
CREATE TABLE importaciones (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id     TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  origen         TEXT NOT NULL,
  tipo           TEXT NOT NULL,
  periodo_desde  TEXT NOT NULL,
  periodo_hasta  TEXT NOT NULL,
  archivo_path   TEXT,
  importado_por  TEXT REFERENCES usuarios(id),
  importado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resultado      JSONTEXT
);

CREATE TABLE saldos_cuentas (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  importacion_id  TEXT NOT NULL REFERENCES importaciones(id) ON DELETE CASCADE,
  cliente_id      TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  cuenta          TEXT NOT NULL,
  descripcion     TEXT,
  debe            REAL DEFAULT 0,
  haber           REAL DEFAULT 0,
  saldo           REAL DEFAULT 0
);
CREATE INDEX saldos_cuentas_importacion ON saldos_cuentas (importacion_id);

CREATE TABLE estados_financieros (
  id                          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id                  TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  periodo                     TEXT NOT NULL,
  fecha_cierre                TEXT NOT NULL,
  activo_no_corriente         REAL, activo_corriente REAL, existencias REAL, deudores REAL, tesoreria REAL,
  patrimonio_neto             REAL, pasivo_no_corriente REAL, pasivo_corriente REAL, deuda_financiera REAL,
  importe_neto_cifra_negocios REAL, aprovisionamientos REAL, gastos_personal REAL, otros_gastos_explotacion REAL,
  amortizaciones              REAL, gastos_financieros REAL, resultado_antes_impuestos REAL, resultado_ejercicio REAL,
  importacion_id              TEXT REFERENCES importaciones(id),
  fecha_inicio                TEXT,
  clientes_comerciales        REAL, inversiones_financieras_cp REAL, otros_activos_corrientes REAL, activo_total REAL,
  capital_social              REAL, proveedores_comerciales REAL, pasivo_total REAL, otros_ingresos_explotacion REAL,
  otros_resultados_explotacion REAL, deterioro_enajenaciones_inmovilizado REAL, resultado_explotacion REAL, ebitda REAL,
  ingresos_financieros        REAL, otros_resultados_financieros REAL, resultado_financiero REAL, impuesto_beneficios REAL,
  activos_mantenidos_venta    REAL, deuda_financiera_cp REAL,
  iva_medio                   REAL NOT NULL DEFAULT 0.21,
  tiene_balance               BOOLINT NOT NULL DEFAULT 1,
  cuadre                      JSONTEXT,
  version_formula             TEXT,
  estado                      TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicada')),
  creado_en                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (cliente_id, periodo)
);

CREATE TABLE ratios (
  id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id       TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  periodo          TEXT NOT NULL,
  ratio            TEXT NOT NULL,
  valor            REAL,
  valor_anterior   REAL,
  semaforo         TEXT,
  version_formula  TEXT NOT NULL,
  calculado_en     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (cliente_id, periodo, ratio)
);

CREATE TABLE acciones_mejora (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id  TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  periodo     TEXT,
  ratio       TEXT,
  texto       TEXT NOT NULL,
  estado      TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicada')),
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE proyecciones (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id          TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  ejercicio           INTEGER NOT NULL,
  escenario           TEXT NOT NULL DEFAULT 'base',
  ventas REAL, gastos REAL, resultado REAL, tesoreria_final REAL, crecimiento_ventas REAL,
  hipotesis           TEXT,
  estado              TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicada')),
  UNIQUE (cliente_id, ejercicio, escenario)
);

-- ---------------------------------------------------------------------------
-- Motor de noticias y estrategias
-- ---------------------------------------------------------------------------
CREATE TABLE fuentes (
  id               TEXT PRIMARY KEY,
  nombre           TEXT NOT NULL,
  url              TEXT NOT NULL,
  ambito           TEXT NOT NULL,
  frecuencia       TEXT NOT NULL DEFAULT 'diaria',
  ultima_revision  TEXT,
  tipo             TEXT,
  activa           BOOLINT NOT NULL DEFAULT 1,
  ultimo_error     TEXT,
  comunidad        TEXT
);

CREATE TABLE novedades (
  id                     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  fuente_id              TEXT NOT NULL REFERENCES fuentes(id),
  identificador_oficial  TEXT,
  titulo                 TEXT NOT NULL,
  fecha_publicacion      TEXT NOT NULL,
  url                    TEXT NOT NULL,
  ambito_territorial     TEXT,
  vigencia_desde         TEXT,
  vigencia_hasta         TEXT,
  resumen                TEXT,
  criterios              JSONTEXT,
  detectada_en           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  procesada              BOOLINT NOT NULL DEFAULT 0,
  relevante              BOOLINT,
  texto                  TEXT,
  UNIQUE (fuente_id, identificador_oficial)
);
CREATE INDEX novedades_pendientes ON novedades (detectada_en) WHERE procesada = 0;

CREATE TABLE propuestas (
  id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  novedad_id       TEXT REFERENCES novedades(id),
  cliente_id       TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  titulo           TEXT NOT NULL,
  motivo           TEXT NOT NULL,
  ahorro_estimado  REAL,
  requisitos       TEXT,
  plazo            TEXT,
  fuente_url       TEXT NOT NULL,
  fuente_fecha     TEXT NOT NULL,
  nivel_confianza  TEXT NOT NULL CHECK (nivel_confianza IN ('alta','media','baja')),
  estado           TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','aprobada','rechazada','caducada')),
  texto_cliente    TEXT,
  aprobada_por     TEXT REFERENCES usuarios(id),
  aprobada_en      TEXT,
  creada_en        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  origen           TEXT NOT NULL DEFAULT 'manual',
  orientativa      BOOLINT NOT NULL DEFAULT 0,
  CHECK (estado <> 'aprobada' OR (aprobada_en IS NOT NULL AND (aprobada_por IS NOT NULL OR (origen = 'motor' AND orientativa = 1))))
);
CREATE UNIQUE INDEX propuestas_novedad_cliente ON propuestas (novedad_id, cliente_id);

CREATE TABLE ejecuciones_motor (
  id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  iniciada_en          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  finalizada_en        TEXT,
  fuentes_leidas       JSONTEXT,
  novedades_nuevas     INTEGER DEFAULT 0,
  propuestas_creadas   INTEGER DEFAULT 0,
  errores              JSONTEXT,
  modo                 TEXT,
  noticias_publicadas  INTEGER DEFAULT 0,
  revisadas            INTEGER DEFAULT 0
);

CREATE TABLE noticias (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  titulo              TEXT NOT NULL,
  resumen             TEXT NOT NULL,
  categoria           TEXT NOT NULL,
  fuente_id           TEXT REFERENCES fuentes(id),
  fuente_url          TEXT,
  fuente_fecha        TEXT,
  novedad_id          TEXT REFERENCES novedades(id),
  formas_juridicas    JSONTEXT,
  comunidades         JSONTEXT,
  cnaes               JSONTEXT,
  estado              TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicada')),
  aprobada_por        TEXT REFERENCES usuarios(id),
  publicada_en        TEXT,
  creada_en           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  origen              TEXT NOT NULL DEFAULT 'manual',
  solo_con_empleados  BOOLINT NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX noticias_novedad ON noticias (novedad_id);

CREATE TABLE ajustes_motor (
  id                   INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  usar_ia              BOOLINT NOT NULL DEFAULT 0,
  publicar_noticias    BOOLINT NOT NULL DEFAULT 1,
  publicar_propuestas  BOOLINT NOT NULL DEFAULT 1,
  crear_propuestas     BOOLINT NOT NULL DEFAULT 1,
  max_por_ejecucion    INTEGER NOT NULL DEFAULT 40 CHECK (max_por_ejecucion BETWEEN 1 AND 200),
  actualizado_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------------
-- RGPD: registro de accesos (solo se añade; el Worker nunca lo modifica ni borra)
-- ---------------------------------------------------------------------------
CREATE TABLE registro_accesos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id   TEXT,
  accion       TEXT NOT NULL,
  tabla        TEXT NOT NULL,
  registro_id  TEXT,
  cliente_id   TEXT,
  ip           TEXT,
  ocurrido_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER registro_sin_cambios BEFORE UPDATE ON registro_accesos BEGIN SELECT RAISE(ABORT, 'permission denied: el registro de accesos no se modifica'); END;
CREATE TRIGGER registro_sin_borrar BEFORE DELETE ON registro_accesos BEGIN SELECT RAISE(ABORT, 'permission denied: el registro de accesos no se borra'); END;

-- ---------------------------------------------------------------------------
-- Portal: asistente, correos
-- ---------------------------------------------------------------------------
CREATE TABLE consultas_asistente (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id      TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  usuario_id      TEXT REFERENCES usuarios(id) ON DELETE SET NULL,
  pregunta        TEXT NOT NULL,
  respuesta       TEXT,
  modelo          TEXT,
  tokens_entrada  INTEGER,
  tokens_salida   INTEGER,
  creada_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX consultas_asistente_cliente ON consultas_asistente (cliente_id, creada_en DESC);

CREATE TABLE plantillas_correo (
  tipo            TEXT PRIMARY KEY CHECK (tipo IN ('cumpleanos')),
  asunto          TEXT NOT NULL,
  cuerpo          TEXT NOT NULL,
  activa          BOOLINT NOT NULL DEFAULT 0,
  aprobada_por    TEXT REFERENCES usuarios(id),
  aprobada_en     TEXT,
  actualizada_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (activa = 0 OR (aprobada_por IS NOT NULL AND aprobada_en IS NOT NULL))
);
-- Si cambia el texto sin una aprobación nueva, la plantilla se desactiva.
CREATE TRIGGER plantilla_requiere_aprobacion AFTER UPDATE OF asunto, cuerpo ON plantillas_correo FOR EACH ROW
  WHEN (NEW.asunto IS NOT OLD.asunto OR NEW.cuerpo IS NOT OLD.cuerpo) AND NEW.aprobada_en IS OLD.aprobada_en
BEGIN
  UPDATE plantillas_correo SET activa = 0, aprobada_por = NULL, aprobada_en = NULL,
    actualizada_en = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE tipo = NEW.tipo;
END;

CREATE TABLE correos_enviados (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id  TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  tipo        TEXT NOT NULL,
  anio        INTEGER NOT NULL,
  estado      TEXT NOT NULL CHECK (estado IN ('enviado','error')),
  detalle     TEXT,
  enviado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX correos_enviados_una_vez ON correos_enviados (cliente_id, tipo, anio) WHERE estado = 'enviado';

-- ---------------------------------------------------------------------------
-- Impuestos y trámites (fases 7 a 9)
-- ---------------------------------------------------------------------------
CREATE TABLE declaraciones (
  id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id          TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  modelo              TEXT NOT NULL,
  ejercicio           INTEGER NOT NULL CHECK (ejercicio BETWEEN 2000 AND 2100),
  periodo             TEXT NOT NULL,
  fecha_presentacion  TEXT,
  base_imponible      REAL,
  cuota               REAL,
  tipo_resultado      TEXT CHECK (tipo_resultado IN ('ingresar','devolver','compensar','cero')),
  importe             REAL NOT NULL DEFAULT 0 CHECK (importe >= 0),
  archivo_path        TEXT,
  nota_cliente        TEXT,
  estado              TEXT NOT NULL DEFAULT 'publicada' CHECK (estado IN ('borrador','publicada')),
  origen              TEXT NOT NULL DEFAULT 'asesora' CHECK (origen IN ('asesora','cliente')),
  creado_por          TEXT REFERENCES usuarios(id),
  creado_en           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (cliente_id, modelo, ejercicio, periodo)
);
CREATE INDEX declaraciones_cliente ON declaraciones (cliente_id, ejercicio DESC);

CREATE TABLE mayor_mensual (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id  TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  ejercicio   INTEGER NOT NULL CHECK (ejercicio BETWEEN 2000 AND 2100),
  mes         INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  cuenta      TEXT NOT NULL CHECK (cuenta GLOB '[67]*' AND cuenta NOT GLOB '*[^0-9.]*'),
  nombre      TEXT,
  debe        REAL NOT NULL DEFAULT 0,
  haber       REAL NOT NULL DEFAULT 0,
  estado      TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicada')),
  cargado_por TEXT REFERENCES usuarios(id),
  cargado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (cliente_id, ejercicio, mes, cuenta)
);
CREATE INDEX mayor_mensual_cliente ON mayor_mensual (cliente_id, ejercicio DESC);

CREATE TABLE tramites (
  id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id       TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  tipo             TEXT NOT NULL CHECK (tipo IN ('036','037','seguridad_social','pago','aplazamiento','otro')),
  titulo           TEXT NOT NULL CHECK (length(titulo) BETWEEN 1 AND 160),
  resumen          TEXT CHECK (resumen IS NULL OR length(resumen) <= 2000),
  fecha            TEXT NOT NULL,
  archivo_path     TEXT,
  visible_cliente  BOOLINT NOT NULL DEFAULT 1,
  aviso            TEXT,
  creado_por       TEXT REFERENCES usuarios(id),
  creado_en        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  modelo           TEXT,
  ejercicio        INTEGER CHECK (ejercicio IS NULL OR ejercicio BETWEEN 2000 AND 2100),
  periodo          TEXT
);
CREATE INDEX tramites_cliente ON tramites (cliente_id, fecha DESC);

CREATE TABLE recordatorios (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6)))),
  cliente_id  TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  titulo      TEXT NOT NULL CHECK (length(titulo) BETWEEN 1 AND 160),
  fecha       TEXT NOT NULL,
  aviso_dias  INTEGER NOT NULL DEFAULT 30 CHECK (aviso_dias BETWEEN 0 AND 365),
  notas       TEXT CHECK (notas IS NULL OR length(notas) <= 1000),
  hecho       BOOLINT NOT NULL DEFAULT 0,
  hecho_en    TEXT,
  creado_por  TEXT REFERENCES usuarios(id),
  creado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX recordatorios_cliente ON recordatorios (cliente_id, fecha);

-- ---------------------------------------------------------------------------
-- Archivos (PDF y documentos), guardados en trozos dentro de D1
-- ---------------------------------------------------------------------------
CREATE TABLE archivos (
  ruta        TEXT PRIMARY KEY,              -- <cliente_id>/...
  cliente_id  TEXT,
  tipo_mime   TEXT NOT NULL,
  tamano      INTEGER NOT NULL,
  trozos      INTEGER NOT NULL,
  subido_por  TEXT,
  subido_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE archivos_trozos (
  ruta   TEXT NOT NULL REFERENCES archivos(ruta) ON DELETE CASCADE,
  n      INTEGER NOT NULL,
  datos  BLOB NOT NULL,
  PRIMARY KEY (ruta, n)
);
-- Descargas firmadas de un minuto (equivale a createSignedUrl de Supabase)
CREATE TABLE descargas (
  token_hash  TEXT PRIMARY KEY,
  ruta        TEXT NOT NULL,
  nombre      TEXT,
  expira      TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Datos iniciales
-- ---------------------------------------------------------------------------
INSERT INTO modelos_fiscales (codigo, nombre, periodicidad, regla_plazo) VALUES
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
  ('CCAA', 'Cuentas anuales (Registro Mercantil)', 'anual', '1 mes tras aprobación (máx. 30 jul)');

INSERT INTO fuentes (id, nombre, url, ambito, frecuencia, tipo, comunidad) VALUES
  ('boe',  'Boletín Oficial del Estado (incluye las leyes autonómicas de todas las comunidades)', 'https://www.boe.es/datosabiertos/api/boe/sumario/', 'estatal', 'diaria', 'boe_sumario', NULL),
  ('aeat', 'Agencia Tributaria · Todas las novedades', 'https://sede.agenciatributaria.gob.es/Sede/todas-noticias.xml', 'estatal', 'diaria', 'rss', NULL),
  ('bdns', 'Base de Datos Nacional de Subvenciones · ayudas autonómicas', 'https://www.infosubvenciones.es/bdnstrans/api/convocatorias/busqueda', 'autonomico', 'diaria', 'bdns', NULL),
  ('boja', 'Boletín Oficial de la Junta de Andalucía · Disposiciones generales', 'https://www.juntadeandalucia.es/boja/distribucion/s51.xml', 'autonomico', 'diaria', 'atom', 'Andalucía');

INSERT INTO ajustes_motor (id) VALUES (1);

INSERT INTO plantillas_correo (tipo, asunto, cuerpo) VALUES ('cumpleanos', '¡Feliz cumpleaños, {{nombre}}!',
  'Hola, {{nombre}}:' || char(10) || char(10) || 'Hoy es tu día y desde Negocios con Claridad queremos desearte un muy feliz cumpleaños.' || char(10) || char(10) || 'Gracias por confiarnos tu negocio. Que este nuevo año venga cargado de salud, proyectos y buenas noticias.' || char(10) || char(10) || 'Un abrazo,' || char(10) || 'Negocios con Claridad Fiscal y Financiero');
