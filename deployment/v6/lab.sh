#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source sources.lock
umask 077
mkdir -p .lab/logs
chmod 755 .lab/logs
revision=$(git rev-parse --verify HEAD)
tag=${V6_TAG:-${revision:0:12}}
if [[ ! -e .lab/settings.env ]]; then
  ( set -o noclobber; printf 'V6_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 32)" > .lab/settings.env )
fi
unset V6_ADMIN_PASSWORD
export V6_TAG="$tag" OSS_IMAGE
stack=(docker compose --project-name sindora-v6-oss-lab --env-file .lab/settings.env --file compose.lab.yml)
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
    "${stack[@]}" up -d --wait --wait-timeout 90
    capture
    printf '%s\n' 'Console LAB http://127.0.0.1:21226 · compte admin · mot de passe dans .lab/settings.env'
    ;;
  logs) capture ;;
  watch-logs)
    while capture; do sleep 15; done
    ;;
  ps) "${stack[@]}" ps ;;
  down) "${stack[@]}" down ;;
  *) printf '%s\n' 'Usage: lab.sh up|logs|watch-logs|ps|down' >&2; exit 2 ;;
esac
