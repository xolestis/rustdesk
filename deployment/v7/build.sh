#!/usr/bin/env bash
set -Eeuo pipefail
v7=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
kit=$(git -C "$v7" rev-parse --show-toplevel)
source "$v7/sources.lock"
commit=$(git -C "$kit" rev-parse HEAD)
tag=${commit:0:12}
[[ -z $(git -C "$kit" status --porcelain) ]] || { echo 'Commit the source changes before assembling a release'; exit 1; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$v7/artifacts" "$work/kit"
fetch_source() {
  local name=$1 revision=$2
  git init -q "$work/$name"
  git -C "$work/$name" config core.autocrlf false
  git -C "$work/$name" fetch -q --depth 1 "https://github.com/databk/rustdesk-console$3.git" "$revision"
  git -C "$work/$name" checkout --detach -q FETCH_HEAD
  test "$(git -C "$work/$name" rev-parse HEAD)" = "$revision"
  git -C "$work/$name" apply --check "$v7/patches/$name.patch"
  git -C "$work/$name" apply "$v7/patches/$name.patch"
}
fetch_source backend "$BACKEND_COMMIT" ''
fetch_source frontend "$FRONTEND_COMMIT" -web
git -C "$kit" archive "$commit" deployment/v7 deployment/v6/src branding .github/workflows/v7-databk-native.yml | tar -x -C "$work/kit"
cp "$v7/backend/oss-registry.ts" "$work/backend/src/database/"
cp "$v7/backend/start-backend.sh" "$v7/backend/backup.mjs" "$work/backend/"
cp "$kit/branding/logo.svg" "$work/frontend/public/logo.svg"
cp "$kit/branding/icon.svg" "$work/frontend/public/sindora-icon.svg"
cp "$v7/nginx.conf" "$work/frontend/sindora-nginx.conf"
cp "$v7/proxy.conf" "$work/frontend/sindora-proxy.conf"
tar --exclude=.git --exclude=node_modules --exclude=dist -C "$work" -czf "$v7/artifacts/sindora-source.tar.gz" kit frontend backend
[[ ${1:-} != --sources-only ]] || exit 0
cp "$v7/artifacts/sindora-source.tar.gz" "$work/frontend/"
flags=()
[[ ${1:-} != --no-cache ]] || flags+=(--no-cache)
for name in backend frontend; do
  target=$name
  revision=$BACKEND_COMMIT
  if [[ $name == frontend ]]; then target=web; revision=$FRONTEND_COMMIT; fi
  docker build "${flags[@]}" -f "$v7/$target.Dockerfile" --build-arg "NODE_IMAGE=$NODE_IMAGE" \
    --build-arg "NGINX_IMAGE=$NGINX_IMAGE" --build-arg "SOURCE_COMMIT=$revision" --build-arg "KIT_COMMIT=$commit" \
    -t "sindora-v7-$target:$tag" "$work/$name"
done
docker build "${flags[@]}" -f "$v7/collector.Dockerfile" --build-arg "NODE_IMAGE=$NODE_IMAGE" \
  --build-arg "KIT_COMMIT=$commit" -t "sindora-v7-collector:$tag" "$kit"
docker image inspect --format '{{.Id}} {{json .RepoTags}} {{index .Config.Labels "org.opencontainers.image.revision"}}' \
  "sindora-v7-backend:$tag" "sindora-v7-web:$tag" "sindora-v7-collector:$tag" > "$v7/artifacts/images.txt"
docker save "sindora-v7-backend:$tag" "sindora-v7-web:$tag" "sindora-v7-collector:$tag" | gzip > "$v7/artifacts/sindora-images.tar.gz"
(cd "$v7/artifacts" && sha256sum sindora-images.tar.gz sindora-source.tar.gz > SHA256SUMS)
