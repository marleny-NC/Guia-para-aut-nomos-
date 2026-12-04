// Pruebas de la subida de carpetas (clasificación por nombre y texto, y vista por trimestres). Datos ficticios.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../assets/crm/carpetas.js');
const MODS = ['303', '390', '130', '111', '115', '100', '200', '202', '347', '036', 'otro'];

test('la ruta da cliente, ejercicio, periodo y modelo', () => {
  const p = C.pistasRuta('Clientes/Ana Ruiz Pérez/IMPUESTOS 2027/2 T 2027/IVA 2T 202.pdf');
  assert.deepEqual([p.carpetaCliente, p.ejercicio, p.periodo, p.modelo], ['Ana Ruiz Pérez', 2027, '2T', '303']);
  const q = C.pistasRuta('IMPUESTOS 2027/3T 2027/JUSTIFICANTE PAGO 130 3T 2027.pdf');
  assert.deepEqual([q.carpetaCliente, q.ejercicio, q.periodo, q.modelo], [null, 2027, '3T', '130']);
  assert.equal(C.pistasRuta('X/RENTA 2026.pdf').periodo, '0A');
});

test('clasifica pagos y aplazamientos por el nombre aunque el PDF sea una imagen', () => {
  const pago = C.clasificar('', 'Clientes/Ana/IMPUESTOS 2027/2 T 2027/JUSTIFICANTE PAGO 111 2 T 2027.pdf', MODS);
  assert.deepEqual([pago.clase, pago.modelo, pago.periodo, pago.ejercicio], ['pago', '111', '2T', 2027]);
  assert.equal(pago.titulo, 'Justificante de pago · modelo 111 · 2T 2027');
  assert.equal(C.clasificar('', 'a/2T 2027/SOLICITUD FRACCIONAMIENTO IVA 2 T A 6 MESES.pdf', MODS).clase, 'solicitud_aplazamiento');
  const con = C.clasificar('', 'a/2T 2027/conseción de fraccionamiento IVA 2 T 2027.pdf', MODS);
  assert.deepEqual([con.clase, con.modelo], ['concesion_aplazamiento', '303']);
  assert.equal(C.clasificar('', 'a/foto del local.pdf', MODS).clase, 'otro');
});

test('una declaración se reconoce por su texto y el PDF manda sobre el nombre', () => {
  const t = ['INFORMACIÓN DE LA PRESENTACIÓN DE LA DECLARACIÓN', 'Modelo 130', 'Presentación realizada el: 15-07-2027 a las 10:00:00',
    'NIF Presentador: 00000000T', 'La autenticidad de este documento', 'NIF', '11111111H (2) Ejercicio ... 2027 Período ... 2T', 'Importe: I 300,00'].join('\n');
  const d = C.clasificar(t, 'Clientes/Ana/IMPUESTOS 2027/MOD 130 3T.pdf', MODS);
  assert.deepEqual([d.clase, d.modelo, d.ejercicio, d.periodo, d.fecha, d.tipo_resultado, d.importe], ['declaracion', '130', 2027, '2T', '2027-07-15', 'ingresar', 300]);
  assert.deepEqual(C.nifsDe(t), ['11111111H']);      // el del presentador (la asesora) no cuenta
});

test('el nombre de la carpeta encuentra al cliente aunque la razón social vaya al revés', () => {
  assert.ok(C.coincideNombre('Ana Ruiz Pérez', 'RUIZ PÉREZ, ANA'));
  assert.ok(!C.coincideNombre('Ana Ruiz', 'RUIZ GIL, MARÍA'));
  assert.ok(!C.coincideNombre('2T', 'X'));
});

test('vista por trimestres: cada documento en su trimestre, anual aparte y botones de descarga', () => {
  const decl = [{ id: 'a', modelo: '303', ejercicio: 2027, periodo: '2T', tipo_resultado: 'ingresar', importe: 100, archivo_path: 'x', estado: 'publicada', fecha_presentacion: '2027-07-15' },
    { id: 'b', modelo: '111', ejercicio: 2027, periodo: '05', tipo_resultado: null, importe: 0, archivo_path: 'y', estado: 'publicada' },
    { id: 'c', modelo: '100', ejercicio: 2027, periodo: '0A', tipo_resultado: 'devolver', importe: 50, estado: 'publicada' },
    { id: 'z', modelo: '303', ejercicio: 2026, periodo: '4T', tipo_resultado: 'cero', importe: 0, estado: 'publicada' }];
  const tram = [{ id: 't', tipo: 'pago', titulo: 'Justificante de pago · modelo 303 · 2T 2027', modelo: '303', ejercicio: 2027, periodo: '2T', archivo_path: 'p', visible_cliente: true },
    { id: 'u', tipo: '036', titulo: 'Modelo 036', fecha: '2027-01-01' }];
  const h = C.htmlTrimestres(decl, tram, 2027, { modelos: { 303: { nombre: 'IVA trimestral' } }, resultados: { ingresar: 'A ingresar', devolver: 'A devolver' } });
  const segundo = h.split('<section class="trimestre">').find((x) => x.startsWith('<h4>2.º'));
  assert.match(segundo, /Modelo 303/); assert.match(segundo, /Modelo 111/); assert.match(segundo, /Justificante de pago/);
  assert.match(segundo, /data-decl-pdf="a"/); assert.match(segundo, /data-tram-doc="t"/);
  assert.match(h, /Declaraciones anuales 2027[\s\S]*Modelo 100/);
  assert.doesNotMatch(h, /Modelo 036|data-decl-borrar/);     // 036 va en trámites; el cliente no borra lo de la asesora
  assert.match(h, /1\.er trimestre 2027<\/h4><p class="meta">Sin documentos/);
  assert.deepEqual(C.ejercicios(decl, tram), [2027, 2026]);
  assert.equal(C.trimestreDe('1P'), '2T');
});
