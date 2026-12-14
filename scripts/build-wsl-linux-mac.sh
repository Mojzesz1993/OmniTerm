#!/usr/bin/env bash
set -euo pipefail

SRC="/mnt/c/Users/horganisciak/Desktop/Terminal"
WORK="/tmp/omniterm-wsl-build"

mkdir -p "$WORK"
cp "$SRC/package.json" "$SRC/package-lock.json" "$SRC/electron-builder.yml" "$WORK/"
rm -rf "$WORK/build" "$WORK/dist" "$WORK/dist-electron" "$WORK/release"
cp -r "$SRC/build" "$SRC/dist" "$SRC/dist-electron" "$WORK/"

cd "$WORK"
export NODE_OPTIONS="--use-system-ca"
export CSC_IDENTITY_AUTO_DISCOVERY=false

LOCK_HASH=$(sha256sum package-lock.json | awk '{print $1}')
PREV_HASH=$(cat "$WORK/.lock-hash" 2>/dev/null || true)

if [ ! -d "$WORK/node_modules/electron-builder" ] || [ "$LOCK_HASH" != "$PREV_HASH" ]; then
  echo "===> Installing Linux dependencies in WSL (package-lock changed)..."
  npm ci --no-audit --no-fund
  echo "$LOCK_HASH" > "$WORK/.lock-hash"
fi

echo "===> Building Linux AppImage and DEB..."
npx electron-builder --linux --config electron-builder.yml

echo "===> Building macOS ZIP for x64 and arm64..."
npx electron-builder --mac zip --x64 --arm64 --config electron-builder.yml -c.mac.identity=null

echo "===> Copying Linux and macOS artifacts to Windows release/..."
mkdir -p "$SRC/release"
cp -v release/*.AppImage release/*.deb release/*.zip "$SRC/release/"

echo "===> Done! Release artifacts:"
ls -lh "$SRC/release/"
