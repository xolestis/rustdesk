#!/usr/bin/env bash
set -Eeuo pipefail
kit=$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
v5=$kit/deployment/v5
if [[ -n $(git -C "$kit" status --porcelain) ]]; then
  printf '%s\n' 'Commit the kit changes before preparing release sources.' >&2
  exit 1
fi
source "$v5/sources.lock"
commit=$(git -C "$kit" rev-parse HEAD)
tag=${commit:0:12}
work=$(mktemp -d "$v5/.work.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$v5/artifacts" "$work/kit"

retrieve() {
  local name=$1 repo=$2 revision=$3
  local dir=$work/$name
  git -c advice.detachedHead=false clone --no-checkout --filter=blob:none "$repo" "$dir"
  git -C "$dir" -c advice.detachedHead=false checkout "$revision"
  test "$(git -C "$dir" rev-parse HEAD)" = "$revision"
}

retrieve frontend https://github.com/databk/rustdesk-console-web.git "$FRONTEND_COMMIT"
retrieve backend https://github.com/databk/rustdesk-console.git "$BACKEND_COMMIT"
retrieve server https://github.com/databk/rustdesk-server.git "$SERVER_COMMIT"
git -C "$work/server" submodule update --init --recursive
test "$(git -C "$work/server/libs/hbb_common" rev-parse HEAD)" = "$SERVER_COMMON_COMMIT"

for component in frontend backend; do
  git -C "$work/$component" apply --check "$v5/patches/$component.patch"
  git -C "$work/$component" apply "$v5/patches/$component.patch"
done
git -C "$kit" archive "$commit" | tar -x -C "$work/kit"
cp "$v5/nginx.conf" "$work/frontend/sindora-nginx.conf"
cp "$v5/test/verify.mjs" "$work/backend/sindora-verify.mjs"

tar --exclude=.git --exclude=node_modules --exclude=dist \
  -C "$work" -czf "$v5/artifacts/sindora-source.tar.gz" kit frontend backend server
if [[ ${1:-} == --sources-only ]]; then
  exit 0
fi

docker build --file "$v5/backend.Dockerfile" --build-arg "NODE_IMAGE=$NODE_IMAGE" \
  --build-arg "SOURCE_COMMIT=$BACKEND_COMMIT" --build-arg "KIT_COMMIT=$commit" \
  --tag "sindora-console-backend:$tag" "$work/backend"
cp "$v5/artifacts/sindora-source.tar.gz" "$work/frontend/"
docker build --file "$v5/web.Dockerfile" --build-arg "NODE_IMAGE=$NODE_IMAGE" \
  --build-arg "NGINX_IMAGE=$NGINX_IMAGE" \
  --build-arg "SOURCE_COMMIT=$FRONTEND_COMMIT" --build-arg "KIT_COMMIT=$commit" \
  --tag "sindora-console-web:$tag" "$work/frontend"

docker pull "$SERVER_IMAGE"
docker image inspect --format '{{.Id}} {{json .RepoTags}} {{json .RepoDigests}}' \
  "sindora-console-backend:$tag" "sindora-console-web:$tag" "$SERVER_IMAGE" \
  > "$v5/artifacts/images.txt"
docker save "sindora-console-backend:$tag" "sindora-console-web:$tag" | gzip > "$v5/artifacts/sindora-images.tar.gz"
(
  cd "$v5/artifacts"
  sha256sum sindora-images.tar.gz sindora-source.tar.gz > SHA256SUMS
)
