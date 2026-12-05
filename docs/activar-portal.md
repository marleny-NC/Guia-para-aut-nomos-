# Activar la Fase 4: portal del cliente, asistente y felicitaciones

Guía paso a paso. Cada paso dice para qué sirve. Puedes hacerlos en días distintos: el portal funciona desde el paso 3 y el asistente y los correos se van encendiendo después.

## 1. Base de datos (5 minutos)

Supabase → **SQL Editor** → New query → pega el contenido de `db/fase4.sql` → **Run**.

Crea lo que el portal necesita: las preguntas al asistente, la plantilla de cumpleaños (desactivada) y el registro de correos. Se puede ejecutar dos veces sin romper nada.

## 2. Direcciones permitidas (2 minutos)

Supabase → **Authentication → URL Configuration**:

- **Site URL**: `https://portal-negociosconclaridad.netlify.app/portal/`
- **Redirect URLs** → Add URL: `https://portal-negociosconclaridad.netlify.app/portal/`

Sirve para que los enlaces de invitación y de «he olvidado mi contraseña» lleven al portal y no a otra web. Si más adelante usas un dominio propio, añade también esa dirección.

Supabase → **Authentication → Providers → Email** → *Email OTP Expiration*: `86400` (24 horas). Así el cliente tiene un día entero para abrir su enlace.

## 3. Subir la web (2 minutos)

Sube a Netlify Drop el ZIP nuevo (`crm-negociosconclaridad.zip`), como en las fases anteriores. Desde ese momento existe `/portal/`.

## 4. Funciones del servidor (15 minutos)

Las funciones son pequeños programas que se ejecutan en Supabase, no en el navegador. Hacen lo que la web no puede hacer con seguridad: crear usuarios, hablar con la IA y enviar correos.

Supabase → **Edge Functions → Deploy a new function → Via Editor**. Repite para cada una, con el nombre exacto y pegando el archivo entero (los tienes también en la carpeta `crm/funciones/` de los archivos del proyecto):

| Nombre | Archivo | «Verify JWT» |
|---|---|---|
| `alta-cliente` | `supabase/functions/alta-cliente/index.ts` | activado (por defecto) |
| `asistente` | `supabase/functions/asistente/index.ts` | activado (por defecto) |
| `felicitaciones` | `supabase/functions/felicitaciones/index.ts` | **desactivado**: la protege su propia clave |

No hace falta copiar ninguna clave de Supabase: las funciones reciben solas las que necesitan.

Con `alta-cliente` publicada ya puedes dar acceso: en el CRM, abre la ficha del cliente → pestaña **Portal** → **Dar acceso**. Te aparece un enlace para enviárselo por correo o WhatsApp. El cliente lo abre, elige su contraseña y entra.

## 5. Asistente de IA (10 minutos)

El asistente ya aparece en el portal. Hasta que guardes la clave, al cliente le sale un aviso de que todavía no está activado.

1. Entra en https://console.anthropic.com, crea la cuenta del despacho y añade un método de pago.
2. En **Billing**, compra 5 $ de saldo y **deja desactivada la recarga automática** (auto-reload). Así nunca te cobran más: cuando se acaba el saldo, el asistente deja de responder y ya está. En **Limits**, si quieres, pon también un límite de gasto mensual de 1 $.
3. En **API Keys** → Create Key. Copia la clave (empieza por `sk-ant-`).
4. Supabase → **Edge Functions → Secrets** → Add new secret: nombre `ANTHROPIC_API_KEY`, valor la clave. **No la pegues en el chat ni en la web.**

**Topes para que la factura no se dispare.** Cada cliente tiene **20 preguntas al mes**, solo para él: ninguno gasta las de otro. Entre todos los clientes hay además un máximo de 300 preguntas al mes, para que los 5 $ duren alrededor de un año. Al llegar al tope, el asistente avisa al cliente y no responde hasta el día 1.

Cada pregunta cuesta en torno a una décima de céntimo, aunque es una estimación. Con 13 clientes que usaran todas sus preguntas (260 al mes), el gasto rondaría los 0,35 $ al mes. El gasto real lo ves en la consola de Anthropic.

Para cambiar los topes, añade en Secrets `ASISTENTE_LIMITE_MENSUAL`, `ASISTENTE_LIMITE_TOTAL` o, si quieres un tope diario, `ASISTENTE_LIMITE_DIARIO`.

Todas las preguntas y respuestas se ven en la pestaña Portal de cada cliente. Si no guardas la clave, el asistente queda desactivado y no cuesta nada.

**RGPD.** La IA solo recibe las cifras ya aprobadas y los datos generales del cliente (forma jurídica, municipio, actividad). No recibe su NIF, su dirección, su teléfono ni tus notas privadas. Anthropic actúa como encargado del tratamiento. Añádelo a tu registro de actividades y a tu política de privacidad, indicando que hay una transferencia internacional a EE. UU. Antes, revisa en su web el acuerdo de tratamiento de datos (DPA) vigente. Por defecto, Anthropic no usa los datos que llegan por la API para entrenar sus modelos. Compruébalo en sus condiciones actuales.

## 6. Correo con Brevo (20 minutos más la espera de la verificación)

