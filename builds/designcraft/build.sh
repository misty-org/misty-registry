set -euo pipefail
FONTS=b076417b5880bd4154bd22f00695b1d28c6bea83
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
(cd apps/designcraft-web && trunk build --release)
cp -R dist/web/. "$OUT/"
cp LICENSE-APACHE LICENSE-MIT NOTICE "$OUT/"
for licence in craft-fonts/fonts/*/OFL.txt; do
  cp "$licence" "$OUT/OFL-$(basename "$(dirname "$licence")").txt"
done
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.designcraft.png "$OUT/logo.png"
