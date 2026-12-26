#!/usr/bin/env sh
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT="$DIR/.."
OS=$(uname -s)
ARCH=$(uname -m)
if [ "$OS" = "Darwin" ]; then
  if [ "$ARCH" = "arm64" ] && [ -x "$ROOT/bin/dit-macos-arm64-gui" ]; then
    exec "$ROOT/bin/dit-macos-arm64-gui" run "$DIR/runtime/studio_host.aardio" "$@"
  elif [ -x "$ROOT/bin/dit-macos-x64-gui" ]; then
    exec "$ROOT/bin/dit-macos-x64-gui" run "$DIR/runtime/studio_host.aardio" "$@"
  fi
fi
if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
  BIN="$ROOT/bin/dit-linux-arm64-headless"
else
  BIN="$ROOT/bin/dit-linux-x64-headless-jit"
fi
exec "$BIN" studio --workspace "$ROOT/example" "$@"
