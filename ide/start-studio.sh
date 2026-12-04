#!/usr/bin/env sh
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT="$DIR/.."
ARCH=$(uname -m)
if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
  BIN="$ROOT/bin/dit-linux-arm64-headless"
else
  BIN="$ROOT/bin/dit-linux-x64-headless-jit"
fi
exec "$BIN" studio --workspace "$ROOT/example" "$@"
