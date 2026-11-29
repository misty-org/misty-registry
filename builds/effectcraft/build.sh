set -euo pipefail
export RUSTUP_TOOLCHAIN=1.100.0
rustup target add wasm32-unknown-unknown --toolchain "$RUSTUP_TOOLCHAIN" >/dev/null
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
SITE="$(find "$CARGO_TARGET_DIR/web-package" -mindepth 1 -maxdepth 1 -type d -name 'effectcraft-web-*')"
grep -q 'docInspect' "$SITE/index.html"
cp -R "$SITE/." "$OUT/"
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.effectcraft.png "$OUT/logo.png"
