// Pruebas del lector de declaraciones de la AEAT. Textos ficticios con el formato de la sede.
const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../assets/crm/justificante.js');
const MODELOS = ['303', '130', '111', '100', '200', '202', '390', 'otro'];

test('303 con justificante, fecha de presentación y tipo de declaración', () => {
  const r = J.leer(`Agencia Tributaria
    Modelo 303 IVA. Autoliquidación
    Ejercicio 2026 Período 1T
    NIF 00000000T  Apellidos y nombre: PERSONA FICTICIA
    Tipo de declaración: I
    Importe: 1.234,56
    Justificante de presentación
    Número de justificante: 3032612345678
    Presentación realizada el: 20-04-2026 a las 10:15:30`, MODELOS);
  assert.equal(r.modelo, '303');
  assert.equal(r.ejercicio, 2026);
  assert.equal(r.periodo, '1T');
  assert.equal(r.fecha_presentacion, '2026-04-20');
  assert.equal(r.tipo_resultado, 'ingresar');
  assert.equal(r.importe, 1234.56);
  assert.equal(r.justificante, '3032612345678');
  assert.deepEqual(r.faltan, []);
  assert.ok(!JSON.stringify(r).includes('00000000T'));     // el NIF no se extrae
});

test('130 sin palabra «Modelo»: lo saca del número de justificante; a compensar', () => {
  const r = J.leer('Ejercicio: 2025 Periodo: 4T Fecha de presentación 30/01/2026 Resultado a compensar Número de justificante 1302500000001 A compensar 85,20', MODELOS);
  assert.equal(r.modelo, '130');
  assert.equal(r.periodo, '4T');
  assert.equal(r.fecha_presentacion, '2026-01-30');
  assert.equal(r.tipo_resultado, 'compensar');
  assert.equal(r.importe, 85.2);
});

test('Renta a devolver y resumen anual', () => {
  const r = J.leer('Modelo 100 Ejercicio 2025 Declaración anual Tipo de declaración: D Importe: 2.410,00 Presentación realizada el 05-05-2026', MODELOS);
  assert.equal(r.periodo, '0A');
  assert.equal(r.tipo_resultado, 'devolver');
  assert.equal(r.importe, 2410);
  const anual = J.leer('Modelo 390 Ejercicio 2025 Resumen anual', MODELOS);
  assert.equal(anual.periodo, '0A');
});

test('sin actividad: resultado cero e importe 0', () => {
  const r = J.leer('Modelo 111 Ejercicio 2026 Período 2T Tipo de declaración: N Presentación realizada el: 15-07-2026', MODELOS);
  assert.equal(r.tipo_resultado, 'cero');
  assert.equal(r.importe, 0);
});

test('no inventa: si no hay datos, lo deja vacío y lo dice', () => {
  const r = J.leer('Factura de la luz. Total 54,30 €', MODELOS);
  assert.equal(r.modelo, null);
  assert.equal(r.ejercicio, null);
  assert.equal(r.fecha_presentacion, null);
  assert.match(J.resumen(r), /No he podido leer/);
  const p = J.leer('Modelo 303 Ejercicio 2026', MODELOS);
  assert.match(J.resumen(p), /Falta: periodo, fecha de presentación, resultado, importe/);
  assert.equal(J.leer('Modelo 303 Presentación realizada el: 31-02-2026', MODELOS).fecha_presentacion, null);  // fecha imposible
});

test('modelo que no está en la lista: lo avisa', () => {
  const r = J.leer('Modelo 216 Ejercicio 2026 Período 1T', MODELOS);
  assert.equal(r.modelo_no_listado, '216');
  assert.match(J.resumen(r), /216 no está en la lista/);
});

