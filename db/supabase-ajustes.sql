-- =============================================================================
-- Ajustes propios de Supabase. Ejecutar UNA vez, después de db/esquema.sql,
-- en el editor SQL del proyecto (Supabase → SQL Editor → New query → Run).
-- =============================================================================

-- 1) Clave de cifrado de datos sensibles, generada al azar y guardada en Vault.
--    No hace falta copiarla en ningún sitio: Supabase la guarda cifrada y la
--    incluye en sus copias de seguridad.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'clave_datos',
                           'Clave de cifrado de NIF, direcciones, teléfonos y notas');

-- 2) Permisos de los usuarios con sesión (las reglas por fila deciden QUÉ filas ven).
--    Algunos proyectos nuevos de Supabase no los conceden por defecto.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

--    El servidor (funciones alta-cliente, motor-noticias, felicitaciones…) usa el rol
--    service_role. Algunos proyectos nuevos de Supabase no le dan permisos sobre las
--    tablas propias y falla con «permission denied». Se lo damos, también para las
--    tablas que se creen más adelante.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
revoke update, delete, truncate on registro_accesos from service_role;   -- el registro no se toca

--    Los visitantes sin sesión (rol anon) no pueden tocar nada.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
revoke execute on function clave_datos() from authenticated;

-- 3) El registro de accesos no se puede modificar ni borrar.
revoke update, delete, truncate on registro_accesos from authenticated, service_role;

-- 4) Carpeta privada de documentos: documentos/<id del cliente>/<archivo>
insert into storage.buckets (id, name, public, file_size_limit)
values ('documentos', 'documentos', false, 20971520)   -- 20 MB por archivo
on conflict (id) do nothing;

create policy "documentos: asesora todo" on storage.objects for all to authenticated
  using (bucket_id = 'documentos' and public.es_asesora())
  with check (bucket_id = 'documentos' and public.es_asesora());

create policy "documentos: cliente lee lo suyo" on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = public.mi_cliente()::text);

create policy "documentos: cliente sube a su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = public.mi_cliente()::text);

-- 5) Tu usuario de asesora. Primero créalo en Authentication → Users → Add user
--    (con tu email y una contraseña larga) y después ejecuta, cambiando el email:
-- insert into usuarios (id, rol, nombre)
--   select id, 'asesora', 'Negocios con Claridad' from auth.users where email = 'TU_EMAIL_AQUI';
