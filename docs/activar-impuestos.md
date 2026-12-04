# Activar «Mis impuestos» y los documentos de empresa (Fase 7)

## 1. Base de datos (1 minuto)

Ve a Supabase → **SQL Editor** → New query. Pega el contenido de `db/fase7.sql` y pulsa **Run**. Se puede ejecutar dos veces sin que pase nada.

## 2. Subir la web (2 minutos)

Sube el ZIP nuevo (`crm-negociosconclaridad.zip`) a Netlify con «Drop new files».

## Cómo se usa

**En el CRM**, en la ficha del cliente, pestaña **Impuestos**:

1. Pulsa **+ Añadir declaración**.
2. Elige el modelo, el ejercicio y el periodo.
3. Escribe el resultado (a ingresar, a devolver, a compensar o sin importe) y su importe en positivo.
4. Si quieres, añade la base, la cuota, el PDF y un comentario para el cliente.

Por defecto se publica en su portal. Si la guardas como borrador, el cliente no la ve hasta que pulses **Publicar**.

**El cliente también puede subir sus declaraciones** desde «Mis impuestos» → **+ Subir una declaración**. Debe adjuntar el PDF. Esas declaraciones aparecen en el CRM con la etiqueta «subida por el cliente». El cliente solo puede borrar las que ha subido él; las tuyas no.

**El análisis con IA** es opcional. En «Mis impuestos», el botón **Pedir al asistente que analice mis impuestos** abre el asistente con esa pregunta. Gasta una de sus 20 preguntas del mes, y el asistente ya recibe todas sus declaraciones publicadas.

Modelos incluidos: 303, 390, 130, 131, 100, 200, 202, 111, 115, 123, 190, 180, 347, 349 y 036 (censal, sin importe), además de «otro».

**En el portal**, el cliente ve **Mis impuestos**:

- **Totales del año por impuesto:** IVA, IRPF y Sociedades. Las retenciones (111, 115) aparecen aparte, porque las ingresa por cuenta de otros.
- **Comparación con el año anterior:** solo cuenta las declaraciones que existen en los dos años.
- **Sus declaraciones:** con el PDF para descargar.
- **Ideas para pagar menos:** orientativas, cada una con el motivo y el artículo del BOE.
- **Novedades del motor de noticias** que tocan sus impuestos.

Las ideas salen por reglas, sin IA y sin coste:

| Idea | Cuándo aparece | Artículo |
|---|---|---|
| Pedir la devolución del IVA | 303 del 4T a compensar | Ley 37/1992 del IVA, art. 115 |
| Registro de devolución mensual | 3 o más 303 a compensar | Ley del IVA, art. 116 |
| Adelantas IRPF de más | La Renta devuelve al menos el 30 % de lo pagado en el 130 | Reglamento del IRPF, art. 109.1 |
| Planes de pensiones y gastos deducibles | La última Renta salió a pagar | Ley 35/2006 del IRPF, arts. 30.2, 51 y 52 |
| Reservas de capitalización y nivelación, amortización | Sociedades salió a pagar (SL) | Ley 27/2014 del Impuesto sobre Sociedades, arts. 25, 103 y 105 |
| Revisar los pagos fraccionados | Sociedades devuelve al menos el 30 % de lo pagado en el 202 | Ley del Impuesto sobre Sociedades, art. 40 |
| Planificar antes del cierre | Los impuestos suben un 20 % o más | — |

Ninguna idea da cifras de ahorro: esas las calculas tú. Todas llevan el aviso de que hay que reunirse contigo antes de aplicarlas.

**Documentos:** el cliente ya no sube facturas, porque las tiene en su Drive. Ahora solo sube documentos de empresa: alta censal, escrituras, certificados, contratos y licencias. Los que ya había subido se conservan.

Los archivos se guardan en una carpeta privada de Supabase, en su servidor de Frankfurt. Supabase los guarda cifrados. Cada cliente solo ve su carpeta, y las descargas usan enlaces que caducan en un minuto.

## Ventas por producto y gastos por partida

