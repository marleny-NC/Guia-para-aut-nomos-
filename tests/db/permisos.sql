-- Pruebas de permisos: ejecutar tras stub-supabase.sql y db/esquema.sql
\set ON_ERROR_STOP 1
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function clave_datos() from authenticated;
revoke update, delete on registro_accesos from authenticated;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a','asesora@x'),
  ('00000000-0000-0000-0000-00000000000b','cliente1@x'),('00000000-0000-0000-0000-00000000000c','cliente2@x');
insert into usuarios (id, rol) values ('00000000-0000-0000-0000-00000000000a','asesora');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\echo '--- asesora sin doble factor no ve nada:'
select count(*) as clientes_visibles from clientes;
set request.jwt.claims = '{"aal":"aal2"}';
select guardar_cliente('{"razon_social":"Cliente Uno","forma_juridica":"autonomo","nif":"12345678Z","comunidad_autonoma":"Comunitat Valenciana","municipio":"Sueca"}') as c1 \gset
select guardar_cliente('{"razon_social":"Cliente Dos SL","forma_juridica":"sl","nif":"B12345678","comunidad_autonoma":"Comunidad de Madrid"}') as c2 \gset
reset role;
insert into usuarios (id, rol, cliente_id) values ('00000000-0000-0000-0000-00000000000b','cliente',:'c1'),('00000000-0000-0000-0000-00000000000c','cliente',:'c2');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select nif, municipio from clientes_crm order by razon_social;
insert into propuestas (cliente_id,titulo,motivo,fuente_url,fuente_fecha,nivel_confianza) values (:'c1','Borrador','x','https://boe.es','2026-11-25','alta');
insert into propuestas (cliente_id,titulo,motivo,fuente_url,fuente_fecha,nivel_confianza,estado,aprobada_por,aprobada_en) values (:'c1','Aprobada','x','https://boe.es','2026-11-25','alta','aprobada','00000000-0000-0000-0000-00000000000a',now());
insert into noticias (titulo,resumen,categoria,estado,comunidades) values ('Ayuda CV','r','ayudas','publicada','{"Comunitat Valenciana"}'),('Para todos','r','fiscal','publicada',null),('Borrador','r','fiscal','borrador',null);
select guardar_nota(:'c1','nota secreta');

-- Cliente 1
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
\echo '--- cliente 1 ve:'
select razon_social from clientes;
select titulo from propuestas;
select titulo from noticias order by titulo;
select count(*) as notas_visibles from notas;
insert into documentos (cliente_id, tipo, archivo_path) values (:'c1','escrituras','documentos/x.pdf');
\echo '--- cliente 1 intenta subir a otro cliente (debe fallar):'
\set ON_ERROR_STOP 0
insert into documentos (cliente_id, tipo, archivo_path) values (:'c2','factura_emitida','documentos/y.pdf');
select descifrar(nif_cifrado) from clientes;
update clientes set razon_social='hack';
\set ON_ERROR_STOP 1
select razon_social from clientes;
-- Cliente 2
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
\echo '--- cliente 2 ve:'
select razon_social from clientes;
select count(*) as propuestas from propuestas;
select titulo from noticias order by titulo;
select count(*) as documentos_ajenos from documentos;
reset role;
\echo '--- registro de accesos:'
select accion, tabla, count(*) from registro_accesos group by 1,2 order by 2,1;
\set ON_ERROR_STOP 0
set role authenticated;
delete from registro_accesos;

-- ============================ Fase 3 ============================
reset role;
\set ON_ERROR_STOP 1
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\echo '--- fase 3: la asesora guarda un periodo que cuadra'
select guardar_estado_financiero(:'c1', '2025', '2025-01-01', '2025-12-31', 'excel',
  '[{"cuenta":"5720001","descripcion":"Banco","debe":1000,"haber":0,"saldo":1000},{"cuenta":"100","saldo":-1000}]',
  '{"activo_total":1000,"patrimonio_neto":1000,"importe_neto_cifra_negocios":0}', '{"cuadra":true,"diferencia_balance":0}',
  '[{"clave":"liquidez","valor":null,"semaforo":null}]', 'pgc2007-v1') is not null as guardado;
