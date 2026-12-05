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

## M3 · Base de datos D1 y acceso propio (hecho en código)

- **Base de datos**: D1 `ncc-plataforma` (UE). Esquema en `db/d1/0001_esquema.sql`, ya aplicado en Cloudflare.
- **Servidor** (`worker/api/`): acceso con correo + contraseña y doble factor (código de 6 cifras), datos con las mismas reglas que tenía Supabase (cada cliente ve solo lo suyo), archivos guardados en D1 por trozos de 1 MB (aviso a los 400 MB), enlaces de invitación y recuperación, registro de accesos que no se puede borrar.
- **Cifrado**: NIF, dirección, teléfono y notas se guardan cifrados con la clave secreta `DATA_KEY` (está en Cloudflare, no en el repositorio).
- **Web**: `assets/vendor/ncc-cloudflare.js` imita la librería de Supabase para que el CRM y el portal no cambien. Solo se activa en la dirección de pruebas (`pruebas-…workers.dev`) o en local; la web de clientes sigue con Supabase hasta M6.
- **Pruebas**: `node --test tests/*.test.js tests/*.test.mjs` y la prueba completa contra `npx wrangler dev`.
- **Pendiente para M4**: copiar los datos de Supabase (los clientes recibirán un enlace para poner contraseña nueva) y guardar una copia de seguridad de `DATA_KEY`.

## M5 · Motor de noticias y felicitaciones en Cloudflare

- Código: `worker/motor/reglas.js` (lectura de fuentes y clasificación por reglas, sin IA),
  `worker/motor/motor.js` (la vuelta del día, **por pasos**) y `worker/motor/felicitaciones.js`.
- Programación: Cron de Cloudflare `*/5 7-9 * * *` (UTC) en `wrangler.jsonc`. El código solo actúa
  entre las 9:00 y las 10:59 de Valencia, así funciona igual en horario de verano y de invierno.
  La primera llamada del día envía las felicitaciones; cada llamada hace un paso del motor
  (un día del BOE, la Agencia Tributaria, la BDNS, el BOJA si hay clientes en Andalucía,
  y luego tandas de 60 novedades) hasta cerrar la vuelta. Motivo: el plan gratuito de Workers
  da solo 10 ms de cálculo por llamada.
- «Buscar novedades ahora» (CRM) llama a `/api/fn/motor-noticias` paso a paso hasta acabar.
- Correo: necesita los secretos `BREVO_API_KEY` y `REMITENTE_EMAIL` en el Worker (panel de
  Cloudflare → Workers → portal-negociosconclaridad → Settings → Variables and Secrets).
  Sin ellos las felicitaciones no se envían (no da error) y los enlaces de acceso se copian a mano.
- Las funciones de Supabase (`supabase/functions/motor-noticias` y `felicitaciones`) quedan
  como estaban hasta apagar Supabase. Nunca llegaron a programarse allí (faltaba
  fase4-programar-felicitaciones.sql y fase6-programar-noticias.sql), así que no hay envíos dobles.
