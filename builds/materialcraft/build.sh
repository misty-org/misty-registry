set -euo pipefail
export RUSTUP_TOOLCHAIN=1.100.0
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --target wasm32-unknown-unknown
(cd apps/materialcraft-web && trunk build --release)
grep -q 'materialcraft_canvas' dist/web/index.html
cp -R dist/web/. "$OUT/"
rm -f "$OUT/.trunk-lock"
cp LICENSE-MIT LICENSE-APACHE NOTICE ATTRIBUTION.md "$OUT/"
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.materialcraft.png "$OUT/logo.png"
