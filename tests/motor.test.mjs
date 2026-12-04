// Pruebas de la lógica pura del motor de noticias (Fase 6). Datos de ejemplo ficticios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../supabase/functions/motor-noticias/index.ts';

const BOE_JSON = {
  data: { sumario: { diario: [{ seccion: [
    { codigo: '1', nombre: 'I. Disposiciones generales', departamento: [
      { nombre: 'MINISTERIO DE HACIENDA', epigrafe: [{ nombre: 'Impuestos', item: [
        { identificador: 'BOE-A-2026-0001', titulo: 'Orden por la que se aprueba el modelo 303 de autoliquidación del Impuesto sobre el Valor Añadido.', url_html: 'https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-0001' },
        { identificador: 'BOE-A-2026-0002', titulo: 'Corrección de errores de la Orden de ayudas', url_html: 'https://www.boe.es/x2' }] }] },
      { nombre: 'JEFATURA DEL ESTADO', item: { identificador: 'BOE-A-2026-0003', titulo: { texto: 'Real Decreto-ley 1/2026, de medidas tributarias para autónomos' } } },
      { nombre: 'MINISTERIO DE DEFENSA', item: { identificador: 'BOE-A-2026-0004', titulo: 'Orden sobre uniformidad de las Fuerzas Armadas' } }] },
    { codigo: '2A', nombre: 'II. A. Nombramientos', departamento: { nombre: 'MINISTERIO DE HACIENDA', item: { identificador: 'BOE-A-2026-0005', titulo: 'Real Decreto por el que se nombra Directora de la Agencia Tributaria' } } },
    { codigo: '3', nombre: 'III. Otras disposiciones', departamento: [
      { nombre: 'MINISTERIO DE INDUSTRIA Y TURISMO', item: { identificador: 'BOE-A-2026-0006', titulo: 'Orden por la que se convocan ayudas a la digitalización de pymes' } },
      { nombre: 'MINISTERIO DE INDUSTRIA Y TURISMO', item: { identificador: 'BOE-A-2026-0007', titulo: 'Resolución sobre la homologación de un vehículo' } }] }
  ] }] } }
};

test('motor: lee el sumario del BOE en JSON (objetos o listas, con y sin epígrafe)', () => {
  const it = m.itemsBoeJson(BOE_JSON, '2026-12-01');
  assert.equal(it.length, 7);
  const rdl = it.find((x) => x.identificador === 'BOE-A-2026-0003');
  assert.equal(rdl.titulo, 'Real Decreto-ley 1/2026, de medidas tributarias para autónomos');
  assert.equal(rdl.departamento, 'JEFATURA DEL ESTADO');
  assert.equal(rdl.url, 'https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-0003');
  assert.equal(rdl.seccion, '1');
});

test('motor: lee el sumario del BOE en XML', () => {
  const xml = `<?xml version="1.0"?><response><data><sumario><diario numero="1"><seccion codigo="1" nombre="I. Disposiciones generales">
    <departamento codigo="1" nombre="MINISTERIO DE HACIENDA"><epigrafe nombre="Impuestos"><item><identificador>BOE-A-2026-0001</identificador>
    <titulo>Orden del modelo 303 &amp; IVA</titulo><url_html>https://www.boe.es/a</url_html></item></epigrafe></departamento></seccion></diario></sumario></data></response>`;
  assert.deepEqual(m.itemsBoeXml(xml, '2026-12-01'), [{ identificador: 'BOE-A-2026-0001', titulo: 'Orden del modelo 303 & IVA',
    url: 'https://www.boe.es/a', fecha: '2026-12-01', texto: 'Departamento: MINISTERIO DE HACIENDA', departamento: 'MINISTERIO DE HACIENDA', seccion: '1', comunidad: null }]);
});

test('motor: el primer filtro deja pasar lo fiscal y las ayudas a pymes, y quita el ruido', () => {
  const pasan = m.itemsBoeJson(BOE_JSON, '2026-12-01').filter((x) => m.esCandidata(x, 'boe')).map((x) => x.identificador);
  assert.deepEqual(pasan, ['BOE-A-2026-0001', 'BOE-A-2026-0003', 'BOE-A-2026-0006']);
  assert.equal(m.esCandidata({ titulo: 'Cualquier cosa' }, 'aeat'), true);
});

