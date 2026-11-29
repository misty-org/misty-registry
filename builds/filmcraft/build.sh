set -euo pipefail
export RUSTUP_TOOLCHAIN=1.100.0
rustup target add wasm32-unknown-unknown --toolchain "$RUSTUP_TOOLCHAIN" >/dev/null
FONTS=b076417b5880bd4154bd22f00695b1d28c6bea83
FONT_DIR="$SRC/target/craft-fonts"
if [ "$(git -C "$FONT_DIR" rev-parse HEAD 2>/dev/null || true)" != "$FONTS" ]; then
  rm -rf "$FONT_DIR"
  git init -q "$FONT_DIR"
  git -C "$FONT_DIR" fetch -q --depth 1 https://github.com/storytold/craft-fonts.git "$FONTS"
  git -C "$FONT_DIR" checkout -q FETCH_HEAD
fi
export CRAFT_FONTS_DIR="$FONT_DIR" CRAFT_FONTS_REQUIRED=1
BINDGEN="$(sed -n 's/^const WASM_BINDGEN: &str = "\(.*\)";$/\1/p' xtask/src/main.rs)"
TOOLS="$SRC/target/misty-tools"
if ! "$TOOLS/bin/wasm-bindgen" --version 2>/dev/null | grep -qF " $BINDGEN"; then
  cargo install wasm-bindgen-cli --version "$BINDGEN" --locked --root "$TOOLS"
fi
export PATH="$TOOLS/bin:$PATH"
export CARGO_TARGET_DIR="$SRC/target"
export DIST="$SRC/target/misty-dist"
rm -rf "$CARGO_TARGET_DIR/web/dist" "$CARGO_TARGET_DIR/web-package"
bash packaging/web/package.sh
SITE="$(find "$CARGO_TARGET_DIR/web-package" -mindepth 1 -maxdepth 1 -type d -name 'filmcraft-web-*')"
[[ -f "$SITE/index.html" ]]
cp -R "$SITE/." "$OUT/"
for licence in "$FONT_DIR"/fonts/*/OFL.txt; do
  cp "$licence" "$OUT/OFL-$(basename "$(dirname "$licence")").txt"
done
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.filmcraft.png "$OUT/logo.png"
