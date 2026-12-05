// Página de copia única de datos de Supabase (M4). Ver worker/api/importar.js.
(() => {
  const $ = (s) => document.querySelector(s);
  const api = async (ruta, cuerpo) => {
    const r = await fetch('/api/' + ruta, { method: 'POST', headers: { 'X-NCC': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && (j.error.message || j.error)) || ('Error ' + r.status));
    return j.data;
  };
  const estado = (clase, texto) => { const e = $('#estado'); e.className = 'aviso ' + clase; e.textContent = texto; };

  // Lector de CSV (comillas dobles, saltos de línea dentro de los campos).
  function leerCsv(texto) {
    const filas = []; let fila = [], campo = '', i = 0, comillas = false;
    texto = texto.replace(/^﻿/, '');
    while (i < texto.length) {
      const ch = texto[i];
      if (comillas) {
        if (ch === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false; }
        else campo += ch;
      } else if (ch === '"') comillas = true;
      else if (ch === ',') { fila.push(campo); campo = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && texto[i + 1] === '\n') i++;
        fila.push(campo); filas.push(fila); fila = []; campo = '';
      } else campo += ch;
      i++;
    }
    if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
    return filas.filter((f) => f.length > 1 || f[0] !== '');
  }

  async function inicio() {
    try {
      await api('importar/contar');
      estado('info', 'Sesión correcta. Elige el archivo.');
      $('#archivo').disabled = false;
    } catch (e) {
      estado('ko', 'Primero entra en el CRM nuevo (con tu código de doble factor) en esta misma ventana y vuelve a abrir esta página. Detalle: ' + e.message);
    }
  }
  $('#archivo').addEventListener('change', () => { $('#copiar').disabled = !$('#archivo').files.length; });

  $('#copiar').addEventListener('click', async () => {
    $('#copiar').disabled = true; $('#archivo').disabled = true;
    try {
      const filas = leerCsv(await $('#archivo').files[0].text());
      const cab = filas.shift().map((x) => x.trim().toLowerCase());
      const iT = cab.indexOf('tabla'), iN = cab.indexOf('filas'), iD = cab.indexOf('datos');
      if (iT < 0 || iD < 0) throw new Error('El archivo no tiene las columnas tabla, filas y datos. ¿Es el CSV de la consulta de exportación?');
      const tablas = filas.map((f) => ({ tabla: f[iT], esperadas: Number(f[iN]), datos: f[iD] ? JSON.parse(f[iD]) : null }));
      const usuarios = (tablas.find((x) => x.tabla === 'usuarios') || {}).datos || [];
      const asesoras = usuarios.filter((u) => u.rol === 'asesora').map((u) => u.id);
      const cuerpo = $('#tabla tbody'); cuerpo.innerHTML = ''; $('#tabla').hidden = false;
      const celdas = {};
      for (const t of tablas) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${t.tabla}</td><td class="n">${t.esperadas < 0 ? 'no existe' : t.esperadas}</td><td class="n">…</td><td></td>`;
        cuerpo.appendChild(tr); celdas[t.tabla] = tr.children;
      }
      for (const t of tablas) {
        if (!t.datos || !t.datos.length) { celdas[t.tabla][3].textContent = t.esperadas < 0 ? 'se omite' : 'vacía'; continue; }
        for (let i = 0; i < t.datos.length; i += 100) {
          celdas[t.tabla][3].textContent = `copiando ${Math.min(i + 100, t.datos.length)} de ${t.datos.length}…`;
          await api('importar/filas', { tabla: t.tabla, filas: t.datos.slice(i, i + 100), asesoras });
        }
        celdas[t.tabla][3].textContent = 'copiada';
      }
      const cuenta = await api('importar/contar');
      let dudas = 0;
      for (const t of tablas) {
        if (!(t.tabla in cuenta)) continue;
        const n = cuenta[t.tabla]; celdas[t.tabla][2].textContent = n;
        let esperado = t.esperadas;
        if (t.tabla === 'usuarios') esperado = (t.datos || []).filter((u) => u.rol !== 'asesora').length + 1;
        const bien = t.esperadas < 0 || n >= esperado;
        if (!bien) dudas++;
        celdas[t.tabla][3].textContent = bien ? '✓' : '⚠ faltan filas';
      }
      estado(dudas ? 'ko' : 'ok', dudas ? `Copia terminada, pero ${dudas} tabla(s) no cuadran. Avísame y lo reviso.` : 'Copia terminada: todo cuadra. Ya puedes volver al CRM nuevo y revisar tus clientes.');
    } catch (e) {
      estado('ko', 'No se pudo terminar la copia: ' + e.message + '. Puedes volver a intentarlo; no se duplica nada.');
    } finally { $('#copiar').disabled = false; $('#archivo').disabled = false; }
  });
  inicio();
})();