Brevo es un servicio europeo que envía los correos automáticos en tu nombre (felicitaciones, invitaciones al portal y «he olvidado mi contraseña») sin que acaben en spam.

1. Crea la cuenta en https://www.brevo.com. El plan gratuito permite 300 correos al día.
2. **Senders, Domains & Dedicated IPs → Domains → Add a domain**: `negociosconclaridad.com`. Brevo te da unos registros DNS: pégalos en el panel de tu dominio (donde lo compraste) y pulsa *Verify*. Puede tardar unas horas.
3. **SMTP & API → API Keys → Generate a new API key**. Guárdala en Supabase → Edge Functions → Secrets como `BREVO_API_KEY`.
4. En los mismos Secrets añade `REMITENTE_EMAIL` con la dirección que enviará los correos (de tu dominio, p. ej. `hola@negociosconclaridad.com`) y, si quieres, `REMITENTE_NOMBRE` (por defecto «Negocios con Claridad»).
5. Para que Supabase también use Brevo en los correos de contraseña: Supabase → **Authentication → Emails → SMTP Settings** → Enable custom SMTP. Host `smtp-relay.brevo.com`, puerto `587`, usuario y contraseña los de **SMTP & API → SMTP** en Brevo, y el mismo remitente.

Con Brevo listo, la casilla «Enviárselo por correo» de la pestaña Portal envía la invitación directamente.

## 7. Felicitaciones de cumpleaños (5 minutos)

1. Supabase → SQL Editor → ejecuta `db/fase4-programar-felicitaciones.sql`. Programa un aviso diario a las 8:00 (9:00 en verano).
2. CRM → **Alertas** → *Felicitaciones de cumpleaños*: revisa el texto, pulsa **Enviarme una prueba** y, si te gusta, **Aprobar y activar**.

No sale ningún correo hasta que lo apruebes. Si cambias el texto, vuelve a quedar en pausa hasta que lo apruebes otra vez. Solo se felicita a clientes activos con fecha de nacimiento y email. En la pestaña Portal de cada uno puedes poner cómo saludarle («María José») o desactivar su felicitación.

## Qué ve el cliente

- **Inicio**: ventas, resultado, margen y tesorería del último periodo aprobado, próximos impuestos, aviso del certificado digital y lo último que le has publicado.
- **Mis números**: los 45 indicadores con semáforo, una explicación sencilla, la fórmula y la fuente. Solo los periodos que hayas aprobado.
- **Fiscalidad**: su estrategia fiscal (las propuestas que apruebes en la pestaña «Fiscalidad» de su ficha) y las noticias que le afectan según su forma jurídica, su comunidad y su CNAE, con filtro por tema. Siempre con fuente oficial y fecha.
- **Documentos**: puede enviarte facturas, extractos y nóminas. Tú los ves en la pestaña Portal y los marcas como revisados.
- **Asistente**: hasta 20 preguntas al mes sobre sus propios números («¿cómo voy?», «¿y si vendo un 10 % más?»).
- **Mi cuenta**: cambiar la contraseña y activar el doble factor (recomendado, no obligatorio).

## Seguridad

- Cada cliente solo puede leer sus propios datos y solo lo aprobado. Lo impide la base de datos, no la web.
- La sesión se cierra al cerrar el navegador o tras 30 minutos sin actividad.
- Cada entrada, consulta y subida de documento queda en el registro de accesos.
- Pausar un acceso no borra nada y se puede deshacer.

## Pruebas técnicas

- `node --experimental-strip-types --test tests/*.test.js tests/*.test.mjs`: lógica de ratios, importador, funciones (fechas, nombres, correos, datos que recibe la IA).
- La Fase 6 tiene su propia guía: `docs/activar-motor.md`.
- `tests/db/ejecutar.sh`: permisos de la Fase 4. El cliente no puede escribir respuestas falsas del asistente ni ver plantillas, correos o accesos de otros. Una plantilla modificada se desactiva sola.

## Portal en inglés (botón EN / ES)

- Arriba a la derecha del portal (y en la pantalla de acceso) hay un botón **EN**. Al pulsarlo, el portal se ve en inglés; con **ES** vuelve al español. Cada navegador recuerda la elección. También se puede enviar el enlace con `?lang=en` al final para que se abra directamente en inglés.
- Se traduce todo lo que escribe el portal: menús, botones, ayudas, avisos, el análisis de los números (ratios, recomendaciones, ventas y gastos) y de los impuestos (trimestres, modelos, resultados e ideas para pagar menos).
- No se traduce lo que es contenido: noticias y textos oficiales (BOE, Agencia Tributaria), notas que escribes tú, estrategias que redactas, nombres de productos, cuentas y archivos. Esos siguen en español, y el portal avisa de que los textos oficiales están en español.
- La traducción de los textos de la web es un diccionario fijo (`assets/marca/idioma.js`, y `assets/crm/idioma-crm.js` para el CRM): no sale ningún dato del navegador. Las noticias, estrategias, subvenciones y notas para el cliente se traducen con la IA gratuita de Cloudflare (`/api/traducir`, con aviso «Automatic translation»); cada texto se traduce una sola vez y se guarda en la tabla `traducciones` de D1 (`db/d1/0002_traducciones.sql`).
- Los importes salen en formato inglés (€1,250.50) y los trimestres como Q1…Q4.