En **Mis números** (portal) y en **Finanzas** (CRM), debajo de los resúmenes, aparecen dos gráficas con lo importado de sumas y saldos:

- **Ventas por producto o servicio:** una barra por cada subcuenta del 70 (705.1, 705.2…), con su nombre, su importe, su peso sobre el total y la variación frente al periodo anterior.
  - Si los costes están desglosados con el mismo número en el 60 (por ejemplo, 607.3 para 705.3) y las dos descripciones comparten una palabra, se muestra también el **margen** de ese producto.
  - Si no se cumplen esas dos condiciones, no se inventa ningún margen.
- **Tus gastos más altos:** cada partida del PGC (alquileres, suministros, sueldos…) en euros y en % de las ventas, con el detalle de sus subcuentas. Se marcan las que ganan peso frente al periodo anterior.
  - Las compras se muestran netas: se restan los rappels y se suma la variación de existencias.
  - No incluye el impuesto sobre beneficios.

Debajo de las gráficas salen las ideas **Para vender más** y **Para gastar menos**, con acciones concretas. El cliente solo puede leer las cuentas de los grupos 6 y 7 de sus periodos publicados, nunca el balance cuenta a cuenta.

## Ingresos y gastos mes a mes (libro mayor)

1. En Shine o en DELSOL, exporta a Excel el **libro mayor** del año: un archivo con el grupo 7 (ingresos) y otro con el grupo 6 (gastos). También vale todo junto.
2. En el CRM: ficha del cliente → **Finanzas** → «Ingresos y gastos mes a mes». Elige los archivos (puedes seleccionar varios a la vez).
3. Verás una vista previa con las gráficas de ventas y gastos por mes, la tabla y unas frases (mejor y peor mes, meses flojos, meses con pérdidas y comparación con el año anterior en los mismos meses).
4. Pulsa **Guardar como borrador** y luego **Aprobar para el cliente**. El cliente lo verá en «Mis números».

Cómo se cuenta:

- **Ventas** = grupo 70 (haber − debe), con las devoluciones, descuentos y rappels (706, 708, 709) ya restados.
- **Otros ingresos** = el resto del grupo 7, clasificado según el Plan General de Contabilidad: 71 variación de existencias, 73 trabajos para la empresa, 74 subvenciones, 75 otros ingresos de gestión (alquileres, comisiones…), 76 financieros, 77 beneficios del inmovilizado y excepcionales, 79 excesos de provisiones. Cualquier otra cuenta 7 entra como «otros ingresos», nunca se pierde.
- **Gastos** = grupo 6 (debe − haber) sin el impuesto sobre beneficios (630, 633, 638), que va aparte.
- El asiento de **regularización o cierre del 31 de diciembre** no se cuenta (deja las cuentas a cero y falsearía diciembre). Las regularizaciones de otras fechas sí se cuentan.
- Si vuelves a subir un archivo, se sustituyen solo esas cuentas de ese año: puedes subir primero ingresos y luego gastos.

Protección de datos: los conceptos, documentos y contrapartidas (nombres de clientes y proveedores) se leen en tu navegador y **no se guardan**. Solo se guarda el total de cada cuenta por mes.

Comprobado con libros mayores reales de Shine y DELSOL: los totales leídos coinciden al céntimo con las filas «Total ejercicio» y «Total de cuenta» de cada archivo.

## Trámites hechos (036, Seguridad Social) y «Ya está hecho» en Alertas

**Activarlo (una vez):** pega `db/fase8.sql` en Supabase → SQL Editor → Run y sube el ZIP nuevo a Netlify.

**036 y otros trámites.** Ficha del cliente → «Impuestos y fiscalidad» → «Trámites hechos» → **+ Añadir trámite**. Elige el PDF del 036:

