// Pruebas del desglose de ventas por producto y gastos por partida. Datos ficticios.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../assets/crm/desglose.js');

const ACT = [
  { cuenta: '7050001', descripcion: 'Servicio contable y fiscal', saldo: -60000 },
  { cuenta: '7050002', descripcion: 'Solo contabilidad', saldo: -25000 },
  { cuenta: '7050003', descripcion: 'Docencia', saldo: -15000 },
  { cuenta: '6070003', descripcion: 'Trabajos docencia subcontratada', saldo: 6000 },
  { cuenta: '6000001', descripcion: 'Compras proveedor García', saldo: 1000 },      // mismo número que 7050001, pero no es su coste
  { cuenta: '6210001', descripcion: 'Alquiler oficina', saldo: 12000 },
  { cuenta: '6280001', descripcion: 'Luz', saldo: 1800 }, { cuenta: '6280002', descripcion: 'Teléfono', saldo: 900 },
  { cuenta: '6400001', descripcion: 'Sueldos', saldo: 30000 }, { cuenta: '6420001', descripcion: 'Seguridad Social', saldo: 9500 },
  { cuenta: '6300001', descripcion: 'Impuesto corriente', saldo: 3000 },
  { cuenta: '6100001', descripcion: 'Variación existencias', saldo: 500 },
  { cuenta: '6090001', descripcion: 'Rappels por compras', saldo: -200 },
  { cuenta: '6620001', descripcion: 'Intereses préstamo', saldo: 1500 }
];
const ANT = [
  { cuenta: '7050001', descripcion: 'Servicio contable y fiscal', saldo: -55000 },
  { cuenta: '7050002', descripcion: 'Solo contabilidad', saldo: -30000 },
  { cuenta: '7050003', descripcion: 'Docencia', saldo: -10000 },
  { cuenta: '6210001', descripcion: 'Alquiler oficina', saldo: 9000 }
];

test('desglose: ventas por subcuenta del 70, peso, evolución y margen solo si el coste es suyo', () => {
  const v = D.ventasPorProducto(ACT, ANT);
  assert.equal(v.total, 100000);
  assert.deepEqual(v.productos.map((x) => [x.cuenta, x.importe, x.peso, x.variacion]),
    [['7050001', 60000, 0.6, 0.09], ['7050002', 25000, 0.25, -0.17], ['7050003', 15000, 0.15, 0.5]]);
  assert.equal(v.productos[0].margen, null);            // 6000001 «Compras proveedor García» no se empareja
  assert.equal(v.productos[2].coste, 6000);             // 6070003 «docencia» sí
  assert.equal(v.productos[2].margen, 0.6);
});

test('desglose: gastos por partida del PGC, sin el impuesto y con consumo neto', () => {
  const g = D.gastosPorPartida(ACT, 100000, ANT, 95000);
  const m = Object.fromEntries(g.partidas.map((x) => [x.partida, x]));
  assert.equal(m['640'].importe, 30000);
  assert.equal(m['621'].sobre_ventas, 0.12);
  assert.equal(m['621'].sube, true);                    // 9,5 % → 12 %
  assert.equal(m['628'].importe, 2700);
  assert.equal(m['628'].detalle.length, 2);
  assert.equal(m['600'].importe, 1300);                 // 1.000 − 200 de rappels + 500 de variación de existencias
  assert.ok(!g.partidas.some((x) => x.partida.startsWith('63')));
  assert.equal(g.total, 63000);                       // 6.000 + 1.300 + 12.000 + 2.700 + 30.000 + 9.500 + 1.500
  assert.equal(g.partidas[0].partida, '640');
  assert.equal(D.partidaDe('6300001'), null);
  assert.equal(D.partidaDe('6599'), '65');
});

test('desglose: ideas para vender más y gastar menos, y HTML seguro', () => {
  const v = D.ventasPorProducto(ACT, ANT), g = D.gastosPorPartida(ACT, 100000, ANT, 95000);
  const i = D.ideas(v, g);
  assert.match(i.mas[0].titulo, /Servicio contable y fiscal/);
  assert.ok(i.mas.some((x) => /Docencia» está creciendo/.test(x.titulo)));
  assert.ok(i.mas.some((x) => /Solo contabilidad» baja/.test(x.titulo)));
  assert.equal(i.menos[0].titulo.startsWith('Sueldos y salarios'), true);
  assert.ok(i.menos.some((x) => x.titulo.startsWith('Alquileres')));
  const h = D.html([...ACT, { cuenta: '7059999', descripcion: '<img src=x onerror=alert(1)>', saldo: -10 }], 100000, ANT, 95000);
  assert.ok(!h.includes('<img'));
  assert.match(h, /Ventas por producto o servicio/);
  assert.equal(D.html([], 0), '');
});
