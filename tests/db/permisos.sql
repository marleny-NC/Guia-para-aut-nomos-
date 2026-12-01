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
insert into documentos (cliente_id, tipo, archivo_path) values (:'c1','factura_emitida','documentos/x.pdf');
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
