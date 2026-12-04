// Pruebas del servidor de la web (worker/): IA gratuita del portal y subvenciones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../worker/asistente.js';
import * as S from '../worker/subvenciones.js';
import * as F from '../supabase/functions/asistente/index.ts';

test('asistente: el contexto no lleva nombre, NIF, dirección ni teléfono', () => {
  const ctx = A.construirContexto({ cliente: { razon_social: 'Bar Pepe SL', nif: 'B12345678', direccion: 'Calle Mayor 1', telefono: '600000000', forma_juridica: 'sl', comunidad_autonoma: 'Comunitat Valenciana' },
    estados: [{ periodo: '2025', fecha_cierre: '2025-12-31', importe_neto_cifra_negocios: 100000 }], ratios: [{ periodo: '2025', ratio: 'liquidez', valor: 1.2, semaforo: 'ambar' }] }, '2026-12-04');
  for (const x of ['Bar Pepe', 'B12345678', 'Calle Mayor', '600000000']) assert.ok(!ctx.includes(x), x);
  assert.match(ctx, /Sociedad Limitada/);
  assert.match(ctx, /Liquidez general: 1,20 \(a vigilar; recomendable: Entre 1,5 y 2/);
});

test('asistente: rangos y nombres de indicadores iguales que en la función anterior', () => {
  assert.deepEqual(A.RATIOS, F.RATIOS);
  assert.deepEqual(A.REFERENCIAS, F.REFERENCIAS);
});

test('asistente: topes por cliente y por día', () => {
  const t = A.topes({});
  assert.deepEqual(t, { mes: 20, diaTotal: 150 });
  assert.deepEqual(A.topes({ ASISTENTE_LIMITE_MENSUAL: '5', ASISTENTE_LIMITE_DIARIO_TOTAL: ' ' }), { mes: 5, diaTotal: 150 });
  assert.deepEqual(A.comprobarTopes({ mes: 3, diaTotal: 10 }, t), { restantes: 16 });
  assert.match(A.comprobarTopes({ mes: 20, diaTotal: 10 }, t).error, /tus 20 preguntas/);
  assert.match(A.comprobarTopes({ mes: 0, diaTotal: 150 }, t).error, /máximo de preguntas de hoy/);
});

test('asistente: lee la respuesta de Workers AI en sus dos formatos', () => {
  assert.equal(A.textoRespuesta({ response: 'hola' }), 'hola');
  assert.equal(A.textoRespuesta({ choices: [{ message: { content: 'adiós' } }] }), 'adiós');
  assert.equal(A.textoRespuesta(null), '');
  assert.equal(A.limpiarRespuesta('<think>bla</think> Respuesta'), 'Respuesta');
});

test('asistente: bloques de noticia y subvenciones recortados y marcados como datos', () => {
  const n = A.bloqueNoticia({ titulo: 'Nuevo SMI', resumen: 'x'.repeat(5000), categoria: 'laboral', fuente_url: 'https://www.boe.es/a' });
  assert.match(n, /^<noticia>/); assert.ok(n.length < 3200);
  assert.equal(A.bloqueNoticia({}), '');
  const s = A.bloqueSubvenciones([{ titulo: 'Ayudas pymes', ambito: 'Estatal', organismo: 'Ministerio', fecha: '2026-12-01', url: 'https://u' }], { titulo: 'Kit', organismo: 'Red.es', url: 'https://k' });
  assert.match(s, /Convocatoria por la que pregunta: Kit/); assert.match(s, /- Ayudas pymes · Estatal/);
  assert.equal(A.bloqueSubvenciones([], null), '');
});

test('asistente: el historial alterna turnos y termina con la pregunta nueva', () => {
  const m = A.prepararMensajes([{ rol: 'asistente', texto: 'hola' }, { rol: 'cliente', texto: 'a' }, { rol: 'asistente', texto: 'b' }], '¿y ahora?');
  assert.deepEqual(m.map((x) => x.role), ['user', 'assistant', 'user']);
  assert.equal(m.at(-1).content, '¿y ahora?');
});

const bdns = { content: [
  { numeroConvocatoria: '1', descripcion: 'AYUDAS PARA LA DIGITALIZACIÓN DE PYMES', fechaRecepcion: '2026-12-03', nivel1: 'AUTONOMICA', nivel2: 'COMUNITAT VALENCIANA', nivel3: 'IVACE' },
  { numeroConvocatoria: '2', descripcion: 'Subvenciones para la contratación indefinida por pymes', fechaRecepcion: '2026-12-02', nivel1: 'AUTONOMICA', nivel2: 'REGIÓN DE MURCIA', nivel3: 'SEF' },
  { numeroConvocatoria: '3', descripcion: 'Subvención directa a la Fundación Gala', fechaRecepcion: '2026-12-04', nivel1: 'ESTADO', nivel2: 'MINISTERIO DE CULTURA', nivel3: 'DG' },
  { numeroConvocatoria: '4', descripcion: 'Ayudas a autónomos para la inversión en eficiencia energética', fechaRecepcion: '2026-12-01', nivel1: 'ESTADO', nivel2: 'MINISTERIO DE INDUSTRIA', nivel3: 'IDAE' },
  { numeroConvocatoria: '5', descripcion: 'Ayudas a ayuntamientos para empresas locales', fechaRecepcion: '2026-12-04', nivel1: 'AUTONOMICA', nivel2: 'COMUNITAT VALENCIANA', nivel3: 'X' }
] };

test('subvenciones: solo empresas y autónomos, estatales y de la comunidad del cliente', () => {
  const c = S.convocatorias(bdns);
  assert.equal(c[0].titulo, 'Ayudas para la digitalización de pymes');
  assert.equal(c[0].ambito, 'Comunitat Valenciana');
  assert.equal(c[0].url, 'https://www.infosubvenciones.es/bdnstrans/GE/es/convocatorias/1');
  const r = S.filtrar(c, c, 'Valencia', 40, '2026-12-04');
  assert.equal(r.comunidad, 'Comunitat Valenciana');
  assert.deepEqual(r.autonomicas.map((x) => x.id), ['1']);
  assert.deepEqual(r.estatales.map((x) => x.id), ['4']);
  assert.deepEqual(S.filtrar(c, c, '', 40, '2026-12-04').autonomicas, []);
  assert.deepEqual(S.filtrar(c, c, 'Región de Murcia', 40, '2026-12-04').autonomicas.map((x) => x.id), ['2']);
});

test('subvenciones: dirección de búsqueda y comunidades', () => {
  assert.equal(S.urlBdns('A', 'autónomos', 150), 'https://www.infosubvenciones.es/bdnstrans/api/convocatorias/busqueda?page=0&pageSize=150&tipoAdministracion=A&descripcion=aut%C3%B3nomos&descripcionTipoBusqueda=1&order=fechaRecepcion&direccion=desc');
  assert.equal(S.comunidadDe('COMUNIDAD AUTÓNOMA DE LA REGIÓN DE MURCIA'), 'Región de Murcia');
  assert.equal(S.comunidadDe('MINISTERIO DE HACIENDA'), null);
  assert.ok(S.encaja('Ayudas para la hostelería y restauración', S.palabrasActividad(['Restauración y hostelería'])));
});

test('subvenciones: fuera cooperación exterior, concesiones directas a una entidad y convocatorias antiguas', () => {
  const c = S.convocatorias({ content: [
    { numeroConvocatoria: '10', descripcion: 'Bolivia. 2026. Hacia la digitalización del sector justicia', fechaRecepcion: '2026-11-01', nivel1: 'ESTADO', nivel2: 'MINISTERIO DE ASUNTOS EXTERIORES, UNIÓN EUROPEA Y COOPERACIÓN', nivel3: 'AECID' },
    { numeroConvocatoria: '11', descripcion: 'Concesión directa de un anticipo reembolsable a la unión temporal de empresas X', fechaRecepcion: '2026-11-01', nivel1: 'ESTADO', nivel2: 'MINISTERIO DE INDUSTRIA Y TURISMO', nivel3: 'DG' },
    { numeroConvocatoria: '12', descripcion: 'Ayudas a autónomos afectados por la DANA', fechaRecepcion: '2024-11-01', nivel1: 'ESTADO', nivel2: 'MINISTERIO DE HACIENDA', nivel3: 'AEAT' },
    { numeroConvocatoria: '13', descripcion: 'Ayudas a empresas innovadoras (CDTI) 2026', fechaRecepcion: '2026-10-01', nivel1: 'ESTADO', nivel2: 'MINISTERIO DE CIENCIA', nivel3: 'CDTI' }
  ] });
  assert.deepEqual(S.filtrar(c, [], '', 40, '2026-12-04').estatales.map((x) => x.id), ['13']);
});
