#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source sources.lock
umask 077
mkdir -p .lab/logs
chmod 700 .lab
chmod 755 .lab/logs
if [[ ! -e .lab/network.env ]]; then (set -o noclobber; : > .lab/network.env); fi
for name in admin jwt; do
  if [[ ! -e .lab/$name ]]; then
    value=$(openssl rand -hex 32)
    (set -o noclobber; printf '%s\n' "$value" > ".lab/$name")
    unset value
  fi
  [[ -f .lab/$name && ! -L .lab/$name ]]
  chmod 444 ".lab/$name"
done
revision=$(git rev-parse HEAD)
export V7_TAG=${V7_TAG:-${revision:0:12}} OSS_IMAGE
stack=(docker compose --project-name sindora-v7-lab --env-file .lab/network.env -f compose.yml)
if grep -Eq '^V7_WEB_SCHEME=https[[:space:]]*$' .lab/network.env; then
  [[ -f .lab/cert.pem && -f .lab/tls-key.pem && ! -L .lab/cert.pem && ! -L .lab/tls-key.pem ]]
  chmod 444 .lab/cert.pem .lab/tls-key.pem
  stack+=(-f compose.tls.yml)
fi
case "${1:-}" in
  up)
    "${stack[@]}" config --quiet
    if ! "${stack[@]}" up -d --wait --wait-timeout 130; then
      "${stack[@]}" ps -a >&2
      "${stack[@]}" logs --tail 25 backend web exporter >&2
      exit 1
    fi
    ;;
  stop) "${stack[@]}" stop ;;
  ps) "${stack[@]}" ps ;;
  logs) "${stack[@]}" logs --tail 60 web exporter ;;
  native-logs)
    for service in hbbs hbbr; do
      target=".lab/logs/$service.log"
      temp=$(mktemp .lab/logs/capture.XXXXXXXX)
      "${stack[@]}" logs --no-log-prefix --timestamps --tail 100 "$service" > "$temp"
      chmod 644 "$temp"
      mv -f "$temp" "$target"
      temp=$(mktemp .lab/logs/capture.XXXXXXXX)
      printf '{"at":"%s"}\n' "$(date -u +%FT%TZ)" > "$temp"
      chmod 644 "$temp"
      mv -f "$temp" "$target.json"
    done
    ;;
  *) printf '%s\n' 'Usage: lab.sh up|stop|ps|logs|native-logs' >&2; exit 2 ;;
esac
