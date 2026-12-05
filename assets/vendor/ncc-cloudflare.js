/*
 * Conexión de la web con Cloudflare · Negocios con Claridad
 * ---------------------------------------------------------
 * Imita la parte de la librería de Supabase que usan el CRM y el portal
 * (sb.from, sb.rpc, sb.auth, sb.storage, sb.functions), pero habla con el
 * servidor propio en Cloudflare (/api/...). Así el resto del código no cambia.
 *
 * Se activa solo si assets/config.js dice BACKEND: 'cloudflare'. Si no, la web
 * sigue usando Supabase como hasta ahora.
 *
 * La sesión va en una cookie que el navegador guarda y ningún script puede leer;
 * se borra al cerrar el navegador.
 */
(function () {
  'use strict';
  const cfg = window.NCC_CONFIG || {};
  if (cfg.BACKEND !== 'cloudflare') return;

  async function llamar(ruta, cuerpo, metodo = 'POST', extra = {}) {
    let r;
    try {
      r = await fetch('/api/' + ruta, {
        method: metodo,
        credentials: 'same-origin',
        headers: { 'X-NCC': '1', ...(cuerpo instanceof Blob ? {} : { 'Content-Type': 'application/json' }), ...extra },
        body: cuerpo === undefined ? undefined : (cuerpo instanceof Blob ? cuerpo : JSON.stringify(cuerpo))
      });
    } catch (e) {
      return { r: null, j: null, error: { message: 'Failed to fetch: no hay conexión con el servidor.' } };
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = j && j.error;
      const error = typeof e === 'object' && e ? { message: e.message || 'Error', code: e.code || String(r.status), status: r.status }
        : { message: e || ('Error ' + r.status), status: r.status };
      return { r, j, error };
    }
    return { r, j, error: null };
  }

  // -------------------------------------------------------------------------
  // Consultas: sb.from('tabla').select(...).eq(...).order(...)
  // -------------------------------------------------------------------------
  class Consulta {
    constructor(tabla) { this.p = { tabla, op: 'select', filtros: [], orden: [] }; this.modo = null; }
    select(columnas, opciones) {
      if (this.p.op === 'select') {
        this.p.columnas = columnas || '*';
        if (opciones && opciones.count) this.p.cuenta = opciones.count;
        if (opciones && opciones.head) this.p.head = true;
      } else this.p.devolver = columnas || true;
      return this;
    }
    insert(valores) { this.p.op = 'insert'; this.p.valores = valores; return this; }
    upsert(valores, opciones) { this.p.op = 'upsert'; this.p.valores = valores; if (opciones && opciones.onConflict) this.p.onConflict = opciones.onConflict; return this; }
    update(valores) { this.p.op = 'update'; this.p.valores = valores; return this; }
    delete() { this.p.op = 'delete'; return this; }
    _f(col, op, valor) { this.p.filtros.push([col, op, valor]); return this; }
    eq(c, v) { return this._f(c, 'eq', v); }
    neq(c, v) { return this._f(c, 'neq', v); }
    gt(c, v) { return this._f(c, 'gt', v); }
    gte(c, v) { return this._f(c, 'gte', v); }
    lt(c, v) { return this._f(c, 'lt', v); }
    lte(c, v) { return this._f(c, 'lte', v); }
    like(c, v) { return this._f(c, 'like', v); }
    ilike(c, v) { return this._f(c, 'ilike', v); }
    in(c, v) { return this._f(c, 'in', v); }
    is(c, v) { return this._f(c, 'is', v); }
    contains(c, v) { return this._f(c, 'contains', v); }
    match(obj) { Object.entries(obj || {}).forEach(([c, v]) => this._f(c, 'eq', v)); return this; }
    not(c, op, v) { this.p.filtros.push(['not', c, op, v]); return this; }
    filter(c, op, v) { return this._f(c, op, v); }
    order(c, o) { this.p.orden.push([c, !(o && o.ascending === false)]); return this; }
    limit(n) { this.p.limite = n; return this; }
    single() { this.modo = 'single'; return this; }
    maybeSingle() { this.modo = 'maybe'; return this; }
    async _ejecutar() {
      const { j, error } = await llamar('db', this.p);
      if (error) return { data: null, error, count: null, status: error.status };
      let data = j.data;
      if (this.modo && Array.isArray(data)) {
        if (data.length > 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }, count: null };
        if (!data.length && this.modo === 'single') return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }, count: null };
        data = data[0] || null;
      }
      return { data, error: null, count: j.count, status: 200 };
    }
    then(ok, ko) { return this._ejecutar().then(ok, ko); }
    catch(ko) { return this._ejecutar().catch(ko); }
  }

  // -------------------------------------------------------------------------
  // Archivos: reduce fotos grandes antes de subirlas (los PDF se suben tal cual)
  // -------------------------------------------------------------------------
  async function reducirImagen(archivo) {
    const tipo = archivo && archivo.type || '';
    if (!/^image\/(jpeg|png|webp)$/.test(tipo) || archivo.size < 400 * 1024 || !window.createImageBitmap) return archivo;
    try {
      const img = await createImageBitmap(archivo);
      const MAX = 2000;
      const escala = Math.min(1, MAX / Math.max(img.width, img.height));
      if (tipo === 'image/png' && escala === 1) return archivo;
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.round(img.width * escala); lienzo.height = Math.round(img.height * escala);
      lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
      const salida = tipo === 'image/png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise((res) => lienzo.toBlob(res, salida, 0.75));
      return blob && blob.size < archivo.size ? blob : archivo;
    } catch (e) { return archivo; }
  }

  const almacen = {
    from() {
      return {
        async upload(ruta, archivo, opciones = {}) {
          const datos = await reducirImagen(archivo);
          const tipo = datos.type || opciones.contentType || 'application/octet-stream';
          const blob = datos instanceof Blob ? datos : new Blob([datos], { type: tipo });
          const q = new URLSearchParams({ ruta, upsert: opciones.upsert ? '1' : '0' });
          const { j, error } = await llamar('archivos/subir?' + q, blob, 'PUT', { 'Content-Type': tipo });
          if (j && j.aviso) console.warn(j.aviso);
          return error ? { data: null, error } : { data: { path: j.path, fullPath: j.fullPath }, error: null };
        },
        async remove(rutas) {
          const { j, error } = await llamar('archivos/borrar', { rutas });
          return error ? { data: null, error } : { data: j.data, error: null };
        },
        async createSignedUrl(ruta, segundos, opciones = {}) {
          const { j, error } = await llamar('archivos/firmar', { ruta, segundos, descarga: opciones.download === undefined ? null : opciones.download });
          return error ? { data: null, error } : { data: { signedUrl: j.signedUrl }, error: null };
        }
      };
    }
  };

  // -------------------------------------------------------------------------
  // Acceso
  // -------------------------------------------------------------------------
  // Enlace de invitación o de contraseña olvidada (#type=invite&token=...)
  const hash = new URLSearchParams(location.hash.slice(1));
  let canje = Promise.resolve();
  if (hash.get('token') && /^(invite|recovery)$/.test(hash.get('type') || '')) {
    canje = llamar('auth/enlace', { token: hash.get('token') }).then(({ error }) => {
      if (error) history.replaceState(null, '', location.pathname);
    });
  }
  let cacheSesion = null;
  async function sesion(forzar) {
    await canje;
    if (cacheSesion && !forzar) return cacheSesion;
    const { j, error } = await llamar('auth/sesion', {});
    cacheSesion = error ? { session: null, aal: null, factores: [] } : j;
    return cacheSesion;
  }
  const olvidar = () => { cacheSesion = null; };

  const auth = {
    async getSession() { const s = await sesion(true); return { data: { session: s.session }, error: null }; },
    async getUser() {
      const s = await sesion(true);
      return s.session ? { data: { user: s.session.user }, error: null } : { data: { user: null }, error: { message: 'Auth session missing!' } };
    },
    async signInWithPassword({ email, password }) {
      olvidar();
      const { error } = await llamar('auth/entrar', { email, password });
      if (error) return { data: { user: null, session: null }, error };
      const s = await sesion(true);
      return { data: { user: s.session && s.session.user, session: s.session }, error: null };
    },
    async signOut() { olvidar(); await llamar('auth/salir', {}); return { error: null }; },
    async updateUser(datos) {
      if (!datos || !datos.password) return { data: null, error: { message: 'Solo se puede cambiar la contraseña.' } };
      const { j, error } = await llamar('auth/clave', { password: datos.password });
      olvidar();
      return error ? { data: null, error } : { data: { user: j.user }, error: null };
    },
    async resetPasswordForEmail(email, opciones) {
      const { error } = await llamar('auth/olvido', { email, redirectTo: opciones && opciones.redirectTo });
      return { data: {}, error };
    },
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    mfa: {
      async getAuthenticatorAssuranceLevel() { const s = await sesion(true); return { data: s.aal, error: null }; },
      async listFactors() {
        const s = await sesion(true);
        const lista = s.factores || [];
        return { data: { all: lista, totp: lista }, error: null };
      },
      async enroll() {
        const { j, error } = await llamar('auth/mfa/alta', {});
        olvidar();
        return error ? { data: null, error } : { data: j, error: null };
      },
      async challenge({ factorId }) { return { data: { id: 'reto-' + factorId, expires_at: Math.floor(Date.now() / 1000) + 300 }, error: null }; },
      async verify({ factorId, code }) {
        const { error } = await llamar('auth/mfa/verificar', { factorId, code });
        olvidar();
        return { data: error ? null : {}, error };
      },
      async unenroll({ factorId }) { const { error } = await llamar('auth/mfa/quitar', { factorId }); olvidar(); return { data: {}, error }; }
    }
  };

  function createClient() {
    return {
      from: (tabla) => new Consulta(tabla),
      rpc(nombre, args) {
        const p = llamar('rpc/' + nombre, args || {}).then(({ j, error }) => (error ? { data: null, error } : { data: j.data, error: null }));
        return { then: (a, b) => p.then(a, b), catch: (b) => p.catch(b) };
      },
      auth,
      storage: almacen,
      functions: {
        async invoke(nombre, opciones = {}) {
          let r;
          try {
            r = await fetch('/api/fn/' + nombre, { method: 'POST', credentials: 'same-origin', headers: { 'X-NCC': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(opciones.body || {}) });
          } catch (e) { return { data: null, error: { message: 'Failed to fetch' } }; }
          if (!r.ok) return { data: null, error: { message: 'Edge Function returned a non-2xx status code', context: r } };
          return { data: await r.json().catch(() => null), error: null };
        }
      }
    };
  }

  window.supabase = { createClient };
})();
