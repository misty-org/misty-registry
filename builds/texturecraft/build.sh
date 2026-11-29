set -euo pipefail
export PATH="$HOME/.cargo/bin:$PATH"
export RUSTUP_TOOLCHAIN=1.100.0
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --target wasm32-unknown-unknown --no-self-update
FONTS_COMMIT=aced4137c022f1f587624d48e81ec77e1914a9cc
FONTS="$SRC/target/craft-fonts"
if [ "$(git -C "$FONTS" rev-parse HEAD 2>/dev/null || true)" != "$FONTS_COMMIT" ]; then
  rm -rf "$FONTS"
  mkdir -p "$FONTS"
  git -C "$FONTS" init --quiet
  git -C "$FONTS" remote add origin https://github.com/storytold/craft-fonts.git
  git -C "$FONTS" fetch --quiet --depth 1 origin "$FONTS_COMMIT"
  git -C "$FONTS" checkout --quiet FETCH_HEAD
fi
export CRAFT_FONTS_DIR="$FONTS" CRAFT_FONTS_REQUIRED=1
rm -rf "$SRC/dist/web"
(cd "$SRC/apps/texturecraft-web" && trunk build --release)
SITE="$SRC/dist/web"
test -f "$SITE/index.html"
if grep -Eq '(src|href)="/[^/]' "$SITE/index.html"; then
  echo "index.html has root-absolute URLs" >&2
  exit 1
fi
cp -R "$SITE/." "$OUT/"
rm -f "$OUT/.trunk-lock"
for f in LICENSE-MIT LICENSE-APACHE NOTICE ATTRIBUTION.md; do
  cp "$SRC/$f" "$OUT/$f"
done
for f in inter biz-ud-pgothic noto-sans-cjk-sc; do
  cp "$FONTS/fonts/$f/OFL.txt" "$OUT/OFL-$f.txt"
done
cp "$SRC/assets/app-icon/hicolor/256x256/apps/ai.storyteller.texturecraft.png" "$OUT/logo.png"
