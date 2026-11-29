set -euo pipefail
export RUSTUP_TOOLCHAIN=1.100.0
rustup target add wasm32-unknown-unknown >/dev/null
FONTS=b076417b5880bd4154bd22f00695b1d28c6bea83
if [ "$(git -C craft-fonts rev-parse HEAD 2>/dev/null || true)" != "$FONTS" ]; then
  rm -rf craft-fonts
  git init -q craft-fonts
  git -C craft-fonts remote add origin https://github.com/storytold/craft-fonts.git
  git -C craft-fonts fetch -q --depth 1 origin "$FONTS"
  git -C craft-fonts checkout -q FETCH_HEAD
fi
BINDGEN="$(awk '$0 == "name = \"wasm-bindgen\"" { getline; gsub(/version = |"/, ""); print; exit }' Cargo.lock)"
TOOLS="$SRC/target/misty-tools"
if ! "$TOOLS/bin/wasm-bindgen" --version 2>/dev/null | grep -qF " $BINDGEN"; then
  cargo install wasm-bindgen-cli --version "$BINDGEN" --locked --root "$TOOLS"
fi
export PATH="$TOOLS/bin:$PATH"
export CRAFT_FONTS_DIR="$SRC/craft-fonts" CRAFT_FONTS_REQUIRED=1
export LIGHTCRAFT_BUILD_SHA="$(git rev-parse HEAD)"
export LIGHTCRAFT_BUILD_DATE="$(TZ=UTC git log -1 --date=format-local:%Y-%m-%d --format=%cd)"
. packaging/env.sh
rm -rf "$CARGO_TARGET_DIR/web-site"
cargo xtask web
cp -R "$CARGO_TARGET_DIR/web-site/." "$OUT/"
find "$OUT" -type f \( -name '*.gz' -o -name '*.br' \) -delete
copy_docs "$OUT"
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.lightcraft.png "$OUT/logo.png"
