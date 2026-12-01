#!/usr/bin/env bash
# Integration of the real native binaries with a locally compiled backend and SPA.
set -Eeuo pipefail
v5=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
backend=$(realpath "${1:?Path to compiled backend checkout}")
frontend=$(realpath "${2:?Path to the web dist directory}")
native=$(realpath "${3:?Directory containing the verified hbbs and hbbr binaries}")
nginx=$(realpath "${4:?Path to nginx}")
mime=$(realpath "${5:?Path to nginx mime.types}")
relay_ip=${6:?Isolated local IPv4 address for the HBBR data plane}
work=$(mktemp -d)
umask 077
pids=()

stop() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  for pid in "${pids[@]}"; do wait "$pid" 2>/dev/null || true; done
  pids=()
}
cleanup() {
  stop
  rm -rf -- "$work"
}
trap cleanup EXIT

export ADMIN_PASSWORD=$(openssl rand -hex 32)
export JWT_SECRET=$(openssl rand -hex 32)
export RD_MANAGEMENT_TOKEN=$(openssl rand -hex 32)
export SINDORA_MANAGEMENT_TOKEN="$RD_MANAGEMENT_TOKEN"
export SINDORA_MANAGEMENT_ORIGIN=http://127.0.0.1:29220
export SINDORA_WEB_ORIGIN=http://127.0.0.1:21225
export LAB_WEB_URL=$SINDORA_WEB_ORIGIN
export LAB_BACKEND_URL=http://127.0.0.1:3000
export LAB_PROBE_RELAY_HOST=$relay_ip LAB_PROBE_RELAY_PORT=29217
export LOG_LEVEL=warn RUST_LOG=warn
export DB_TYPE=sqlite HOST=127.0.0.1 PORT=3000
mkdir -p "$work"/{backend,hbbs,hbbr,backup}
sed -e "s|/etc/nginx/mime.types|$mime|" \
    -e "s|root /usr/share/nginx/html|root $frontend|" \
    -e 's|http://backend:3000|http://127.0.0.1:3000|' \
    -e 's|listen 8080|listen 127.0.0.1:21225|' \
    -e "s|/tmp/|$work/|g" \
    -e 's|worker_processes auto|worker_processes 1|' \
    "$v5/nginx.conf" > "$work/nginx.conf"
# A single-UID isolated Linux namespace maps the current user to UID 0.
if [[ $(id -u) == 0 && $(awk '{print $3}' /proc/self/uid_map) == 1 ]]; then
  sed -i '1i user root root;' "$work/nginx.conf"
fi
"$nginx" -t -p "$work" -c "$work/nginx.conf"

start() {
  (
    cd "$work/hbbs"
    export HOME="$PWD" RD_MANAGEMENT_BIND=127.0.0.1:29220 RD_MANAGEMENT_DIR="$PWD/management"
    exec "$native/hbbs" -b 127.0.0.1 -p 29216 -r "$relay_ip:29217" -k -
  ) > "$work/hbbs.log" 2>&1 &
  pids+=("$!")
  (
    cd "$work/hbbr"
    export HOME="$PWD" RD_HBBS_API_URL=ws://127.0.0.1:29220/v1/control RD_RELAY_ID=relay-v5
    export RD_RELAY_ADDRESS="$relay_ip:29217"
    exec "$native/hbbr" -b "$relay_ip" -p 29217
  ) > "$work/hbbr.log" 2>&1 &
  pids+=("$!")
  (
    cd "$backend"
    export DATA_DIR="$work/backend"
    node dist/main.js migrate
    exec node dist/main.js
  ) > "$work/backend.log" 2>&1 &
  pids+=("$!")
  "$nginx" -p "$work" -c "$work/nginx.conf" -g 'daemon off;' > "$work/nginx.log" 2>&1 &
  pids+=("$!")
  for attempt in {1..20}; do
    if curl --fail --silent "$LAB_WEB_URL/api/login-options" >/dev/null; then
      node "$v5/test/verify.mjs"
      return
    fi
    sleep 1
  done
  printf '%s\n' 'The four-process integration fixture did not start.' >&2
  exit 1
}

start
node "$v5/test/integration.mjs"
node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
const response = await fetch(process.env.SINDORA_MANAGEMENT_ORIGIN + '/v1/bans', {
  method: 'PUT',
  headers: {
    authorization: 'Bearer ' + process.env.RD_MANAGEMENT_TOKEN,
    'content-type': 'application/json',
  },
  body: JSON.stringify({ device_ids: ['700009999'], ips: [] }),
});
assert.equal(response.status, 200);
JS
stop

for service in backend hbbs hbbr; do
  cp -a "$work/$service" "$work/backup/"
  mv "$work/$service" "$work/$service.original"
  cp -a "$work/backup/$service" "$work/"
done
python3 - "$work" <<'PY'
import hashlib
from pathlib import Path
import sqlite3
import sys

root = Path(sys.argv[1])
for path in ("hbbs/id_ed25519", "hbbs/id_ed25519.pub"):
    def digest(base):
        return hashlib.sha256((base / path).read_bytes()).digest()
    assert digest(root) == digest(root / "backup")
for path in ("backend/rustdesk-console.db", "hbbs/db_v2.sqlite3"):
    with sqlite3.connect(f"file:{root / path}?mode=ro", uri=True) as db:
        assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
print("PASS: offline copy restored into fresh directories; SQLite integrity and both key hashes match")
PY

start
node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
const native = await fetch(process.env.SINDORA_MANAGEMENT_ORIGIN + '/v1/bans', {
  headers: { authorization: 'Bearer ' + process.env.RD_MANAGEMENT_TOKEN },
});
assert.ok((await native.json()).device_ids.includes('700009999'));
const login = await fetch(process.env.LAB_WEB_URL + '/api/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'databk', password: process.env.ADMIN_PASSWORD, type: 'account' }),
});
assert.ok((await login.json()).access_token);
console.log('PASS: restored console account, native key and explicit synthetic HBBS ban');
JS
