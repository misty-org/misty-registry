set -euo pipefail
FONTS=37827adc41fd165f9a9234ac40f94dbad353aa69
export RUSTUP_TOOLCHAIN=1.100.0
rustup target add wasm32-unknown-unknown
if [ "$(git -C craft-fonts rev-parse HEAD 2>/dev/null || true)" != "$FONTS" ]; then
  rm -rf craft-fonts
  git init -q craft-fonts
  git -C craft-fonts fetch -q --depth 1 https://github.com/storytold/craft-fonts.git "$FONTS"
  git -C craft-fonts checkout -q FETCH_HEAD
fi
export CRAFT_FONTS_DIR="$SRC/craft-fonts" CRAFT_FONTS_REQUIRED=1
rm -rf dist/web
(cd apps/figcraft-web && trunk build --release)
test -f dist/web/index.html
cp -R dist/web/. "$OUT/"
rm -f "$OUT/.trunk-lock"
cp LICENSE-APACHE LICENSE-MIT NOTICE ATTRIBUTION.md "$OUT/"
for licence in craft-fonts/fonts/*/OFL.txt; do
  cp "$licence" "$OUT/OFL-$(basename "$(dirname "$licence")").txt"
done
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.figcraft.png "$OUT/logo.png"
