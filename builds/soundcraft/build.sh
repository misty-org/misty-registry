set -euo pipefail
export RUSTUP_TOOLCHAIN=1.100.0
rustup target add wasm32-unknown-unknown
rm -rf dist/web
(cd apps/soundcraft-web && trunk build --release)
test -f dist/web/index.html
cp -R dist/web/. "$OUT/"
rm -f "$OUT/.trunk-lock"
cp LICENSE-APACHE LICENSE-MIT NOTICE ATTRIBUTION.md "$OUT/"
cp assets/fonts/OFL.txt "$OUT/OFL-NotoSansSC.txt"
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.soundcraft.png "$OUT/logo.png"
