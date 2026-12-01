#!/usr/bin/env bash
# Run only on a disposable Linux qualification runner with the Compose LAB started.
set -Eeuo pipefail
base=${1:?Directory containing the verified official Debian release}
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true ]]
umask 077
mkdir -p "$V61_CLIENT_CONF/rustdesk" "$base/data"
export XDG_CONFIG_HOME="$V61_CLIENT_CONF"
export XDG_DATA_HOME="$base/data"
pub=$(tr -d '\r\n' < "$V61_CLIENT_PUB")
[[ "$pub" =~ ^[A-Za-z0-9+/=]+$ ]]
cat > "$V61_CLIENT_CONF/rustdesk/RustDesk2.toml" <<CONFIG
[options]
custom-rendezvous-server = "127.0.0.1:22216"
relay-server = "127.0.0.1:22217"
api-server = "http://127.0.0.1:21227"
key = "$pub"
CONFIG
unset pub
export RUST_LOG=info
exec xvfb-run -a "$base/release/usr/share/rustdesk/rustdesk" --server
