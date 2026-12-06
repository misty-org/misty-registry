set -euo pipefail
export npm_config_manage_package_manager_versions=false
export HUSKY=0
export BASE_URL="./"
PNPM="npx -y pnpm@9.11.0"
$PNPM install --frozen-lockfile --config.engine-strict=false
perl -pi -e 's/\bcreateWebHistory\b/createWebHashHistory/g; s/createWebHashHistory\(config\.app\.baseUrl\)/createWebHashHistory()/' src/router.ts
grep -q 'createWebHashHistory()' src/router.ts
$PNPM run build
cp -R dist/. "$OUT/"
cp LICENSE "$OUT/LICENSE"
