// Proxy seguro hacia Gemini para el "Estratega IA".
// La clave NUNCA va en el HTML: configúrala en Netlify → Site configuration →
// Environment variables → GEMINI_API_KEY (y opcionalmente GEMINI_MODEL).
const MODELO_POR_DEFECTO = 'gemini-2.5-flash';
const CABECERAS = { 'Content-Type': 'application/json; charset=utf-8' };
const res = (statusCode, body) => ({ statusCode, headers: CABECERAS, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return res(405, { error: 'Método no permitido' });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res(503, { error: 'sin_clave', mensaje: 'El asistente IA no está configurado: falta GEMINI_API_KEY en Netlify.' });

  let datos;
  try { datos = JSON.parse(event.body || '{}'); } catch (e) { return res(400, { error: 'JSON inválido' }); }
  const prompt = String(datos.prompt || '').slice(0, 12000);
  const sistema = String(datos.sistema || '').slice(0, 6000);
  if (!prompt.trim()) return res(400, { error: 'Falta la consulta' });

  const modelo = process.env.GEMINI_MODEL || MODELO_POR_DEFECTO;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    systemInstruction: { parts: [{ text: sistema }] },
    generationConfig: { temperature: 0.4, maxOutputTokens: 4096 }
  };

  const esperas = [800, 2000];
  for (let intento = 0; intento <= esperas.length; intento++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(payload) });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      if (!r.ok) return res(502, { error: 'gemini', mensaje: data?.error?.message || `HTTP ${r.status}` });
      const texto = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      if (!texto) throw new Error('Respuesta vacía');
      return res(200, { texto, modelo });
    } catch (e) {
      if (intento === esperas.length) return res(502, { error: 'gemini', mensaje: String(e.message || e) });
      await new Promise((ok) => setTimeout(ok, esperas[intento]));
    }
  }
};
