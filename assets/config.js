/*
 * Conexión de la web con la base de datos y el login.
 *
 * BACKEND decide dónde viven los datos:
 *   'supabase'   → como hasta ahora (Supabase). Los dos valores de abajo son PÚBLICOS por
 *                  diseño: la seguridad la ponen las reglas de la base de datos.
 *   'cloudflare' → base de datos D1 y login propio en Cloudflare (migración, fase M3).
 *
 * Mientras dura la migración, solo la dirección de pruebas de Cloudflare
 * (pruebas-portal-negociosconclaridad...) usa 'cloudflare'. El día del cambio se pone
 * 'cloudflare' para todas.
 * NUNCA pongas aquí la clave "service_role".
 */
window.NCC_CONFIG = {
  BACKEND: /^pruebas-/.test(location.hostname) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'cloudflare' : 'supabase',
  SUPABASE_URL: 'https://akljwhvuqfnafracwkbn.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_MvLDpGDLahxtQ7FFP9-J9A_p8AgadgE'
};
