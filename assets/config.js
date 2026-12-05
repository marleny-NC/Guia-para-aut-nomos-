/*
 * Conexión de la web con la base de datos y el login.
 *
 * BACKEND decide dónde viven los datos:
 *   'supabase'   → como hasta ahora (Supabase). Los dos valores de abajo son PÚBLICOS por
 *                  diseño: la seguridad la ponen las reglas de la base de datos.
 *   'cloudflare' → base de datos D1 y login propio en Cloudflare (migración, fase M3).
 *
 * Desde el 5-12-2026 todas las direcciones (Cloudflare, dominio propio y local) usan
 * 'cloudflare'. Solo la web antigua de Netlify sigue leyendo Supabase hasta que se apague.
 * NUNCA pongas aquí la clave "service_role".
 */
window.NCC_CONFIG = {
  BACKEND: /\.netlify\.app$/.test(location.hostname) ? 'supabase' : 'cloudflare',
  SUPABASE_URL: 'https://akljwhvuqfnafracwkbn.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_MvLDpGDLahxtQ7FFP9-J9A_p8AgadgE'
};
