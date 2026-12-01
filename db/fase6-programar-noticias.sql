-- =============================================================================
-- Fase 6 · Programar el motor de noticias (dos veces al día).
-- Ejecutar SOLO cuando la función «motor-noticias» esté publicada en Supabase
-- (ver docs/activar-motor.md). Usa la misma clave secreta que las felicitaciones.
-- =============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'clave_cron',
                           'Clave de las tareas programadas')
where not exists (select 1 from vault.secrets where name = 'clave_cron');

-- 07:30 y 13:30 UTC (08:30 y 14:30 en invierno en Valencia; una hora más en verano).
-- El BOE sale a primera hora; la segunda vuelta recoge lo que Hacienda publica durante el día.
select cron.unschedule('motor-noticias') where exists (select 1 from cron.job where jobname = 'motor-noticias');
select cron.schedule('motor-noticias', '30 7,13 * * *', $$
  select net.http_post(
    url     := 'https://akljwhvuqfnafracwkbn.supabase.co/functions/v1/motor-noticias',
    headers := jsonb_build_object('Content-Type', 'application/json',
                 'x-clave-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'clave_cron')),
    body    := '{"modo":"programado"}'::jsonb,
    timeout_milliseconds := 120000)
$$);
