# Plataforma Negocios con Claridad · Arquitectura (Fase 1)

Documento completo (con diagrama, comparativa de opciones y RGPD):
https://claude.ai/artifact/My9EFf2tATzTTJBqTcCgEv

## Resumen

- **Una base de datos**: PostgreSQL en Supabase, región Frankfurt (UE). Esquema en [`db/esquema.sql`](../db/esquema.sql).
- **Servicio 1 · CRM + Portal**: CRM interno de la asesora, portal privado de cada cliente (usuario y contraseña propios), subida de documentos por el cliente, importación de Excel/CSV y de Shine (Cegid), ratios financieros y proyecciones.
- **Noticias**: tabla `noticias`, en borrador hasta aprobación; cada cliente ve solo las que le afectan.
- **Servicio 2 · Motor fiscal**: revisión diaria de BOE, AEAT, DGT, BDNS, boletines autonómicos (DOGV, BOCM, BOJA, BORM, DOGC) e Italia; cruza novedades con el perfil de cada cliente y crea propuestas **siempre en BORRADOR**. Reutiliza `assets/motor-fiscal.js` (PR #1).
- **Web y funciones**: Netlify (ya en uso). **Cobros**: Stripe (webhooks a `suscripciones`).

## Reglas que garantiza la base de datos

- Seguridad a nivel de fila: cada cliente solo lee sus datos; solo puede escribir en `documentos`.
- Un cliente nunca ve una propuesta que no esté `aprobada`, ni proyecciones o acciones de mejora no `publicada`s.
- NIF, dirección, teléfonos y notas cifrados campo a campo (pgcrypto); `registro_accesos` sin UPDATE/DELETE.

## Fases

1. Modelo de datos y arquitectura ← este documento
2. CRM interno + importación del Excel ← `crm/` (ver [activar-crm.md](activar-crm.md))
3. Ratios financieros desde balances importados
4. Portal del cliente con login
5. Conexión con Shine / Cegid (API OneConnect, si está disponible en España)
6. Motor fiscal con revisión diaria y bandeja de aprobación