- Leo la fecha de presentación y las casillas marcadas con «X».
- Escribo un resumen corto, por ejemplo «Alta de la actividad Personal docente enseñanzas diversas (epígrafe IAE 826) desde el 30/11/2026» o «Alta en retenciones a profesionales (modelo 111) desde el 26/02/2026».
- Si ves que falta algo, corrígelo. Las causas que no detallo (IVA, IRPF, domicilio…) aparecen con su nombre; el detalle está en el PDF.
- Debajo te propongo actualizar la ficha: añadir la actividad, dar de baja la que se cierra o añadir el modelo a sus modelos habituales. Solo se hace lo que dejes marcado.
- Lo que marques como visible, el cliente lo ve y lo descarga en «Mis impuestos» → «Trámites hechos por tu asesora».

**«Ya está hecho» en Alertas.**

- **Tarifa plana:** apunta la fecha y, si se ha renovado, la nueva fecha de fin, que viene propuesta con 12 meses más. Puedes adjuntar la resolución de la Seguridad Social. El aviso desaparece y queda como trámite del cliente.
- **Certificado digital:** pon la nueva fecha de caducidad.
- **Obligación fiscal:** queda presentada, con el justificante si lo adjuntas.
- **Tarea:** queda hecha, y el documento, si lo adjuntas, queda como trámite.

Al escribir el título de un trámite te propongo los habituales según el tipo. En Seguridad Social: renovación de la tarifa plana, cambio de cuenta bancaria de domiciliación, alta de otra actividad (CNAE) en el RETA, cambio de base de cotización, cambio de domicilio, alta o baja en el RETA. También puedes escribir cualquier otro.

La renovación de la tarifa plana no es un 036. Se pide a la Seguridad Social (art. 38 ter de la Ley 20/2007 del Trabajo Autónomo), por eso se guarda como «Seguridad Social».

## Subir carpetas (sin rellenar nada) y vista por trimestres

**Activarlo:** vuelve a ejecutar `db/fase8.sql`, porque se ha ampliado. Se puede ejecutar aunque ya lo hicieras. Sube el ZIP nuevo. Para que salga el correo al cliente, vuelve a publicar la función `alta-cliente` (Supabase → Edge Functions) con el archivo nuevo. Hasta que Brevo esté listo, todo se guarda igual y el CRM te avisa de que el correo no se ha enviado.

**Un cliente:** ficha → «Impuestos y fiscalidad» → arrastra la carpeta del año o del trimestre (por ejemplo «IMPUESTOS 2026» o «2 T 2026»). Para cada PDF leo:

- qué es: declaración, justificante de pago, solicitud o concesión de aplazamiento o fraccionamiento, 036;
- el modelo, el ejercicio, el periodo, la fecha de presentación y el resultado.

Lo que el PDF no dice, lo saco del nombre del archivo y de la carpeta (por ejemplo «JUSTIFICANTE PAGO 130 2T 2026»). Si no aparece en ningún sitio, se queda en blanco. Te enseño una lista para revisar, pulsas **Guardar y publicar** y, si dejas marcada la casilla, al cliente le llega un correo «Tienes documentación nueva en tu portal».

**Varios clientes:** pestaña **Importar** → «Subir carpetas de impuestos de varios clientes» → arrastra la carpeta «Clientes» entera.

- Cada PDF va a su cliente por el nombre de su carpeta (por ejemplo «Ana Ruiz Pérez» encuentra «RUIZ PÉREZ, ANA»).
- Si el nombre no coincide, lo busco por el NIF del titular que sale en la declaración. El NIF del presentador no cuenta.
- El NIF solo se usa en tu navegador para buscar al cliente y no se guarda.
- Los que no reconozca quedan con «Elige el cliente».

**Duplicados:** lo que ya estaba subido sale como «Ya estaba subido» y no se repite. Los documentos que no sé qué son quedan sin marcar, para que decidas tú.

**Cómo lo ve todo el mundo:** el CRM y el portal muestran cada ejercicio por trimestres (1.er, 2.º, 3.er y 4.º trimestre y Declaraciones anuales). En cada uno aparecen sus declaraciones («presentada el…», resultado y PDF para descargar) y debajo los justificantes de pago y los aplazamientos. Al final va el resumen de impuestos del año, que se calcula solo con lo leído.