\echo '--- fase 3: un periodo que no cuadra se rechaza (debe fallar)'
\set ON_ERROR_STOP 0
select guardar_estado_financiero(:'c1', '2024', '2024-01-01', '2024-12-31', 'excel', '[]', '{}', '{"cuadra":false,"diferencia_balance":5}', '[]', 'v');
\set ON_ERROR_STOP 1
select count(*) as periodos_2024 from estados_financieros where periodo = '2024';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
\echo '--- fase 3: cliente 1 no ve el borrador (0 y 0)'
select count(*) as estados, (select count(*) from ratios) as ratios from estados_financieros;
\set ON_ERROR_STOP 0
\echo '--- fase 3: cliente 1 no puede guardar ni publicar (debe fallar)'
select guardar_estado_financiero(:'c1', '2023', '2023-01-01', '2023-12-31', 'excel', '[]', '{}', '{"cuadra":true}', '[]', 'v');
update estados_financieros set estado = 'publicada';
\set ON_ERROR_STOP 1
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update estados_financieros set estado = 'publicada' where cliente_id = :'c1';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
\echo '--- fase 3: publicado, cliente 1 lo ve (1 y 1)'
select count(*) as estados, (select count(*) from ratios) as ratios from estados_financieros;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
\echo '--- fase 3: cliente 2 no ve lo del cliente 1 (0 y 0)'
select count(*) as estados, (select count(*) from ratios) as ratios from estados_financieros;
reset role;

-- ============================ Fase 4 ============================
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
set request.jwt.claims = '{"aal":"aal2"}';
\echo '--- fase 4: la asesora ve los accesos al portal del cliente 1 (cliente1@x)'
select email from accesos_portal(:'c1');
\echo '--- fase 4: cambiar el texto de una plantilla aprobada la desactiva (t y después f)'
update plantillas_correo set activa = true, aprobada_por = '00000000-0000-0000-0000-00000000000a', aprobada_en = now() where tipo = 'cumpleanos';
select activa from plantillas_correo;
update plantillas_correo set cuerpo = cuerpo || ' ' where tipo = 'cumpleanos';
select activa, aprobada_en is null as sin_aprobar from plantillas_correo;
\set ON_ERROR_STOP 0
\echo '--- fase 4: no se puede activar sin aprobación (debe fallar)'
update plantillas_correo set activa = true where tipo = 'cumpleanos';
\set ON_ERROR_STOP 1
reset role;
insert into consultas_asistente (cliente_id, usuario_id, pregunta, respuesta) values
  (:'c1', '00000000-0000-0000-0000-00000000000b', '¿Cómo voy?', 'Bien'),
  (:'c2', '00000000-0000-0000-0000-00000000000c', '¿Y yo?', 'También');
insert into correos_enviados (cliente_id, tipo, anio, estado) values (:'c1', 'cumpleanos', 2026, 'enviado');
\set ON_ERROR_STOP 0
\echo '--- fase 4: el mismo correo no se registra dos veces el mismo año (debe fallar)'
insert into correos_enviados (cliente_id, tipo, anio, estado) values (:'c1', 'cumpleanos', 2026, 'enviado');
\set ON_ERROR_STOP 1
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
set request.jwt.claims = '{}';
\echo '--- fase 4: cliente 1 solo ve su consulta (¿Cómo voy?), ni plantillas ni correos (0 y 0)'
select pregunta from consultas_asistente;
select (select count(*) from plantillas_correo) as plantillas, (select count(*) from correos_enviados) as correos;
\set ON_ERROR_STOP 0
\echo '--- fase 4: cliente 1 no puede escribir consultas ni ver accesos (2 fallos) y la clave le da f'
insert into consultas_asistente (cliente_id, pregunta, respuesta) values (:'c1', 'x', 'respuesta inventada');
select * from accesos_portal(:'c1');
select clave_cron_valida('cron-de-prueba');
\set ON_ERROR_STOP 1
reset role;
set request.jwt.claims = '{"role":"service_role"}';
\echo '--- fase 4: la clave del aviso diario se comprueba (t, f, f)'
select clave_cron_valida('cron-de-prueba'), clave_cron_valida('otra'), clave_cron_valida('');

