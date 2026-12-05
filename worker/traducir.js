/*
 * Traducción automática al inglés · Negocios con Claridad
 * ------------------------------------------------------
 * POST /api/traducir  { textos: ["...", ...], a: "en" }  →  { traducciones: ["...", null, ...] }
 *
 * Traduce el contenido que cambia (noticias del BOE y la AEAT, estrategias, subvenciones,
 * notas de la asesora) cuando un cliente o la asesora eligen inglés. Usa la IA gratuita de
 * Cloudflare (Workers AI, plan Free: al llegar al límite del día se corta, nunca cobra).
 *
 * Cada texto se traduce UNA sola vez: el resultado se guarda en la tabla traducciones de D1
 * (por la huella SHA-256 del texto) y las siguientes veces se lee de ahí sin gastar cupo.
 * Tope diario de caracteres nuevos (TRADUCCION_LIMITE_DIARIO) para que la traducción no deje
 * sin cupo a las preguntas del asistente.
 */
import { MODELO } from './asistente.js';

export const MAX_TEXTOS = 25;
export const MAX_CARACTERES = 4000;          // por texto
const LOTE_CARACTERES = 6000;                 // por llamada a la IA
export const LIMITE_DIARIO = 60000;          // caracteres nuevos al día (≈ 20 noticias largas)

export const INSTRUCCIONES_TRADUCCION = `You are a professional translator for a Spanish tax and accounting firm in Valencia.
Translate each Spanish text into clear, natural English for business clients.
Rules:
- Keep the meaning exactly. Do not add, explain or summarise anything.
- Keep numbers, amounts, percentages, dates, URLs and article numbers as they are, but write amounts in English style (1.250,50 € → €1,250.50; 7,5 % → 7.5%).
- "modelo 303" → "Form 303". Keep official Spanish names of laws, bodies and taxes in Spanish and add the English in brackets the first time when useful (e.g. "IRPF (personal income tax)", "Agencia Tributaria (Spanish Tax Agency)", "BOE (Official State Gazette)").
- Keep people's and companies' names unchanged.
- The answer must contain ONLY the translations, each one wrapped in the same tag as the input: <t id="N">translation</t>.`;

/** Limpia y valida la lista de textos recibida. */
export function validarTextos(textos) {
  if (!Array.isArray(textos) || !textos.length) return { error: 'No hay textos que traducir.' };
  if (textos.length > MAX_TEXTOS) return { error: `Como mucho ${MAX_TEXTOS} textos por petición.` };
  const limpios = textos.map((t) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim() : ''));
  if (limpios.some((t) => t.length > MAX_CARACTERES)) return { error: `Cada texto puede tener como mucho ${MAX_CARACTERES} caracteres.` };
  return { textos: limpios };
}

/** Agrupa los textos en lotes que caben en una llamada a la IA. */
export function lotes(textos, max = LOTE_CARACTERES) {
  const res = [];
  let actual = [], tam = 0;
  textos.forEach((t, i) => {
    if (actual.length && tam + t.length > max) { res.push(actual); actual = []; tam = 0; }
    actual.push(i); tam += t.length;
  });
  if (actual.length) res.push(actual);
  return res;
}

const escapar = (s) => s.replace(/</g, '‹').replace(/>/g, '›');

export function mensajeLote(textos) {
  return textos.map((t, i) => `<t id="${i + 1}">${escapar(t)}</t>`).join('\n');
}

/** Lee la respuesta de la IA: <t id="N">…</t>. Devuelve una lista con null donde falte. */
export function leerLote(respuesta, n) {
  const res = new Array(n).fill(null);
  const texto = String(respuesta || '');
  for (const m of texto.matchAll(/<t id="?(\d+)"?>([\s\S]*?)<\/t>/g)) {
    const i = Number(m[1]) - 1;
    const v = m[2].trim();
    if (i >= 0 && i < n && v) res[i] = v.replace(/‹/g, '<').replace(/›/g, '>');
  }
  if (n === 1 && !res[0] && texto.trim() && !/<t\b/.test(texto)) res[0] = texto.trim();
  return res;
}