test('motor: lee el RSS de la Agencia Tributaria', () => {
  const xml = `<rss version="2.0"><channel><title>Todas las novedades - Sede</title>
    <item><title><![CDATA[Medidas tributarias introducidas por el Real Decreto-ley 43/2026]]></title>
      <link>https://sede.agenciatributaria.gob.es/Sede/todas-noticias/2026/noviembre/25/ejemplo.html</link>
      <description>&lt;p&gt;Resumen de ejemplo&lt;/p&gt;</description><pubDate>Wed, 25 Nov 2026 10:00:00 +0100</pubDate></item>
    <item><title>Sin enlace</title></item></channel></rss>`;
  const it = m.parsearRss(xml);
  assert.equal(it.length, 1);
  assert.equal(it[0].titulo, 'Medidas tributarias introducidas por el Real Decreto-ley 43/2026');
  assert.equal(it[0].fecha, '2026-11-25');
  assert.equal(it[0].texto, 'Resumen de ejemplo');
  assert.equal(it[0].identificador, it[0].url);
});

test('motor: fechas', () => {
  assert.deepEqual(m.diasBoe('2026-03-01'), ['2026-03-01', '2026-02-28', '2026-02-27']);
  assert.equal(m.fechaRss('Thu, 26 Nov 2026 13:07:50 +0100'), '2026-11-26');
  assert.equal(m.fechaRss('basura'), null);
});

test('motor: limpia lo que devuelve la IA', () => {
  const base = { indice: 0, relevante: true, titulo: 'Nueva deducción', resumen: 'Resumen.', categoria: 'fiscal',
    formas_juridicas: ['autonomo', 'inventada'], comunidades: ['Comunitat Valenciana', 'Narnia'], cnaes: ['47.11', '9'], oportunidad: true,
    estrategia: { titulo: 'Aplica la deducción', texto_cliente: 'Podrías…', requisitos: '', plazo: '2026-12-31', nivel_confianza: 'media' } };
  const n = m.normalizar(base);
  assert.deepEqual(n.formas_juridicas, ['autonomo']);
  assert.deepEqual(n.comunidades, ['Comunitat Valenciana']);
  assert.deepEqual(n.cnaes, ['4711']);
  assert.equal(n.estrategia.plazo, '2026-12-31');
  assert.equal(n.estrategia.requisitos, null);
  assert.equal(m.normalizar({ ...base, relevante: false }), null);
  assert.equal(m.normalizar({ ...base, oportunidad: false }).estrategia, null);
  assert.equal(m.normalizar({ ...base, estrategia: { ...base.estrategia, plazo: 'pronto' } }).estrategia.plazo, null);
  const todos = m.normalizar({ ...base, formas_juridicas: [], comunidades: [], cnaes: [] });
  assert.equal(todos.formas_juridicas, null);
  assert.equal(todos.comunidades, null);
});

test('motor: a qué clientes afecta y por qué', () => {
  const n = { formas_juridicas: ['autonomo'], comunidades: ['Comunitat Valenciana'], cnaes: null };
  const ana = { forma_juridica: 'autonomo', comunidad_autonoma: 'Comunitat Valenciana' };
  const sl = { forma_juridica: 'sl', comunidad_autonoma: 'Comunitat Valenciana' };
  assert.equal(m.afectaA(n, ana, []), true);
  assert.equal(m.afectaA(n, sl, []), false);
  assert.equal(m.afectaA({ cnaes: ['6201'] }, sl, ['4711', '6201']), true);
  assert.equal(m.afectaA({ cnaes: ['6201'] }, sl, []), false);
  assert.match(m.motivoPara(n, ana), /forma jurídica, su comunidad \(Comunitat Valenciana\)/);
});

test('motor: el esquema de la IA y el lote están completos', () => {
  const props = m.ESQUEMA.properties.resultados.items;
  assert.deepEqual([...props.required].sort(), Object.keys(props.properties).sort());
  const lote = m.prepararLote([{ fuente_id: 'boe', fecha_publicacion: '2026-12-01', titulo: 'T', texto: null }]);
  assert.match(lote, /<publicacion indice="0">/);
  assert.match(m.AVISO_ORIENTATIVO, /Marleny Gómez/);
});

test('motor sin IA: título legible, categoría y perfil solo cuando no hay duda', () => {
  const boe = m.clasificarSinIA({ fuente_id: 'boe', titulo: 'Orden HAC/1/2026, de 3 de enero, por la que se aprueba el modelo 202 de pagos fraccionados del Impuesto sobre Sociedades.', texto: 'Departamento: MINISTERIO DE HACIENDA' });
  assert.equal(boe.titulo, 'Se aprueba el modelo 202 de pagos fraccionados del Impuesto sobre Sociedades');
  assert.equal(boe.resumen, 'Orden HAC/1/2026, de 3 de enero. Publicado en el BOE (Ministerio de Hacienda). Pulsa en «Fuente oficial» para leer el texto completo.');
  assert.deepEqual(boe.formas_juridicas, ['sl', 'slu', 'cooperativa']);
  assert.equal(boe.comunidades, null);
  assert.equal(boe.estrategia, null);                     // sin IA no se crean estrategias
  const ayuda = m.clasificarSinIA({ fuente_id: 'boe', titulo: 'Orden por la que se convocan ayudas a la digitalización de pymes', texto: '' });
  assert.equal(ayuda.categoria, 'ayudas');
  assert.equal(ayuda.formas_juridicas, null);
  const aeat = m.clasificarSinIA({ fuente_id: 'aeat', titulo: 'Campaña de Renta: novedades para autónomos', texto: 'Resumen de la sede.' });
  assert.equal(aeat.resumen, 'Resumen de la sede.');
  assert.deepEqual(aeat.formas_juridicas, ['autonomo', 'comerciante', 'cb']);
  assert.deepEqual(m.clasificarSinIA({ fuente_id: 'boe', titulo: 'Ley Foral de Navarra del Impuesto sobre la Renta', texto: '' }).comunidades, ['Comunidad Foral de Navarra']);
});

