set -euo pipefail
export npm_config_manage_package_manager_versions=false
PNPM="npx -y pnpm@10.34.9"
$PNPM install --frozen-lockfile
$PNPM run build:static
cp -R dist/. "$OUT/"
cp LICENSE "$OUT/LICENSE"