\echo '--- fase 4: noticia por CNAE de la ficha: cliente 1 (CNAE 8230) la ve, cliente 2 no (1 y 0)'
update clientes set cnae = '8230' where id = :'c1';
insert into noticias (titulo,resumen,categoria,estado,cnaes) values ('Solo eventos','r','fiscal','publicada','{8230}');
set role authenticated;
set request.jwt.claims = '{}';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) from noticias where titulo = 'Solo eventos';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select count(*) from noticias where titulo = 'Solo eventos';
reset role;

-- ============================ Fase 6 ============================
\echo '--- fase 6: ajustes por defecto: sin IA (gratis) y todo automático (f t t t)'
select usar_ia, publicar_noticias, crear_propuestas, publicar_propuestas from ajustes_motor;
\echo '--- fase 6: fuentes boe y aeat con su tipo'
select id, tipo, activa from fuentes order by id;
insert into novedades (fuente_id, identificador_oficial, titulo, fecha_publicacion, url) values ('boe','BOE-A-2026-9999','Ejemplo','2026-12-01','https://www.boe.es/x') returning id as nov \gset
\echo '--- fase 6: el motor publica una estrategia orientativa sin firma (1 fila)'
insert into propuestas (cliente_id, novedad_id, titulo, motivo, fuente_url, fuente_fecha, nivel_confianza, origen, orientativa, estado, aprobada_en)
  values (:'c1', :'nov', 'Automática', 'motor', 'https://www.boe.es/x', '2026-12-01', 'media', 'motor', true, 'aprobada', now());
\set ON_ERROR_STOP 0
\echo '--- fase 6: deben fallar 3: repetida, manual aprobada sin firma, motor no orientativa sin firma'
insert into propuestas (cliente_id, novedad_id, titulo, motivo, fuente_url, fuente_fecha, nivel_confianza, origen, orientativa, estado, aprobada_en)
  values (:'c1', :'nov', 'Repetida', 'motor', 'https://www.boe.es/x', '2026-12-01', 'media', 'motor', true, 'aprobada', now());
insert into propuestas (cliente_id, titulo, motivo, fuente_url, fuente_fecha, nivel_confianza, estado, aprobada_en)
  values (:'c1', 'Sin firma', 'x', 'https://boe.es', '2026-12-01', 'media', 'aprobada', now());
insert into propuestas (cliente_id, titulo, motivo, fuente_url, fuente_fecha, nivel_confianza, origen, estado, aprobada_en)
  values (:'c2', 'Motor sin aviso', 'x', 'https://boe.es', '2026-12-01', 'media', 'motor', 'aprobada', now());
\set ON_ERROR_STOP 1
set role authenticated;
set request.jwt.claims = '{}';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
\echo '--- fase 6: cliente 1 ve la automática y no ve ajustes ni ejecuciones (Aprobada, Automática; 0, 0)'
select titulo from propuestas order by titulo;
select (select count(*) from ajustes_motor) as ajustes, (select count(*) from ejecuciones_motor) as ejecuciones;
\set ON_ERROR_STOP 0
\echo '--- fase 6: cliente 1 no puede cambiar los ajustes (0 filas)'
update ajustes_motor set publicar_noticias = false;
\set ON_ERROR_STOP 1
reset role;
\echo '--- fase 6: lo que hace el motor al repetir (upsert sin duplicar): 0 filas nuevas'
insert into propuestas (cliente_id, novedad_id, titulo, motivo, fuente_url, fuente_fecha, nivel_confianza, origen, orientativa, estado, aprobada_en)
  values (:'c1', :'nov', 'Repetida', 'motor', 'https://www.boe.es/x', '2026-12-01', 'media', 'motor', true, 'aprobada', now())
  on conflict (novedad_id, cliente_id) do nothing returning id;
insert into noticias (titulo, resumen, categoria, novedad_id, origen) values ('A','r','fiscal',:'nov','motor') on conflict (novedad_id) do nothing;
insert into noticias (titulo, resumen, categoria, novedad_id, origen) values ('B','r','fiscal',:'nov','motor') on conflict (novedad_id) do nothing returning id;