test('motor: lo laboral entra y las noticias de nóminas o convenios solo van a quien tiene trabajadores', () => {
  const boe = (titulo, seccion = '1', departamento = 'Ministerio de Trabajo y Economía Social') => ({ titulo, seccion, departamento });
  const M = m;
  assert.ok(M.esCandidata(boe('Real Decreto 1/2027, por el que se fija el salario mínimo interprofesional para 2027.'), 'boe'));
  assert.ok(M.esCandidata(boe('Orden ISM/1/2027, por la que se desarrollan las normas de cotización a la Seguridad Social.', '1', 'Ministerio de Inclusión, Seguridad Social y Migraciones'), 'boe'));
  assert.ok(M.esCandidata(boe('Resolución por la que se registra y publica el Convenio colectivo estatal de oficinas y despachos.', '3'), 'boe'));
  assert.ok(!M.esCandidata(boe('Resolución por la que se registra y publica el Convenio colectivo de Empresa Ficticia, SL.', '3'), 'boe'));
  assert.ok(!M.esCandidata(boe('Orden por la que se nombra a la directora general de Trabajo.'), 'boe'));
  assert.ok(M.esSoloEmpleadores('Se modifica el registro de jornada de los trabajadores por cuenta ajena'));
  assert.ok(!M.esSoloEmpleadores('Salario mínimo interprofesional para 2027'));        // también cuenta para la tarifa plana de autónomos
  assert.ok(!M.esSoloEmpleadores('Cotización de los trabajadores autónomos'));
  const n = M.clasificarSinIA({ titulo: 'Real Decreto 2/2027, por el que se regula el registro de jornada.', fuente_id: 'boe' });
  assert.equal(n.categoria, 'laboral');
  assert.equal(n.solo_con_empleados, true);
  assert.ok(!M.afectaA(n, { forma_juridica: 'sl', comunidad_autonoma: 'Comunitat Valenciana', num_trabajadores: 0 }, []));
  assert.ok(M.afectaA(n, { forma_juridica: 'sl', comunidad_autonoma: 'Comunitat Valenciana', num_trabajadores: 3 }, []));
});

test('motor: reconoce la comunidad autónoma del departamento (BOE) o del convocante (BDNS)', () => {
  assert.equal(m.comunidadDe('COMUNITAT VALENCIANA'), 'Comunitat Valenciana');
  assert.equal(m.comunidadDe('COMUNIDAD AUTÓNOMA DE LA REGIÓN DE MURCIA'), 'Región de Murcia');
  assert.equal(m.comunidadDe('COMUNIDAD AUTÓNOMA DE ANDALUCÍA'), 'Andalucía');
  assert.equal(m.comunidadDe('COMUNIDAD DE MADRID'), 'Comunidad de Madrid');
  assert.equal(m.comunidadDe('EXTREMADURA'), 'Extremadura');
  assert.equal(m.comunidadDe('COMUNIDAD AUTÓNOMA DE CASTILLA-LA MANCHA'), 'Castilla-La Mancha');
  assert.equal(m.comunidadDe('MINISTERIO DE HACIENDA'), null);
  assert.equal(m.comunidadDe('JEFATURA DEL ESTADO'), null);
});

