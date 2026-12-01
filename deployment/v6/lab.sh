#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source sources.lock
umask 077
mkdir -p .lab/logs
if [[ ! -e .lab/network.env ]]; then ( set -o noclobber; : > .lab/network.env ); fi
chmod 700 .lab
chmod 755 .lab/logs
revision=$(git rev-parse --verify HEAD)
tag=${V6_TAG:-${revision:0:12}}
for name in admin_password mfa_key; do
  if [[ ! -e ".lab/$name" ]]; then
    password=$(openssl rand -hex 32)
    ( set -o noclobber; printf '%s\n' "$password" > ".lab/$name" )
    unset password
  fi
  [[ -f ".lab/$name" && ! -L ".lab/$name" ]]
  chmod 444 ".lab/$name"
done
export V6_TAG="$tag" OSS_IMAGE
stack=(docker compose --project-name sindora-v61-oss-lab --env-file .lab/network.env --file compose.lab.yml)
if [[ -f .lab/cert.pem && -f .lab/tls-key.pem ]]; then
  chmod 444 .lab/cert.pem .lab/tls-key.pem
  stack+=(--file compose.https.yml)
fi
capture() {
  local name id target temporary
  for name in hbbs hbbr; do
    id=$("${stack[@]}" ps -q "$name-oss")
    [[ "$id" =~ ^[0-9a-f]{12,64}$ ]]
    target=.lab/logs/$name.log
    temporary=$(mktemp .lab/logs/.capture.XXXXXXXX)
    if docker logs --tail 200 --timestamps "$id" > "$temporary" 2>&1; then
      chmod 644 "$temporary"
      mv -f -- "$temporary" "$target"
      temporary=$(mktemp .lab/logs/.capture.XXXXXXXX)
      printf '{"at":"%s"}\n' "$(date -u +%FT%TZ)" > "$temporary"
      chmod 644 "$temporary"
      mv -f -- "$temporary" "$target.json"
    else
      rm -f -- "$temporary"
      return 1
    fi
  done
}
case "${1:-}" in
  up)
    "${stack[@]}" config --quiet
    if ! "${stack[@]}" up -d --wait --wait-timeout 90; then
      "${stack[@]}" ps -a >&2
      "${stack[@]}" logs --tail 25 console collector exporter >&2
      exit 1
    fi
    capture
    printf '%s\n' 'Console LAB · compte admin · mot de passe dans .lab/admin_password · URL dans .lab/network.env'
    ;;
  logs) capture ;;
  watch-logs)
    while capture; do sleep 15; done
    ;;
  ps) "${stack[@]}" ps ;;
  stop) "${stack[@]}" stop ;;
  down) "${stack[@]}" down ;;
  *) printf '%s\n' 'Usage: lab.sh up|logs|watch-logs|ps|stop|down' >&2; exit 2 ;;
esac