\echo '--- servidor (service_role): puede dar de alta usuarios y leer ajustes, pero no borrar el registro (t; luego 1 fallo)'
insert into auth.users values ('00000000-0000-0000-0000-00000000000d','cliente3@x');   -- lo crea Supabase Auth
set role service_role;
insert into usuarios (id, rol, cliente_id) values ('00000000-0000-0000-0000-00000000000d','cliente',:'c2');
select count(*) = 1 as ajustes_legibles from ajustes_motor;
\set ON_ERROR_STOP 0
delete from registro_accesos;
\set ON_ERROR_STOP 1
reset role;

-- ============================ Fase 7 ============================
set role authenticated;
set request.jwt.claims = '{"aal":"aal2"}';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\echo '--- fase 7: la asesora guarda declaraciones (2 publicadas para c1, 1 borrador, 1 de c2)'
insert into declaraciones (cliente_id, modelo, ejercicio, periodo, tipo_resultado, importe) values
  (:'c1','303',2025,'4T','compensar',450), (:'c1','100',2025,'0A','devolver',1500), (:'c2','200',2025,'0A','ingresar',4000);
insert into declaraciones (cliente_id, modelo, ejercicio, periodo, tipo_resultado, importe, estado) values (:'c1','130',2025,'4T','ingresar',700,'borrador');
\set ON_ERROR_STOP 0
\echo '--- fase 7: deben fallar 2: repetida e importe negativo'
insert into declaraciones (cliente_id, modelo, ejercicio, periodo, tipo_resultado, importe) values (:'c1','303',2025,'4T','ingresar',1);
insert into declaraciones (cliente_id, modelo, ejercicio, periodo, tipo_resultado, importe) values (:'c1','303',2025,'1T','ingresar',-5);
\set ON_ERROR_STOP 1
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
\echo '--- fase 7: cliente 1 ve solo sus 2 publicadas (100, 303)'
select modelo from declaraciones order by modelo;
\set ON_ERROR_STOP 0
\echo '--- fase 7: cliente 1 no puede subir declaraciones como asesora, ni a otro cliente, ni facturas (3 fallos); sí su 303 y un contrato'
insert into declaraciones (cliente_id, modelo, ejercicio, periodo, tipo_resultado, importe) values (:'c1','303',2026,'1T','cero',0);
insert into declaraciones (cliente_id, modelo, ejercicio, periodo, tipo_resultado, importe, origen) values (:'c2','303',2026,'1T','cero',0,'cliente');
insert into documentos (cliente_id, tipo, archivo_path) values (:'c1','factura_emitida','documentos/f.pdf');
\set ON_ERROR_STOP 1
insert into documentos (cliente_id, tipo, archivo_path) values (:'c1','contrato','documentos/c.pdf') returning tipo;
insert into declaraciones (cliente_id, modelo, ejercicio, periodo, tipo_resultado, importe, origen) values (:'c1','303',2026,'1T','ingresar',100,'cliente') returning origen;
\echo '--- fase 7: cliente 1 borra la suya (1) pero no las de la asesora (0)'
delete from declaraciones where modelo = '303' and ejercicio = 2026 returning modelo;
delete from declaraciones where modelo = '100' returning modelo;
reset role;
\echo '--- fase 7: cliente 1 lee las cuentas 6 y 7 de su periodo publicado, no las del balance ni las de un borrador (2; 0)'
insert into importaciones (id, cliente_id, origen, tipo, periodo_desde, periodo_hasta) values
  ('00000000-0000-0000-0000-0000000000e1', :'c1', 'excel', 'sumas_saldos', '2027-01-01', '2027-12-31'),
  ('00000000-0000-0000-0000-0000000000e2', :'c1', 'excel', 'sumas_saldos', '2028-01-01', '2028-12-31');
insert into saldos_cuentas (importacion_id, cliente_id, cuenta, descripcion, saldo) values
  ('00000000-0000-0000-0000-0000000000e1', :'c1', '7050001', 'Servicio', -100), ('00000000-0000-0000-0000-0000000000e1', :'c1', '6210001', 'Alquiler', 50),
  ('00000000-0000-0000-0000-0000000000e1', :'c1', '5720001', 'Banco', 900), ('00000000-0000-0000-0000-0000000000e2', :'c1', '7050001', 'Servicio', -80);
