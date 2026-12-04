// Pruebas de la importación del Excel de clientes (datos ficticios).
const test = require('node:test');
const assert = require('node:assert/strict');
const { interpretar, _util } = require('../assets/crm/importar-excel.js');

const CABECERA = ['ID', 'Nombre o Razón social', 'N.I.F.', 'Estado del cliente ', 'Dirección', 'Población',
  'Teléfono', 'Tipo de Cliente', 'Fecha Próxima Acción', 'Acción a ejecutar ', 'Nivel de prioridad de la acción',
  'Fecha nacimiento', 'Fecha de Alta', 'Vencimiento Firma Digital', 'Fecha de renovación tarifa plana',
  'Obligaciones Tributarias', 'IAE AEAT ', 'CNAE ', 'Email', 'Fuente del Contacto', 'Sector/Industria',
  'Página Web o red social', 'Servicio Contratado', 'Frecuencia de Pago', 'Monto de la Tarifa BI (€)',
  'Facturas Pendientes', 'Notas'];

const hojas = {
  'CRM Clientes': [
    CABECERA,
    [1, 'ANA PRUEBA', '00000000T', 'Activo desde enero 2026', 'CL FALSA 1, CP.46011', 'VALENCIA', 600000000,
      'Autónomo', null, 'Hacer informe', 'Baja', new Date(1990, 0, 2), new Date(2026, 0, 12), new Date(2029, 3, 23),
      new Date(2026, 11, 16), '303 130 349', '849.9Otros servicios\n989.2 Congresos', 'Apoyo a empresas\nCNAE 8299',
      'ana@ejemplo.es', 'Networking', 'Eventos', null, 'asesoría fiscal y contable', null, 99, null, null],
    [2, 'PRUEBA SL', 'B00000000', 'Inactivo desde abril 2026', 'CALLE X', 'LORCA', null, 'Sociedad Limitada',
      null, null, null, null, null, 'Pendiente ', 'N/A', null, null, null, null, null, null, null, null, null, null,
      'Debe marzo', null],
    [3, 'OTRA PRUEBA', '00000000t', 'Activo', null, 'MADRID', null, 'Autónomo'],
    [4, 'ROSSI', null, 'Activa desde diciembre 2025', null, 'Italia - Torino', null, 'Comerciante'],
    [null, null, null]
  ],
  '1T 2026': [
    ['Nombre o Razón social', 'MOD 303 IVA', 'MOD. 130 IRPF ', 'MOD.349 INTRACOM', 'MODELOS ENVIADOS POR CORREO ELECTRÓNICO'],
    ['ANA PRUEBA', 'OK', 'Pendiente ', 'N/A', 'OK'],
    ['NO EXISTE', 'OK', 'OK', 'OK', 'OK']
  ]
};

test('lee clientes, omite NIF repetido y filas vacías', () => {
  const r = interpretar(hojas);
  assert.equal(r.resumen.total, 3);
  assert.equal(r.resumen.bajas, 1);
  assert.ok(r.avisos.some((a) => /NIF repetido/.test(a.aviso)));
});

test('ficha del autónomo de Valencia', () => {
  const [ana] = interpretar(hojas).clientes;
  assert.equal(ana.datos.forma_juridica, 'autonomo');
  assert.equal(ana.datos.codigo_postal, '46011');
  assert.equal(ana.datos.municipio, 'Valencia');
  assert.equal(ana.datos.comunidad_autonoma, 'Comunitat Valenciana');
  assert.equal(ana.datos.telefono, '600000000');
  assert.equal(ana.datos.fecha_alta, '2026-01-12');
  assert.equal(ana.datos.fin_tarifa_plana, '2026-12-16');
  assert.deepEqual(ana.datos.modelos_habituales, ['303', '130', '349']);
  assert.equal(ana.certificado.fecha_caducidad, '2029-04-23');
  assert.equal(ana.suscripcion.cuota_base, 99);
  assert.deepEqual(ana.actividades.map((a) => [a.epigrafe_iae, a.cnae, a.principal]),
    [['849.9', '8299', true], ['989.2', null, false]]);
  assert.equal(ana.tareas[0].accion, 'Hacer informe');
});

test('baja, Murcia por municipio y firma pendiente en notas', () => {
  const sl = interpretar(hojas).clientes[1];
  assert.equal(sl.datos.forma_juridica, 'sl');
  assert.equal(sl.datos.estado, 'baja');
  assert.equal(sl.datos.fecha_baja, '2026-04-01');
  assert.equal(sl.datos.comunidad_autonoma, 'Región de Murcia');
  assert.equal(sl.certificado, null);
  assert.ok(sl.notas.includes('Firma digital: Pendiente'));
  assert.ok(sl.notas.includes('Facturas pendientes: Debe marzo'));
});

test('cliente de Italia', () => {
  const it = interpretar(hojas).clientes[2];
  assert.equal(it.datos.pais, 'IT');
  assert.equal(it.datos.municipio, 'Torino');
  assert.equal(it.datos.forma_juridica, 'comerciante');
});

test('hoja trimestral → obligaciones con plazo', () => {
  const [ana] = interpretar(hojas).clientes;
  assert.deepEqual(ana.obligaciones.map((o) => [o.modelo, o.periodo, o.estado, o.fecha_limite, o.enviado_por_email]), [
    ['303', '1T', 'presentada', '2026-04-20', true],
    ['130', '1T', 'pendiente', '2026-04-20', true],
    ['349', '1T', 'no_aplica', '2026-04-20', true]
  ]);
});

test('utilidades', () => {
  assert.equal(_util.fecha('16/12/2026'), '2026-12-16');
  assert.equal(_util.fecha(46000), '2025-12-09');
  assert.equal(_util.fechaLimite('111', 2026, '4T'), '2027-01-20');
  assert.equal(_util.fechaLimite('303', 2026, '4T'), '2027-01-30');
  assert.deepEqual(_util.estado('Inactivo desde enero 2026'), { estado: 'baja', desde: '2026-01-01' });
});