export async function huella(texto, a) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${a}|${texto}`));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function textoRespuesta(r) {
  if (!r) return '';
  if (typeof r.response === 'string') return r.response;
  const c = r.choices && r.choices[0];
  if (c && c.message && typeof c.message.content === 'string') return c.message.content;
  return '';
}

/**
 * Traduce los textos usando la caché de D1 y, para los que falten, la IA.
 * env necesita DB (D1) y AI (Workers AI); LIMITES (KV) para el tope diario.
 */
export async function traducir(env, textos, a = 'en', hoy = new Date().toISOString().slice(0, 10)) {
  const res = new Array(textos.length).fill(null);
  const huellas = await Promise.all(textos.map((t) => huella(t, a)));
  const pedir = [];
  // 1) Caché en D1
  // (si la tabla aún no existe, se traduce igual pero sin guardar)
  let conCache = !!env.DB;
  if (conCache) {
    try {
      const unicas = [...new Set(huellas)];
      for (let i = 0; i < unicas.length; i += 50) {
        const parte = unicas.slice(i, i + 50);
        const { results } = await env.DB.prepare(`SELECT huella, texto FROM traducciones WHERE huella IN (${parte.map(() => '?').join(',')})`).bind(...parte).all();
        const mapa = new Map((results || []).map((r) => [r.huella, r.texto]));
        huellas.forEach((h, k) => { if (mapa.has(h)) res[k] = mapa.get(h); });
      }
    } catch (e) { console.error('traducir caché', String(e && e.message || e)); conCache = false; }
  }
  textos.forEach((t, k) => { if (res[k] == null && t) pedir.push(k); });
  if (!pedir.length) return { traducciones: res, nuevas: 0 };
  if (!env.AI) return { traducciones: res, nuevas: 0, aviso: 'La traducción automática no está activada.' };

  // 2) Tope diario de caracteres nuevos
  const limite = Number(env.TRADUCCION_LIMITE_DIARIO) || LIMITE_DIARIO;
  const kDia = `trad:${hoy}`;
  const usados = env.LIMITES ? Number(await env.LIMITES.get(kDia)) || 0 : 0;
  // Sin repetir: si el mismo texto viene dos veces, se traduce una
  const porTexto = new Map();
  for (const k of pedir) { if (!porTexto.has(textos[k])) porTexto.set(textos[k], []); porTexto.get(textos[k]).push(k); }
  let distintos = [...porTexto.keys()];
  let total = 0;
  distintos = distintos.filter((t) => (total + t.length <= limite - usados ? ((total += t.length), true) : false));
  if (!distintos.length) return { traducciones: res, nuevas: 0, aviso: 'Se ha llegado al límite gratuito de traducciones de hoy. Mañana se traduce el resto.' };

  // 3) IA por lotes
  const nuevas = [];
  for (const lote of lotes(distintos)) {
    const ts = lote.map((i) => distintos[i]);
    let salida = [];
    try {
      const r = await env.AI.run(MODELO, {
        messages: [{ role: 'system', content: INSTRUCCIONES_TRADUCCION }, { role: 'user', content: mensajeLote(ts) }],
        max_completion_tokens: Math.min(4000, Math.ceil(ts.join('').length / 2.2) + 200), temperature: 0.1,
        chat_template_kwargs: { enable_thinking: false }
      });
      salida = leerLote(textoRespuesta(r), ts.length);
    } catch (e) {
      console.error('traducir IA', String(e && e.message || e));
      break;          // cupo agotado o IA no disponible: se devuelve lo que haya
    }
    salida.forEach((en, j) => {
      if (!en) return;
      for (const k of porTexto.get(ts[j])) res[k] = en;
      nuevas.push([ts[j], en]);
    });
  }

  // 4) Guardar en la caché y sumar al contador del día
  if (nuevas.length) {
    if (conCache) {
      const sentencias = await Promise.all(nuevas.map(async ([es, en]) => env.DB.prepare('INSERT OR IGNORE INTO traducciones (huella, idioma, texto) VALUES (?, ?, ?)')
        .bind(await huella(es, a), a, en)));
      await env.DB.batch(sentencias).catch((e) => console.error('traducir guardar', String(e && e.message || e)));
    }
    if (env.LIMITES) await env.LIMITES.put(kDia, String(usados + nuevas.reduce((s, [es]) => s + es.length, 0)), { expirationTtl: 2 * 86400 });
  }
  return { traducciones: res, nuevas: nuevas.length };
}