insert into estados_financieros (cliente_id, periodo, fecha_inicio, fecha_cierre, importacion_id, estado) values
  (:'c1', '2027', '2027-01-01', '2027-12-31', '00000000-0000-0000-0000-0000000000e1', 'publicada'),
  (:'c1', '2028', '2028-01-01', '2028-12-31', '00000000-0000-0000-0000-0000000000e2', 'borrador');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) as cuentas_publicadas from saldos_cuentas where importacion_id = '00000000-0000-0000-0000-0000000000e1';
select count(*) as cuentas_borrador from saldos_cuentas where importacion_id = '00000000-0000-0000-0000-0000000000e2';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
\echo '--- fase 7: cliente 2 no ve las cuentas de cliente 1 (0)'
select count(*) as cuentas_ajenas from saldos_cuentas;
reset role;
\echo '--- fase 7: libro mayor mes a mes (asesora guarda 2027 publicado y 2028 borrador; uno de c2)'
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into mayor_mensual (cliente_id, ejercicio, mes, cuenta, nombre, debe, haber, estado) values
  (:'c1', 2027, 1, '7050001', 'Servicio', 0, 1000, 'publicada'), (:'c1', 2027, 1, '6210001', 'Alquiler', 500, 0, 'publicada'),
  (:'c1', 2028, 1, '7050001', 'Servicio', 0, 900, 'borrador'), (:'c2', 2027, 1, '7050001', 'Servicio', 0, 50, 'publicada');
\set ON_ERROR_STOP 0
\echo '--- fase 7: deben fallar 2: una cuenta del balance (430) y un mes 13'
insert into mayor_mensual (cliente_id, ejercicio, mes, cuenta, debe, haber) values (:'c1', 2027, 1, '4300001', 10, 0);
insert into mayor_mensual (cliente_id, ejercicio, mes, cuenta, debe, haber) values (:'c1', 2027, 13, '7050001', 0, 10);
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
\echo '--- fase 7: cliente 1 no puede escribir en su mayor (falla 1)'
insert into mayor_mensual (cliente_id, ejercicio, mes, cuenta, debe, haber, estado) values (:'c1', 2027, 2, '7050001', 0, 99999, 'publicada');
\set ON_ERROR_STOP 1
\echo '--- fase 7: cliente 1 ve solo sus 2 filas publicadas'
select ejercicio, cuenta from mayor_mensual order by cuenta;
\echo '--- fase 7: cliente 1 no puede cambiar ni borrar (0; 0)'
update mayor_mensual set haber = 1 returning id;
delete from mayor_mensual returning id;
reset role;

-- ---------------------------------------------------------------------------
-- Fase 8: trámites (036, Seguridad Social…)
-- ---------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into tramites (cliente_id, tipo, titulo, resumen, fecha, visible_cliente, aviso) values
  (:'c1', '036', 'Modelo 036 · Alta de actividad', 'Alta de la actividad ficticia.', '2027-03-01', true, null),
  (:'c1', 'seguridad_social', 'Renovación de la tarifa plana', null, '2027-03-02', false, 'tarifa_plana:2027-03-31'),
  (:'c2', '036', 'Modelo 036 · Modificación censal', null, '2027-03-03', true, null);
\set ON_ERROR_STOP 0
\echo '--- fase 8: deben fallar 2: tipo desconocido y título vacío'
insert into tramites (cliente_id, tipo, titulo, fecha) values (:'c1', 'xyz', 'Algo', '2027-01-01');
insert into tramites (cliente_id, tipo, titulo, fecha) values (:'c1', 'otro', '', '2027-01-01');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
\echo '--- fase 8: el cliente 1 no puede crear trámites (falla 1)'
insert into tramites (cliente_id, tipo, titulo, fecha) values (:'c1', 'otro', 'Mío', '2027-01-01');
\set ON_ERROR_STOP 1
\echo '--- fase 8: cliente 1 ve solo su trámite visible (1 fila: Alta de actividad)'
select titulo from tramites order by fecha;
\echo '--- fase 8: cliente 1 no puede cambiar ni borrar (0; 0)'
update tramites set titulo = 'x' returning id;
delete from tramites returning id;
reset role;
