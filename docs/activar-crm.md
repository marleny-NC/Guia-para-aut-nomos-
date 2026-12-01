# Cómo activar el CRM (Fase 2)

Tiempo estimado: 15 minutos. No hace falta saber programar: son copiar y pegar.

## 1. Crear la base de datos (Supabase)
1. En [supabase.com](https://supabase.com) → **New project** → nombre `negocios-con-claridad`, región **Central EU (Frankfurt)**.
2. Menú **SQL Editor → New query**: pega todo el contenido de [`db/esquema.sql`](../db/esquema.sql) y pulsa **Run**.
3. Otra **New query**: pega [`db/supabase-ajustes.sql`](../db/supabase-ajustes.sql) y pulsa **Run**.
4. **Authentication → Users → Add user**: tu email y una contraseña larga (marca *Auto confirm user*).
5. En el SQL Editor, ejecuta (cambiando el email):
   ```sql
   insert into usuarios (id, rol, nombre)
     select id, 'asesora', 'Negocios con Claridad' from auth.users where email = 'TU_EMAIL';
   ```
6. **Authentication → Providers → Email**: desactiva *Allow new users to sign up* (solo tú das de alta usuarios).
7. **Authentication → Multi-Factor**: comprueba que *TOTP* está activado.
8. **Settings → Legal**: firma el DPA (contrato de encargado del tratamiento, RGPD art. 28).

## 2. Conectar la web
Edita [`assets/config.js`](../assets/config.js) con la **Project URL** y la clave **anon public** (Settings → API Keys, clave *publishable*). La clave *service_role* no se pone nunca en la web.

## 3. Entrar
Abre `https://negociosconclaridad.netlify.app/crm/`. La primera vez te pedirá escanear un código QR con Google Authenticator o similar (doble factor). Después, cada entrada pide contraseña + código del móvil.

## 4. Importar el Excel
Menú **Importar Excel** → elige el archivo → revisa la vista previa y los avisos → **Importar**. Puedes repetirlo cuando actualices el Excel: los clientes con el mismo NIF se actualizan, no se duplican.

## Seguridad incluida
- Solo entra la asesora y solo con doble factor (la base de datos lo exige, no solo la pantalla).
- NIF, dirección, teléfono y notas se guardan cifrados.
- Cada alta, cambio o baja queda en el registro de accesos, que nadie puede borrar.
- La sesión se cierra a los 30 minutos sin actividad y al cerrar el navegador.

## Pruebas técnicas
- `node --test tests/*.test.js` → importación del Excel.
- `tests/db/ejecutar.sh` (con PostgreSQL local) → permisos: cada cliente solo ve lo suyo, borradores invisibles, registro inmutable, doble factor obligatorio.
