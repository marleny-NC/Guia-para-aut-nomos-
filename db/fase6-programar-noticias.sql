-- =============================================================================
-- Fase 6 · Programar el motor de noticias (una vez al día).
-- Ejecutar SOLO cuando la función «motor-noticias» esté publicada en Supabase
-- (ver docs/activar-motor.md). Usa la misma clave secreta que las felicitaciones.
-- =============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'clave_cron',
                           'Clave de las tareas programadas')
where not exists (select 1 from vault.secrets where name = 'clave_cron');

-- 08:00 UTC: 9:00 en invierno y 10:00 en verano en Valencia, con el BOE del día ya publicado.
-- Lo que Hacienda publique después se recoge al día siguiente.
select cron.unschedule('motor-noticias') where exists (select 1 from cron.job where jobname = 'motor-noticias');
select cron.schedule('motor-noticias', '0 8 * * *', $$
  select net.http_post(
    url     := 'https://akljwhvuqfnafracwkbn.supabase.co/functions/v1/motor-noticias',
    headers := jsonb_build_object('Content-Type', 'application/json',
                 'x-clave-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'clave_cron')),
    body    := '{"modo":"programado"}'::jsonb,
    timeout_milliseconds := 120000)
$$);
