-- =============================================================================
-- Fase 4 · Programar el aviso diario de felicitaciones de cumpleaños.
-- Ejecutar SOLO cuando la función «felicitaciones» esté publicada en Supabase
-- (Edge Functions) y las claves de Brevo guardadas (ver docs/activar-portal.md).
-- Aunque esto se ejecute, no sale ningún correo mientras la plantilla no esté
-- aprobada y activada desde el CRM (Alertas → Felicitaciones).
-- =============================================================================

-- 1) Extensiones de Supabase para tareas programadas y llamadas web
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 2) Clave aleatoria que demuestra que la llamada viene de esta base de datos
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'clave_cron',
                           'Clave del aviso diario de felicitaciones')
where not exists (select 1 from vault.secrets where name = 'clave_cron');

-- 3) Todos los días a las 07:00 UTC (08:00 en invierno y 09:00 en verano en Valencia)
select cron.unschedule('felicitaciones') where exists (select 1 from cron.job where jobname = 'felicitaciones');
select cron.schedule('felicitaciones', '0 7 * * *', $$
  select net.http_post(
    url     := 'https://akljwhvuqfnafracwkbn.supabase.co/functions/v1/felicitaciones',
    headers := jsonb_build_object('Content-Type', 'application/json',
                 'x-clave-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'clave_cron')),
    body    := '{"modo":"diario"}'::jsonb,
    timeout_milliseconds := 30000)
$$);
