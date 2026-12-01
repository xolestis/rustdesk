#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source sources.lock
revision=$(git rev-parse --verify HEAD)
tag=${revision:0:12}
for target in web collector; do
  docker build --file Dockerfile --target "$target" --build-arg "NODE_IMAGE=$NODE_IMAGE" \
    --build-arg "REVISION=$revision" --tag "sindora-v6-$target:$tag" ../..
done
