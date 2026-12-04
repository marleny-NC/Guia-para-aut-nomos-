# Activar la Fase 6: noticias y estrategias automáticas

El motor es un pequeño programa que se ejecuta solo una vez al día, a las 9:00 (a las 10:00 en verano). Lee las publicaciones oficiales nuevas, se queda con las que afectan a autónomos y empresas y las publica en el portal de cada cliente al que afectan, según su forma jurídica, su comunidad y su CNAE.

**Funciona gratis por defecto.** Sin IA, el motor clasifica las publicaciones por palabras clave. El cliente ve el título oficial, simplificado, y el enlace a la fuente. No hay ningún coste: todo corre dentro del plan de Supabase que ya tienes.

**La IA es opcional y de pago por uso.** Si algún día quieres más, puedes activarla con una casilla en el CRM. La IA reescribe cada noticia en lenguaje sencillo, afina a quién afecta y, cuando hay una oportunidad (deducción, ayuda, bonificación…), crea una **estrategia orientativa** con el aviso: *«Estrategia orientativa. Se recomienda, antes de implementarla, tener una reunión con la asesora Marleny Gómez.»*

## 1. Base de datos (2 minutos)

Ve a Supabase → **SQL Editor** → New query. Pega el contenido de `db/fase6.sql` y pulsa **Run**.

Esto añade los ajustes del motor, las dos fuentes oficiales y el registro de cada ejecución. Se puede ejecutar dos veces sin que pase nada.

## 2. Publicar la función (5 minutos)

Ve a Supabase → **Edge Functions → Deploy a new function → Via Editor**.

- **Nombre:** `motor-noticias`.
- **Código:** pega entero el archivo `supabase/functions/motor-noticias/index.ts`. También lo tienes en `crm/funciones/motor-noticias/` de los archivos del proyecto.
- **«Verify JWT»:** desactívalo. A la función la protege su propia clave.

En el modo gratuito no necesitas ninguna clave.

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
- **Usar IA para resumir y crear estrategias.** Viene desmarcada, así que el motor no tiene coste. Si la marcas, necesitas guardar la clave `ANTHROPIC_API_KEY` en Supabase (paso 5 de `activar-portal.md`).
- **Crear estrategias para los clientes a los que afecta.** Solo funciona con la IA. Si lo desmarcas, el motor solo crea noticias.
- **Publicar las estrategias como orientativas sin esperar mi aprobación.** Si lo desmarcas, las estrategias llegan como borrador. Las apruebas de una en una o con **Aprobar todas las estrategias pendientes**.

Además, en la ficha de cada cliente, pestaña **Fiscalidad**, puedes retirar cualquier estrategia o noticia. Una estrategia retirada no vuelve a crearse.

## Fuentes que lee

| Fuente | Cómo | Qué recoge |
|---|---|---|
| BOE | Sumario diario de datos abiertos (`boe.es/datosabiertos/api/boe/sumario`) | Disposiciones generales de Hacienda, Trabajo, Seguridad Social, Economía, Industria, Jefatura del Estado… que traten de impuestos, cotizaciones, autónomos, facturación, contabilidad o ayudas. También convocatorias de ayudas para empresas y autónomos. |
| Agencia Tributaria | Canal de novedades de su sede (`Sede/todas-noticias.xml`) | Todas sus novedades: plazos, modelos, Renta, IVA, Sociedades, medidas nuevas… |
| BOE · leyes autonómicas | El mismo sumario del BOE | Las leyes y decretos-leyes de **todas** las comunidades autónomas también se publican en el BOE. De ahí salen los cambios en el tramo autonómico del IRPF, Transmisiones Patrimoniales y Actos Jurídicos Documentados, Sucesiones y Donaciones y las leyes de medidas fiscales. Cada noticia se marca con su comunidad. |
| BDNS (Base de Datos Nacional de Subvenciones, Ministerio de Hacienda) | API pública diaria (`infosubvenciones.es/bdnstrans/api`) | Convocatorias de ayudas de **todas** las comunidades autónomas para empresas, pymes y autónomos (no las de ayuntamientos, asociaciones o particulares). Las estatales ya llegan por el BOE. |
| BOJA (Andalucía) | Canal oficial Atom de «Disposiciones generales» | Órdenes y decretos de la Junta que no salen en el BOE (por ejemplo, bases de ayudas). Solo se lee si tienes algún cliente en Andalucía. |

