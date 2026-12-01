# Negocios con Claridad · Dashboard y API de estrategia fiscal y financiera

Panel web para autónomos y sociedades limitadas (cierre 2026 y plan 2027) y API de cálculo reutilizable.
Publicado en Netlify: https://negociosconclaridad.netlify.app/

## Qué incluye

| Archivo | Para qué sirve |
| --- | --- |
| `index.html` | El panel: datos, diagnóstico, fiscalidad y plan 2027, novedades RDL 43/2026 y Estratega IA. |
| `assets/motor-fiscal.js` | **Motor de cálculo** (IRPF, IS, ratios PGC, escenarios, RDL 43/2026). Sin dependencias; lo usan la web, la API y los tests. |
| `assets/app.js`, `assets/estilos.css` | Interfaz del panel. |
| `netlify/functions/calcular.js` | **API pública** `/api/calcular` y `/api/parametros`. |
| `netlify/functions/ia.js` | Proxy seguro hacia Gemini para el Estratega IA (la clave no se expone en el navegador). |
| `gu_a_aut_nomos_cv.html` | Guía de ayudas para nuevos autónomos en la Comunidad Valenciana. |
| `tests/` | Tests del motor fiscal: `node --test tests/*.test.js`. |

## Normativa incorporada (a 1/12/2026)

- **Real Decreto-ley 43/2026** (BOE 25/11/2026, BOE-A-2026-24701):
  - Gastos de difícil justificación 2026 en estimación directa simplificada: **10 %, máximo 3.000 €**.
  - Módulos 2026: reducción del 10 % (15 % agrarias); límites 250.000 / 125.000 / 250.000 € prorrogados en 2026 y 2027; renuncias hasta el 31/12/2026.
  - Desde 2027: pago fraccionado al **19 %** si la cifra de negocios < 250.000 €, opción por tipo medio y **exoneración del modelo 130** si < 85.000 € y la Renta salió a devolver al menos lo adelantado.
  - Desde 2027: **régimen especial de declaración anual del IVA (REDA)** para volumen ≤ 85.000 € (3 pagos a cuenta en abril, julio y octubre + declaración anual en enero).
  - VERI*FACTU: adaptación de los sistemas de facturación antes del 6/10/2028.
- **Impuesto sobre Sociedades** (Ley 7/2024): microempresas 19 %/21 % en 2026 y 17 %/20 % en 2027; reducida dimensión 23 % (2026) y 22 % (2027); nueva creación 15 %; reserva de capitalización 20 %.
- **IRPF**: escala general de referencia (estatal + autonómica), mínimo personal aplicado en cuota y escala del ahorro 19–30 %.

Los parámetros están centralizados en `PARAMETROS` dentro de `assets/motor-fiscal.js`: para actualizar un tipo o un límite basta con cambiarlo ahí.

## API

```bash
# Parámetros normativos y calendario fiscal
curl https://negociosconclaridad.netlify.app/api/parametros

# Diagnóstico completo
curl -X POST https://negociosconclaridad.netlify.app/api/calcular \
  -H 'Content-Type: application/json' \
  -d '{"perfil":"autonomo","ventas":76000,"compras":6500,"subcontratas":8500,"retribucionSocio":3600,"alquiler":6400,"otrosFijos":7200,"amortizacion":2200,"pagosCuenta":9800}'

# Comprobaciones sueltas (?accion=reda | pagos-fraccionados | modulos | autonomo-vs-sl | extraccion-socio)
curl -X POST 'https://negociosconclaridad.netlify.app/api/calcular?accion=reda' \
  -H 'Content-Type: application/json' \
  -d '{"volumenOperacionesAnterior":60000,"cuotaIVAAnualAnterior":6000}'
```

## Activar el Estratega IA

1. Crea una clave en Google AI Studio.
2. En Netlify: **Site configuration → Environment variables** → añade `GEMINI_API_KEY` (y, si quieres otro modelo, `GEMINI_MODEL`, por defecto `gemini-2.5-flash`).
3. Vuelve a publicar el sitio.

## Publicar

El sitio es estático con funciones de Netlify (sin paso de compilación). Conecta este repositorio en Netlify (**Add new site → Import from Git**) o arrastra la carpeta completa al panel de Netlify. `netlify.toml` ya configura las rutas `/api/*`.

> Herramienta de simulación con fines orientativos. No sustituye el asesoramiento profesional personalizado.