test('formato real de la sede (2026): cabecera en mayúsculas y «Importe: I …» por posición', () => {
  // Líneas como quedan tras textoPorLineas; datos inventados.
  const item = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });
  const texto = J.textoPorLineas([
    [item('INFORMACIÓN DE LA PRESENTACIÓN DE LA DECLARACIÓN', 40, 800), item('Modelo 115', 40, 780),
      item('Presentación realizada el:', 40, 760), item('15-07-2026 a las 23:25:04', 200, 760),
      item('Número de justificante:', 40, 740), item('1150000000001', 200, 740),
      item('DOMICILIACIÓN DEL IMPORTE A INGRESAR', 40, 700), item('La autenticidad de este documento puede ser comprobada', 40, 680)],
    [item('Ejercicio ..............', 300, 667), item('2026', 495, 667), item('Período ...............', 300, 652),
      item('Devengo (2)', 40, 639), item('2T', 491, 639),
      item('Resultado a ingresar ( 3 - 4 ) ......', 40, 311), item('5', 480, 311), item('256,50', 508, 311),
      item('Importe:', 300, 168), item('I', 377, 167), item('256,50', 510, 168)]
  ]);
  const r = J.leer(texto, MODELOS.concat('115'));
  assert.deepEqual([r.modelo, r.ejercicio, r.periodo, r.fecha_presentacion, r.tipo_resultado, r.importe], ['115', 2026, '2T', '2026-07-15', 'ingresar', 256.5]);
  const neg = J.leer('INFORMACIÓN DE LA PRESENTACIÓN Modelo 130 NEGATIVA/SIN ACTIVIDAD/RESULTADO CERO La autenticidad de este documento (2) Ejercicio ... 2026 Período ... 2T Importe del ingreso (casilla 19 ) .......... I A deducir', MODELOS);
  assert.deepEqual([neg.periodo, neg.tipo_resultado, neg.importe], ['2T', 'cero', 0]);
});

test('anuales e informativas: 390 y 347 sin resultado; 100 anual a devolver', () => {
  const r390 = J.leer('Modelo 390 Ejercicio 2025 Presentación realizada el: 29-01-2026', MODELOS.concat('347'));
  assert.deepEqual([r390.periodo, r390.tipo_resultado, r390.importe], ['0A', 'cero', 0]);
  assert.match(J.resumen(r390), /informativa/);
  const r347 = J.leer('Modelo 347 Ejercicio 2025 Período 0A', MODELOS.concat('347'));
  assert.deepEqual([r347.periodo, r347.tipo_resultado], ['0A', 'cero']);
  const r100 = J.leer('INFORMACIÓN Modelo 100 SOLICITUD DE DEVOLUCIÓN La autenticidad de este documento Ejercicio 2024 Resultado de la declaración -1.228,81 0670 Datos de la devolución Importe 1.228,81', MODELOS);
  assert.deepEqual([r100.periodo, r100.tipo_resultado, r100.importe], ['0A', 'devolver', 1228.81]);
});

test('303 con resultado cero pero cuotas pendientes: a compensar con el saldo a favor', () => {
  const r = J.leer('INFORMACIÓN Modelo 303 NEGATIVA/SIN ACTIVIDAD/RESULTADO CERO La autenticidad de este documento Devengo (2) Ejercicio 2026 Período 2T Cuotas a compensar de periodos previos pendientes para periodos posteriores (110 - 78) ........ 87 1.963,72 Resultado (69 - 70 + 109 - 112) ...... 71 0,00 Si resulta [71] negativa consignar el importe a compensar 72 C Ingreso (7)', MODELOS);
  assert.deepEqual([r.tipo_resultado, r.importe], ['compensar', 1963.72]);
  assert.match(J.resumen(r), /saldo a favor/);
  const r2 = J.leer('Modelo 303 NEGATIVA La autenticidad de este documento Ejercicio 2026 Período 3T importe a compensar 72 C 200,00 pendientes para periodos posteriores (110 - 78) ... 87 100,50', MODELOS);
  assert.deepEqual([r2.tipo_resultado, r2.importe], ['compensar', 300.5]);
});

