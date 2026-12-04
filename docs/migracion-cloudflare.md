# Migración a GitHub + Cloudflare

Decidido el 4-12-2026: el código vive en GitHub y todo lo demás en Cloudflare, sin Supabase ni Netlify y sin costes adicionales (planes gratuitos).

| Hoy | En Cloudflare |
|---|---|
| Netlify (web estática) | Worker con archivos estáticos, desplegado desde GitHub |
| Postgres de Supabase | D1 |
| Login de Supabase | Login propio en el Worker (sesiones y contraseñas cifradas) |
| Reglas RLS | Comprobaciones de permisos en el Worker |
| Storage de Supabase | Documentos dentro de D1, comprimidos al subir (aviso al llegar a 400 MB para pasar a R2) |
| Edge Functions | Rutas del Worker |
| pg_cron | Cron Triggers (noticias 9:00 y felicitaciones, hora de Madrid) |
| Secrets de Supabase | Secrets del Worker: `BREVO_API_KEY`, `REMITENTE_EMAIL`, `PORTAL_URL` |

Medido el 4-12-2026: base de datos 13 MB y ningún archivo en Storage.

## Fases

1. **M1.** Todo el código en GitHub. Hecho (PR #3).
2. **M2.** La web servida desde Cloudflare (`*.workers.dev`), todavía contra Supabase.
3. **M3.** D1, login, permisos y documentos en Cloudflare; la web pasa a hablar con el Worker.
4. **M4.** Copia de los datos existentes desde Supabase.
5. **M5.** Motor de noticias y felicitaciones con Cron Triggers y Brevo.
6. **M6.** Pruebas lado a lado; tras la confirmación de Marleny, se apagan Supabase y Netlify.

Cada fase necesita su confirmación antes de empezar.

## Reglas

- El DNS de negociosconclaridad.com está en el Cloudflare de la agencia Lienzzo: no se toca. Para dominio propio, la opción es negociosconclaridad.es.
- Nunca se suben datos reales de clientes al repositorio.

## Fase M2: la web en Cloudflare

- `wrangler.jsonc` publica la carpeta raíz como archivos estáticos en el Worker `portal-negociosconclaridad`.
- `.assetsignore` deja fuera de la web todo lo que no es web (`db/`, `docs/`, `supabase/`, `tests/`, etc.).
- `_redirects` manda `/` a `/crm/`; `_headers` mantiene las cabeceras de seguridad que tenía Netlify.
- Dirección: https://portal-negociosconclaridad.negociosconclaridad.workers.dev
- Despliegue automático: Workers Builds conectado a este repositorio (rama `main`), comando de despliegue `npx wrangler deploy`.
- En esta fase la web sigue usando Supabase (`assets/config.js`).
