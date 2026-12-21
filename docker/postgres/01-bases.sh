#!/bin/sh
# PostgreSQL de los microservicios: reservas_db, prestamos_db y documentos_db, cada una con su propio usuario.
# Es idempotente: se ejecuta al crear el volumen y también en cada arranque (servicio postgres-bases),
# así una instalación que ya existía recibe las bases nuevas sin borrar datos.
set -e
export PGPASSWORD="${POSTGRES_PASSWORD}"
HOST="${PGHOST:-}"
crear() {
  usuario="$1"; clave="$2"; base="$3"
  psql -v ON_ERROR_STOP=1 ${HOST:+-h "$HOST"} --username "${POSTGRES_USER:-postgres}" -tc "SELECT 1 FROM pg_roles WHERE rolname='${usuario}'" | grep -q 1 \
    || psql -v ON_ERROR_STOP=1 ${HOST:+-h "$HOST"} --username "${POSTGRES_USER:-postgres}" -c "CREATE USER ${usuario} WITH PASSWORD '${clave}'"
  psql -v ON_ERROR_STOP=1 ${HOST:+-h "$HOST"} --username "${POSTGRES_USER:-postgres}" -tc "SELECT 1 FROM pg_database WHERE datname='${base}'" | grep -q 1 \
    || psql -v ON_ERROR_STOP=1 ${HOST:+-h "$HOST"} --username "${POSTGRES_USER:-postgres}" -c "CREATE DATABASE ${base} OWNER ${usuario}"
  psql -v ON_ERROR_STOP=1 ${HOST:+-h "$HOST"} --username "${POSTGRES_USER:-postgres}" -c "REVOKE ALL ON DATABASE ${base} FROM PUBLIC" >/dev/null
}
crear reservas "${RESERVAS_DB_PASSWORD}" reservas_db
crear prestamos "${PRESTAMOS_DB_PASSWORD}" prestamos_db
crear documentos "${DOCUMENTOS_DB_PASSWORD}" documentos_db
