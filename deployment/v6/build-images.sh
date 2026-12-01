#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source sources.lock
revision=$(git rev-parse --verify HEAD)
tag=${revision:0:12}
flags=()
if [[ "${1:-}" == '--no-cache' ]]; then flags+=(--no-cache); fi
for target in web collector; do
  docker build "${flags[@]}" --file Dockerfile --target "$target" --build-arg "NODE_IMAGE=$NODE_IMAGE" \
    --build-arg "REVISION=$revision" --tag "sindora-v61-$target:$tag" ../..
done
