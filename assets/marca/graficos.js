/*
 * Gráficos y ayudas al pasar el ratón · Negocios con Claridad
 * -----------------------------------------------------------
 * Piezas visuales compartidas por el CRM y el portal del cliente:
 *   · dona()  → reparto de un total (en qué se va el dinero, impuestos por tipo, salud de los indicadores);
 *   · pila()  → barra al 100 % (de cada 100 € vendidos, cómo se financia el negocio);
 *   · tip()   → atributos de la ayuda flotante que sale al pasar el ratón o tocar con el dedo.
 * Todo se dibuja con SVG y CSS propios: sin librerías externas y sin coste.
 * Los colores salen de la marca (azul noche y oro) y están en cristal.css.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Graficos = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ESC = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Paleta de marca: azules noche, oro y grises azulados (se alternan claro/oscuro para distinguir vecinos)
  const PALETA = ['#0b1a30', '#d4af37', '#3b6ea5', '#b89225', '#8fa9c9', '#f3d06b', '#1e3a5f', '#94a3b8'];
  const SEMAFORO = { verde: '#16a34a', ambar: '#f59e0b', rojo: '#dc2626', gris: '#cbd5e1' };

  /**
   * Atributos de la ayuda flotante. titulo: primera línea en negrita; lineas: resto.
   * Las líneas van separadas por «|» y se traducen una a una si el portal está en inglés.
   */
  function tip(titulo, lineas) {
    const l = (lineas || []).filter((x) => x != null && x !== '').map((x) => String(x).replace(/\|/g, '/'));
    return ` data-tip-t="${ESC(titulo)}" data-tip="${ESC(l.join('|'))}" tabindex="0"`;
  }

  const pct = (v) => (v * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %';
  const corto = (v) => (Math.abs(v) >= 10000 ? (v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' mil €' : eur(v));
  const eur = (v) => (Number(v) || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });

  /**
   * Dona con leyenda. segmentos: [{ nombre, valor, color?, lineas? }]
   * op: { titulo, centro, sub, total (texto de «del total»), formato: 'eur' | 'num' }
   */
  function dona(segmentos, op = {}) {
    const seg = segmentos.filter((s) => Number(s.valor) > 0);
    const total = seg.reduce((a, s) => a + Number(s.valor), 0);
    if (!total) return '';
    const R = 70, r = 46, C = 90;
    let ang = -Math.PI / 2;
    const f = op.formato === 'num' ? (v) => Math.round(v).toLocaleString('es-ES') : eur;
    const arcos = seg.map((s, i) => {
      const color = s.color || PALETA[i % PALETA.length];
      const frac = Number(s.valor) / total;
      const a0 = ang, a1 = ang + frac * Math.PI * 2 - (seg.length > 1 ? 0.012 : 0);
      ang += frac * Math.PI * 2;
      const lineas = s.lineas || [f(s.valor), `${pct(frac)} ${op.total || 'del total'}`];
      const t = tip(s.nombre, lineas);
      if (seg.length === 1) return `<g class="seg"${t}><circle cx="${C}" cy="${C}" r="${(R + r) / 2}" fill="none" stroke="${color}" stroke-width="${R - r}"></circle></g>`;
      const p = (rad, a) => `${(C + rad * Math.cos(a)).toFixed(2)},${(C + rad * Math.sin(a)).toFixed(2)}`;
      const grande = a1 - a0 > Math.PI ? 1 : 0;
      return `<g class="seg"${t}><path fill="${color}" d="M${p(R, a0)} A${R},${R} 0 ${grande} 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${grande} 0 ${p(r, a0)} Z"></path></g>`;
    }).join('');
    const valorLey = op.leyenda === 'valor' ? (s) => f(s.valor) : (s) => pct(Number(s.valor) / total);
    const leyenda = seg.map((s, i) => `<li${tip(s.nombre, s.lineas || [f(s.valor), `${pct(Number(s.valor) / total)} ${op.total || 'del total'}`])}><i style="background:${s.color || PALETA[i % PALETA.length]}"></i><span class="ley-n">${ESC(s.nombre)}</span><span class="ley-v">${ESC(valorLey(s))}</span></li>`).join('');
    return `<figure class="g-dona">${op.titulo ? `<figcaption>${ESC(op.titulo)}</figcaption>` : ''}<div class="g-dona-cuerpo">` +
      `<svg viewBox="0 0 180 180" role="img" aria-label="${ESC(op.titulo || '')}">${arcos}` +
      `<text x="${C}" y="${C + 2}" text-anchor="middle" class="g-centro">${ESC(op.centro != null ? op.centro : corto(total))}</text>` +
      (op.sub ? `<text x="${C}" y="${C + 20}" text-anchor="middle" class="g-sub">${ESC(op.sub)}</text>` : '') +
      `</svg><ul class="g-leyenda">${leyenda}</ul></div></figure>`;
  }

  /**
   * Barra al 100 % con sus partes. partes: [{ nombre, valor, color?, lineas? }]
   * op: { titulo, unidad: '€' (de cada 100 €) | '%' }
   */
  function pila(partes, op = {}) {
    const ps = partes.filter((p) => Number(p.valor) > 0);
    const total = ps.reduce((a, p) => a + Number(p.valor), 0);
    if (!total) return '';
    const etq = (v) => (op.unidad === '€' ? `${Math.round(v)} €` : `${Math.round(v)} %`);
    const trozos = ps.map((p, i) => {
      const w = (Number(p.valor) / total) * 100;
      return `<div class="g-pila-trozo" style="width:${w.toFixed(2)}%;background:${p.color || PALETA[i % PALETA.length]}"${tip(p.nombre, p.lineas || [etq(p.valor)])}>${w >= 9 ? `<span>${ESC(etq(p.valor))}</span>` : ''}</div>`;
    }).join('');
    const leyenda = ps.map((p, i) => `<li><i style="background:${p.color || PALETA[i % PALETA.length]}"></i>${ESC(p.nombre)} <strong>${ESC(etq(p.valor))}</strong></li>`).join('');
    return `<figure class="g-pila">${op.titulo ? `<figcaption>${ESC(op.titulo)}</figcaption>` : ''}<div class="g-pila-barra">${trozos}</div><ul class="g-leyenda en-linea-ley">${leyenda}</ul></figure>`;
  }

  /** Dona de salud: cuántos indicadores están en verde, ámbar y rojo. lista: Ratios.calcular() */
  function salud(lista) {
    const c = { verde: 0, ambar: 0, rojo: 0, gris: 0 };
    lista.filter((r) => r.valor != null).forEach((r) => { c[c[r.semaforo] != null ? r.semaforo : 'gris']++; });
    const n = c.verde + c.ambar + c.rojo + c.gris;
    if (!n) return '';
    const nombres = { verde: 'Van bien', ambar: 'A vigilar', rojo: 'A mejorar', gris: 'Sin referencia' };
    return dona(['verde', 'ambar', 'rojo', 'gris'].map((k) => ({ nombre: nombres[k], valor: c[k], color: SEMAFORO[k], lineas: [`${c[k]} de ${n} indicadores`] })),
      { titulo: 'Salud de tus indicadores', centro: `${c.verde}/${n}`, sub: 'van bien', formato: 'num', leyenda: 'valor' });
  }

  // ---------------------------------------------------------------------------
  // Ayuda flotante (solo en el navegador)
  // ---------------------------------------------------------------------------
  function iniciarAyudas() {
    if (typeof document === 'undefined' || document.getElementById('g-tip')) return;
    const caja = document.createElement('div');
    caja.id = 'g-tip';
    caja.className = 'g-tip';
    caja.setAttribute('role', 'tooltip');
    caja.setAttribute('data-sin-traducir', '');
    document.body.appendChild(caja);
    let activo = null;
    const traducir = (s) => {
      const I = typeof window !== 'undefined' && window.Idioma;
      if (!I || I.idioma() !== 'en') return s;
      const r = I.tr(s);
      return r == null ? I.num(s) : r;
    };
    function mostrar(el, x, y) {
      activo = el;
      const t = el.getAttribute('data-tip-t') || '';
      const l = (el.getAttribute('data-tip') || '').split('|').filter(Boolean);
      caja.innerHTML = (t ? `<strong>${ESC(traducir(t))}</strong>` : '') + l.map((s) => `<span>${ESC(traducir(s))}</span>`).join('');
      caja.classList.add('visible');
      colocar(x, y, el);
      el.classList.add('g-activo');
    }
    function colocar(x, y, el) {
      if (x == null) { const b = el.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top; }
      const w = caja.offsetWidth, h = caja.offsetHeight, m = 12;
      let left = x - w / 2, top = y - h - m;
      if (top < 8) top = y + m + 8;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      caja.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    }
    function ocultar() {
      if (activo) activo.classList.remove('g-activo');
      activo = null;
      caja.classList.remove('visible');
    }
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      const el = e.target.closest && e.target.closest('[data-tip-t]');
      if (el) mostrar(el, e.clientX, e.clientY); else if (activo) ocultar();
    });
    document.addEventListener('pointermove', (e) => { if (activo && e.pointerType !== 'touch') colocar(e.clientX, e.clientY, activo); });
    document.addEventListener('click', (e) => {
      const el = e.target.closest && e.target.closest('[data-tip-t]');
      if (el && el !== activo) mostrar(el, e.clientX, e.clientY); else if (!el || el === activo) ocultar();
    });
    document.addEventListener('focusin', (e) => { const el = e.target.closest && e.target.closest('[data-tip-t]'); if (el) mostrar(el); });
    document.addEventListener('focusout', ocultar);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') ocultar(); });
    window.addEventListener('scroll', ocultar, { passive: true });
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarAyudas); else iniciarAyudas();
  }

  return { tip, dona, pila, salud, PALETA, SEMAFORO, ESC };
});
