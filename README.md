# Plataforma Negocios con Claridad

CRM del despacho, portal del cliente, motor de noticias y felicitaciones.

**Este repositorio es la fuente única del código.** Todo cambio se guarda aquí primero.

## Dónde está cada cosa

| Carpeta | Qué es |
|---|---|
| `crm/`, `portal/`, `assets/` | La web: panel de la asesora (`/crm/`) y portal del cliente (`/portal/`). |
| `db/` | Estructura de la base de datos (`esquema.sql` y las fases 3 a 8). |
| `worker/` | Servidor de Cloudflare: IA gratuita del portal (`/api/asistente`, Workers AI) y subvenciones (`/api/subvenciones`, BDNS). |
| `supabase/functions/` | Funciones del servidor: alta de clientes, motor de noticias, felicitaciones. |
| `docs/` | Guías de activación, arquitectura y fuentes de los ratios. |
| `tests/` | Pruebas automáticas (`node --test tests/*.test.js tests/*.test.mjs`). |

## Migración en curso: de Supabase + Netlify a Cloudflare

Desde el 4-12-2026 el proyecto se traslada a **Cloudflare** (Workers con archivos estáticos, base de datos D1 y Cron Triggers), en planes gratuitos. Supabase y Netlify siguen funcionando hasta que la versión nueva esté probada y confirmada. El plan por fases está en [`docs/migracion-cloudflare.md`](docs/migracion-cloudflare.md).

`gu_a_aut_nomos_cv.html` es la guía para autónomos original, independiente de la plataforma.