### Comunidades autónomas: automático

- Solo se guardan las noticias autonómicas de las comunidades donde tienes **algún cliente activo** (según el campo «Comunidad autónoma» de su ficha).
- Si das de alta un cliente de una comunidad nueva, **a partir de la siguiente lectura** (cada día a las 9:00, o al pulsar «Buscar novedades ahora») empieza a recibir las noticias de la suya. No tienes que hacer nada más.
- Cada cliente solo ve las noticias de su comunidad, más las estatales.

**Fuentes que no he podido comprobar que se lean de forma fiable (04/12/2026), y por eso no se leen:**

- **DOGV (Comunitat Valenciana), BOCM (Madrid) y BORM (Murcia):** no he encontrado un canal oficial que se pueda leer automáticamente. Sus leyes llegan igualmente por el BOE y sus ayudas por la BDNS; lo que se pierde son órdenes menores (por ejemplo, los precios medios de vehículos o inmuebles para Transmisiones).
- **Seguridad Social (Boletín RED), ICAC y consultas vinculantes de la DGT:** no he encontrado un canal de novedades que se pueda leer de forma fiable. Las novedades del Boletín RED que importen las puedes añadir a mano en la bandeja de Noticias.

Para añadir otro boletín autonómico con canal oficial basta una fila en la tabla `fuentes` con su `comunidad`.


## Cuánto cuesta

- **Sin IA (por defecto): nada.** Leer el BOE y Hacienda es gratis, y el motor corre dentro del plan de Supabase.
- **Con IA (opcional):** el motor usa el modelo más económico, Claude Haiku 5.5, y solo envía una vez al día los títulos de las publicaciones nuevas. Calculo que costará unos céntimos al mes; es una estimación y el gasto real se ve en la consola de Anthropic, donde también puedes poner un límite de gasto. Si no activas la casilla ni guardas la clave, no se paga nada.

## RGPD

En el modo gratuito no interviene ningún servicio externo. Con la IA activada, la IA solo recibe textos públicos del BOE y de Hacienda, **nunca datos de tus clientes**. En los dos casos, el cruce con cada cliente lo hace la base de datos.

## Si algo falla

- **«Falta ejecutar db/fase6.sql»:** haz el paso 1.
- **«La función motor-noticias no responde»:** revisa el paso 2. Comprueba que el nombre es exacto y que «Verify JWT» está desactivado.
- **«La IA está activada pero falta ANTHROPIC_API_KEY»:** el motor sigue funcionando en el modo gratuito. Guarda la clave o desmarca la casilla.
- **Error en una fuente:** aparece en «Fuentes». Normalmente es un corte puntual de la web oficial y se arregla solo en la siguiente vuelta.

## Noticias laborales (para clientes con trabajadores)

El motor también busca en el BOE lo **laboral**: salario mínimo, bases y tipos de cotización, contratos, despidos, registro de jornada, ERTE, prevención de riesgos, permisos y convenios colectivos de sector (no los de una empresa concreta). Lo publican el Ministerio de Trabajo y el de Seguridad Social, siempre en el BOE.

- Lo que afecta a todos, como el salario mínimo o las cotizaciones, lo ven todos los clientes.
- Lo que solo afecta a quien contrata (nóminas, contratos, jornada, convenios…) solo lo ven los clientes que tienen **«Nº de trabajadores» mayor que 0** en su ficha (pestaña Datos). Rellénalo en tus SL con empleados.
- Para que esto funcione hay que volver a ejecutar `db/fase6.sql`, que se puede repetir, y volver a publicar la función `motor-noticias`.
