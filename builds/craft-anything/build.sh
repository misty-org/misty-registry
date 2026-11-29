set -euo pipefail
export RUSTUP_TOOLCHAIN="${RUSTUP_TOOLCHAIN:-1.100.0}"
rustup target add wasm32-unknown-unknown >/dev/null
(cd apps/craft-anything-web && trunk build --release)
test -f dist/web/index.html
cp -R dist/web/. "$OUT/"
rm -f "$OUT/.trunk-lock"
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.craft-anything.png "$OUT/logo.png"
cp LICENSE-APACHE LICENSE-MIT NOTICE "$OUT/"
cp assets/fonts/OFL-*.txt "$OUT/"
