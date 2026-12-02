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