test('motor: leyes autonómicas del BOE: entran las fiscales y se marcan con su comunidad', () => {
  const datos = { data: { sumario: { diario: [{ seccion: [{ codigo: '1', departamento: [
    { nombre: 'COMUNITAT VALENCIANA', item: [
      { identificador: 'BOE-A-2026-0101', titulo: 'Ley 9/2026, de 20 de noviembre, de medidas fiscales, de gestión administrativa y financiera, y de organización de la Generalitat.' },
      { identificador: 'BOE-A-2026-0102', titulo: 'Ley 10/2026, de 20 de noviembre, de declaración del parque natural de la Sierra.' }] },
    { nombre: 'COMUNIDAD AUTÓNOMA DE LA REGIÓN DE MURCIA', item: { identificador: 'BOE-A-2026-0103', titulo: 'Ley 4/2026, por la que se modifica el Impuesto sobre Sucesiones y Donaciones.' } }] }] }] } } };
  const it = m.itemsBoeJson(datos, '2026-12-01');
  assert.deepEqual(it.map((x) => x.comunidad), ['Comunitat Valenciana', 'Comunitat Valenciana', 'Región de Murcia']);
  assert.deepEqual(it.filter((x) => m.esCandidata(x, 'boe')).map((x) => x.identificador), ['BOE-A-2026-0101', 'BOE-A-2026-0103']);
  const n = m.clasificarSinIA({ fuente_id: 'boe', titulo: it[0].titulo, texto: it[0].texto, ambito_territorial: 'Comunitat Valenciana' });
  assert.deepEqual(n.comunidades, ['Comunitat Valenciana']);
  assert.match(n.resumen, /Publicado en el BOE \(Comunitat Valenciana\)/);
  assert.match(n.resumen, /solo afecta a quien tiene allí su domicilio fiscal/);
  assert.equal(m.afectaA(n, { forma_juridica: 'autonomo', comunidad_autonoma: 'Comunidad de Madrid' }, []), false);
  assert.equal(m.afectaA(n, { forma_juridica: 'autonomo', comunidad_autonoma: 'Comunitat Valenciana' }, []), true);
});

test('motor: ayudas autonómicas de la BDNS para empresas y autónomos', () => {
  const datos = { content: [
    { id: 1, numeroConvocatoria: '900001', descripcion: 'Ayudas para la digitalización de pymes y autónomos del comercio', fechaRecepcion: '2026-12-03', nivel1: 'AUTONOMICA', nivel2: 'REGIÓN DE MURCIA', nivel3: 'INSTITUTO DE FOMENTO' },
    { id: 2, numeroConvocatoria: '900002', descripcion: 'Subvenciones a asociaciones vecinales', fechaRecepcion: '2026-12-03', nivel1: 'AUTONOMICA', nivel2: 'ANDALUCÍA', nivel3: 'CONSEJERÍA' },
    { id: 3, numeroConvocatoria: '900003', descripcion: 'Ayudas a empresas del sector turístico', fechaRecepcion: '2026-12-03', nivel1: 'LOCAL', nivel2: 'VALENCIA', nivel3: 'AYUNTAMIENTO DE X' },
    { id: 4, numeroConvocatoria: '900004', descripcion: 'Ayudas a pymes industriales', fechaRecepcion: '2026-12-02', nivel1: 'ESTATAL', nivel2: 'MINISTERIO DE INDUSTRIA', nivel3: 'DG' }
  ], last: true };
  const it = m.itemsBdns(datos);
  assert.equal(it[0].url, 'https://www.infosubvenciones.es/bdnstrans/GE/es/convocatorias/900001');
  assert.equal(it[0].comunidad, 'Región de Murcia');
  assert.deepEqual(it.filter((x) => m.esCandidata(x, 'bdns')).map((x) => x.identificador), ['900001']);
  const n = m.clasificarSinIA({ fuente_id: 'bdns', titulo: it[0].titulo, texto: it[0].texto, ambito_territorial: 'Región de Murcia' });
  assert.equal(n.categoria, 'ayudas');
  assert.deepEqual(n.comunidades, ['Región de Murcia']);
  assert.match(n.resumen, /Base de Datos Nacional de Subvenciones/);
});

test('motor: lee el canal Atom del BOJA', () => {
  const xml = `<feed><entry><title>Orden de 25 de noviembre de 2026, por la que se aprueban las bases reguladoras de ayudas a personas trabajadoras autónomas</title>
    <link href="http://www.juntadeandalucia.es/boja/2026/232/1.html"/><id>http://www.juntadeandalucia.es/boja/2026/232/1.html</id><updated>2026-12-01T00:00:00Z</updated>
    <content type="xhtml"><div><p>Boletín: BOJA nº 232 de 2026</p><p>Organismo: Consejería de Empleo</p><p>Administración: 1. Disposiciones generales</p></div></content></entry></feed>`;
  const [e] = m.parsearAtom(xml, 'Andalucía');
  assert.equal(e.fecha, '2026-12-01');
  assert.equal(e.comunidad, 'Andalucía');
  assert.equal(e.departamento, 'Consejería de Empleo');
  assert.ok(m.esCandidata(e, 'boja'));
  const n = m.clasificarSinIA({ fuente_id: 'boja', titulo: e.titulo, texto: e.texto, ambito_territorial: 'Andalucía' });
  assert.equal(n.categoria, 'ayudas');
  assert.match(n.resumen, /boletín oficial de Andalucía/);
});
