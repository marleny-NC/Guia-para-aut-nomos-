# Cómo activar el CRM (Fases 2 y 3)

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
Abre `https://portal-negociosconclaridad.netlify.app/crm/`. La primera vez te pedirá escanear un código QR con Google Authenticator o similar (doble factor). Después, cada entrada pide contraseña + código del móvil.

## 4. Importar el Excel
Menú **Importar Excel** → elige el archivo → revisa la vista previa y los avisos → **Importar**. Puedes repetirlo cuando actualices el Excel: los clientes con el mismo NIF se actualizan, no se duplican.

## 5. Activar la Fase 3 (ratios y alertas)

1. En Supabase → **SQL Editor** → **New query**, pega el contenido de `db/fase3.sql` y pulsa **Run**. Se puede ejecutar dos veces sin problema.
2. Sube a Netlify el ZIP nuevo (`crm-negociosconclaridad.zip`) igual que la primera vez.
3. En la ficha de un cliente, pestaña **Finanzas**: indica las fechas del periodo y elige el listado de **sumas y saldos** exportado de Shine (Excel o CSV).
   - Si el balance no cuadra, no se calcula nada ni se guarda nada.
   - Lo guardado queda en **borrador**; el cliente solo lo verá cuando pulses «Aprobar para el cliente» (y cuando exista su portal, Fase 4).
4. Menú **Alertas**: obligaciones que vencen en 30 días, fin de tarifa plana (90 días), certificados (60 días), tareas vencidas y cumpleaños.

Fuentes de las fórmulas: PGC (RD 1514/2007) y PGC de PYMES (RD 1515/2007) para clasificar las cuentas; Banco de España (Central de Balances) para las definiciones de ratios; Ley 3/2004 (plazo máximo de pago de 60 días) para los semáforos de cobro y pago; art. 363.1.e de la Ley de Sociedades de Capital para el aviso de causa de disolución. El resto de umbrales de los semáforos son orientativos del despacho.

## Seguridad incluida
- Solo entra la asesora y solo con doble factor (la base de datos lo exige, no solo la pantalla).
- NIF, dirección, teléfono y notas se guardan cifrados.
- Cada alta, cambio o baja queda en el registro de accesos, que nadie puede borrar.
- La sesión se cierra a los 30 minutos sin actividad y al cerrar el navegador.

## Pruebas técnicas
- `node --test tests/*.test.js` → importación del Excel.
- `tests/db/ejecutar.sh` (con PostgreSQL local) → permisos: cada cliente solo ve lo suyo, borradores invisibles, registro inmutable, doble factor obligatorio.

## 6. Activar la Fase 4 (portal del cliente)

Sigue `docs/activar-portal.md`: base de datos, direcciones permitidas, funciones del servidor, asistente de IA, correo con Brevo y felicitaciones.

## 7. Noticias y estrategias automáticas (Fase 6)

Sigue `docs/activar-motor.md`: base de datos, función `motor-noticias`, primera prueba y programación diaria.
