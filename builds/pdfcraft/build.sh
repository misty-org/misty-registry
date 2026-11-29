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
PDFCRAFT_BUILD_DATE="$(git log -1 --format=%cd --date=format:%Y-%m-%d)"
export PDFCRAFT_BUILD_DATE
export PDFCRAFT_BUILD_LABEL=misty.1
export CARGO_TARGET_DIR="$SRC/target"
export DIST="$SRC/target/misty-dist"
rm -rf dist/web
(cd apps/pdfcraft-web && trunk build --release)
bash packaging/web/package.sh --skip-build
SITE="$(find "$CARGO_TARGET_DIR/web-package" -mindepth 1 -maxdepth 1 -type d -name 'pdfcraft-web-*')"
[[ -f "$SITE/index.html" ]]
cp -R "$SITE/." "$OUT/"
rm -f "$OUT/.trunk-lock"
cp assets/app-icon/hicolor/256x256/apps/ai.storyteller.pdfcraft.png "$OUT/logo.png"
