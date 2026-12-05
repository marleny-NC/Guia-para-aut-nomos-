-- Caché de traducciones automáticas al inglés (noticias, estrategias, subvenciones, notas).
-- Solo se guarda la huella SHA-256 del texto original (no el texto en español) y su traducción.
-- La tabla es interna: no se puede leer por /api/db (worker/api/reglas.js, INTERNAS).
CREATE TABLE IF NOT EXISTS traducciones (
  huella     TEXT PRIMARY KEY,
  idioma     TEXT NOT NULL DEFAULT 'en',
  texto      TEXT NOT NULL,
  creado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
