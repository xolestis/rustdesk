#!/bin/sh
set -eu
umask 077
export ADMIN_PASSWORD="$(tr -d '\r\n' </run/secrets/admin)"
export JWT_SECRET="$(tr -d '\r\n' </run/secrets/jwt)"
test "${#ADMIN_PASSWORD}" -ge 28
test "${#JWT_SECRET}" -ge 64
node dist/main.js migrate
exec node dist/main.js
