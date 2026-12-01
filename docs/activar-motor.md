# Activar la Fase 6: noticias y estrategias automáticas

El motor es un pequeño programa que se ejecuta solo dos veces al día, a las 8:30 y a las 14:30 (una hora más tarde en verano). Hace cuatro cosas:

1. Lee las publicaciones oficiales nuevas.
2. Se queda con las que afectan a autónomos y empresas.
3. La IA las resume en lenguaje sencillo.
4. Las publica en el portal de cada cliente al que afectan, según su forma jurídica, su comunidad y su CNAE.

Si una publicación es una oportunidad para el cliente (una deducción, una ayuda, una bonificación…), el motor también le crea una **estrategia orientativa** con este aviso: *«Estrategia orientativa. Se recomienda, antes de implementarla, tener una reunión con la asesora Marleny Gómez.»*

Necesitas tener hecha la Fase 4, en concreto el paso 5 de `activar-portal.md` (la clave de Anthropic guardada en Supabase).

## 1. Base de datos (2 minutos)

Ve a Supabase → **SQL Editor** → New query. Pega el contenido de `db/fase6.sql` y pulsa **Run**.

Esto añade los ajustes del motor, las dos fuentes oficiales y el registro de cada ejecución. Se puede ejecutar dos veces sin que pase nada.

## 2. Publicar la función (5 minutos)

Ve a Supabase → **Edge Functions → Deploy a new function → Via Editor**.

- **Nombre:** `motor-noticias`.
- **Código:** pega entero el archivo `supabase/functions/motor-noticias/index.ts`. También lo tienes en `crm/funciones/motor-noticias/` de los archivos del proyecto.
- **«Verify JWT»:** desactívalo. A la función la protege su propia clave.

No necesitas ninguna clave nueva: usa la misma `ANTHROPIC_API_KEY` que el asistente.

## 3. Subir la web (2 minutos)

Sube el ZIP nuevo (`crm-negociosconclaridad.zip`) a Netlify con «Drop new files».

## 4. Primera prueba (2 minutos)

Ve al CRM → **Noticias** → **Buscar novedades ahora**.

La búsqueda tarda uno o dos minutos. Al terminar, el mensaje te dice cuántas publicaciones ha encontrado, cuántas noticias ha publicado y cuántas estrategias ha creado. En «Últimas ejecuciones» queda el detalle, con los avisos si algo ha fallado.

## 5. Dejarlo automático (1 minuto)

Ve al SQL Editor y ejecuta `db/fase6-programar-noticias.sql`. A partir de ese momento el motor funciona solo.

## Qué puedes controlar

Todo se controla desde CRM → **Noticias → Motor automático**:

- **Publicar las noticias sin esperar mi aprobación.** Si lo desmarcas, las noticias llegan como borrador a la bandeja.
- **Crear estrategias para los clientes a los que afecta.** Si lo desmarcas, el motor solo crea noticias.
- **Publicar las estrategias como orientativas sin esperar mi aprobación.** Si lo desmarcas, las estrategias llegan como borrador. Las apruebas de una en una o con **Aprobar todas las estrategias pendientes**.

Además, en la ficha de cada cliente, pestaña **Fiscalidad**, puedes retirar cualquier estrategia o noticia. Una estrategia retirada no vuelve a crearse.

## Fuentes que lee

| Fuente | Cómo | Qué recoge |
|---|---|---|
| BOE | Sumario diario de datos abiertos (`boe.es/datosabiertos/api/boe/sumario`) | Disposiciones generales de Hacienda, Trabajo, Seguridad Social, Economía, Industria, Jefatura del Estado… que traten de impuestos, cotizaciones, autónomos, facturación, contabilidad o ayudas. También convocatorias de ayudas para empresas y autónomos. |
| Agencia Tributaria | Canal de novedades de su sede (`Sede/todas-noticias.xml`) | Todas sus novedades: plazos, modelos, Renta, IVA, Sociedades, medidas nuevas… |

**No se pueden leer de forma automática:**

- **Seguridad Social:** su web no permite la lectura automática.
- **DOGV (Comunitat Valenciana):** no publica un canal ni una API.

Las novedades de estas dos fuentes las puedes añadir a mano en la bandeja de Noticias. Más adelante se pueden sumar fuentes nuevas, como la BDNS (Base de Datos Nacional de Subvenciones) o los boletines autonómicos, añadiéndolas a la tabla `fuentes`.

## Cuánto cuesta

En cada vuelta, el motor envía a la IA solo los títulos y resúmenes de las publicaciones nuevas, en grupos de 15. Lo normal es que salga por unos 3 a 8 € al mes, dentro del límite de gasto que pusiste en Anthropic. Si quieres gastar menos, el número máximo de publicaciones por vuelta se cambia en `ajustes_motor.max_por_ejecucion` (por defecto, 40).

## RGPD

La IA del motor **no recibe ningún dato de tus clientes**: solo recibe textos públicos del BOE y de Hacienda. El cruce con cada cliente lo hace la base de datos.

## Si algo falla

- **«Falta ejecutar db/fase6.sql»:** haz el paso 1.
- **«La función motor-noticias no responde»:** revisa el paso 2. Comprueba que el nombre es exacto y que «Verify JWT» está desactivado.
- **«Falta ANTHROPIC_API_KEY»:** el motor guarda las publicaciones, pero no las resume. Haz el paso 5 de `activar-portal.md`. En la siguiente vuelta se procesan las que quedaron pendientes.
- **Error en una fuente:** aparece en «Fuentes». Normalmente es un corte puntual de la web oficial y se arregla solo en la siguiente vuelta.
