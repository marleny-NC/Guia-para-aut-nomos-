/*
 * Conexión con Supabase (base de datos y login).
 * Estos dos valores son PÚBLICOS por diseño: la seguridad la ponen las reglas
 * de la base de datos (cada usuario solo ve lo suyo), no el secreto de esta clave.
 * NUNCA pongas aquí la clave "service_role".
 */
window.NCC_CONFIG = {
  SUPABASE_URL: 'https://akljwhvuqfnafracwkbn.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_MvLDpGDLahxtQ7FFP9-J9A_p8AgadgE'
};
