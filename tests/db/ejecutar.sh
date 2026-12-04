#!/usr/bin/env bash
# Prueba el esquema en un PostgreSQL local (PGHOST/PGPORT/PGUSER del entorno).
set -euo pipefail
cd "$(dirname "$0")/../.."
psql -qX -c "drop database if exists prueba_ncc" -c "create database prueba_ncc" postgres
psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f tests/db/stub-supabase.sql
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/esquema.sql
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/fase4.sql
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/fase4.sql  # dos veces: debe poder repetirse
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/fase6.sql
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/fase6.sql  # dos veces
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/fase7.sql
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/fase7.sql  # dos veces
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/fase8.sql
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -v ON_ERROR_STOP=1 -f db/fase8.sql  # dos veces
PGOPTIONS='-c search_path=public,extensions' psql -qX -d prueba_ncc -f tests/db/permisos.sql
