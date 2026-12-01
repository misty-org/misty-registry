set -euo pipefail
export RUSTUP_TOOLCHAIN=1.100.0
rustup target add wasm32-unknown-unknown --toolchain "$RUSTUP_TOOLCHAIN"
I18N_REV="$(tr -d '[:space:]' < craft-i18n.rev)"
I18N="$SRC/target/craft-i18n"
if [[ "$(git -C "$I18N" rev-parse HEAD 2>/dev/null || true)" != "$I18N_REV" ]]; then
  rm -rf "$I18N"
  git init -q "$I18N"
  git -C "$I18N" fetch -q --depth 1 https://github.com/storytold/craft-i18n.git "$I18N_REV"
  git -C "$I18N" checkout -q FETCH_HEAD
fi
export CRAFT_I18N_DIR="$I18N"
export CRAFT_I18N_REQUIRED=1
PHOTOCRAFT_BUILD_DATE="$(git log -1 --format=%cd --date=format:%Y-%m-%d)"
export PHOTOCRAFT_BUILD_DATE
export CARGO_TARGET_DIR="$SRC/target"
export DIST="$SRC/target/misty-dist"
. packaging/env.sh
(cd apps/photocraft-web && trunk build --release)
(cd apps/photocraft-web-boot && trunk build --release)
WASM="$(find dist/web -maxdepth 1 -name '*_bg.wasm')"
GLUE="$(find dist/web -maxdepth 1 -name 'photocraft-web-*.js')"
[[ -f "$WASM" && -f "$GLUE" ]]
STEM="dist/web/$(basename "$WASM" _bg.wasm).js"
[[ "$GLUE" == "$STEM" ]] || cp "$GLUE" "$STEM"
bash packaging/web/package.sh --skip-build
SITE="$(find "$CARGO_TARGET_DIR/web-package" -mindepth 1 -maxdepth 1 -type d -name 'photocraft-web-*')"
[[ -f "$SITE/index.html" ]]
cp -R "$SITE/." "$OUT/"
if [[ -d "$OUT/snippets" && ! -d "$OUT/app/snippets" ]]; then cp -R "$OUT/snippets" "$OUT/app/snippets"; fi
cp LICENSE-MIT LICENSE-APACHE NOTICE "$OUT/"
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.photocraft.png "$OUT/logo.png"
rm -f "$OUT/.trunk-lock"