// Modelo 036 con datos ficticios, imitando el texto que sale del PDF de la sede (líneas rehechas).
const C036_ACT = [
  'INFORMACIÓN DE LA PRESENTACIÓN DE LA DECLARACIÓN', 'Modelo 036', 'Presentación realizada el: 05-03-2027 a las 10:00:00',
  'Número de justificante: 0360000000001', 'La autenticidad de este documento puede ser comprobada',
  '1. Causas de presentación', '111 Alta en el censo de empr esarios, profesionales y retenedores.',
  '127 X Modificación datos r elativos a actividades económicas y locales. (página 4)', '131 Modificación datos r elativos al Impuesto sobre el Valor Añadido. (página 5)',
  '4. Declaración de actividades económicas y locales',
  '400 ACTIVIDAD FICTICIA DE PRUEBA 402 999 2 403 PROFESIONALES 404 A05',
  'Causa de presentación 405 X Alta Fecha 406 01/03/2027 N.º referencia 407', '408 Baja Fecha 409 N.º referencia 410',
  'Causa de presentación 424 Alta Fecha 425 N.º referencia 426'
].join('\n');
const C036_RET = [
  'Modelo 036', 'Presentación realizada el: 10-04-2027 a las 18:00:00', 'Número de justificante: 0360000000002',
  '136 X Modificación datos relativos a retenciones e ingresos a cuenta. (página 7)', '137 Modificación datos relativos a otros Impuestos y registros. (página 7)',
  'Obligación de realizar retenciones o ingresos a cuenta sobre rendimientos del trabajo personal (modelo 111) ......... 700 720',
  'u otras actividades económicas, premios, determinadas imputaciones de renta o determinadas ganancias patrimoniales (modelo 111) ..... 701 X 721 01/04/2027',
  'inmuebles urbanos (modelo 115) ........................ 702 722 X 31/03/2027'
].join('\n');

test('036: alta de actividad con su epígrafe y fecha, y propuesta de título', () => {
  const r = J.leer036(C036_ACT);
  assert.equal(r.modelo, '036');
  assert.equal(r.fecha_presentacion, '2027-03-05');
  assert.deepEqual(r.causas.map((c) => c.casilla), [127]);     // la 111 no lleva X: no cuenta
  assert.equal(r.actividades.length, 1);
  assert.deepEqual({ ...r.actividades[0] }, { descripcion: 'ACTIVIDAD FICTICIA DE PRUEBA', epigrafe: '999', seccion: 2, accion: 'alta', fecha: '2027-03-01' });
  assert.equal(r.titulo, 'Modelo 036 · Alta de actividad (epígrafe 999)');
  assert.equal(r.resumen, 'Alta de la actividad «Actividad ficticia de prueba» (epígrafe IAE 999, actividad profesional) desde el 01/03/2027.');
});

test('036: altas y bajas en retenciones (111 y 115) sin repetir la causa genérica', () => {
  const r = J.leer036(C036_RET);
  assert.deepEqual(r.obligaciones, [
    { modelo: '111', que: 'retenciones a profesionales y otras actividades', accion: 'alta', fecha: '2027-04-01' },
    { modelo: '115', que: 'retenciones de alquileres', accion: 'baja', fecha: '2027-03-31' }
  ]);
  assert.equal(r.titulo, 'Modelo 036 · Modificación censal');
  assert.doesNotMatch(r.resumen, /Cambio en retenciones/);
  assert.match(r.resumen, /Baja en retenciones de alquileres \(modelo 115\) con fecha 31\/03\/2027/);
});

test('036: una causa sin detalle leído se resume con su nombre; un PDF que no es 036 no inventa nada', () => {
  const r = J.leer036('Modelo 036\nPresentación realizada el: 02-02-2027\n122 X Modificación domicilio fiscal. (páginas 2A, 2B y 2C)');
  assert.equal(r.resumen, 'Cambio de domicilio fiscal.');
  const v = J.leer036('Hola, esto es otra cosa');
  assert.equal(v.modelo, null);
  assert.deepEqual([v.causas, v.actividades, v.obligaciones], [[], [], []]);
});
