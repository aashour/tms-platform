#!/bin/sh
# Strapi (tms_cms) and Elsa (elsa) databases in the same PostgreSQL. Runs once, on first start, after 01-databases.sh.
set -e
for d in tms_cms elsa; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE ${d} LOGIN PASSWORD '${SERVICE_DB_PASSWORD}';
CREATE DATABASE ${d} OWNER ${d};
SQL
done
