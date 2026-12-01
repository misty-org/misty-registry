set -euo pipefail
SDK="${MISTY_SDK:?the recipe names the misty-sdk commit it builds with}"
UI="${MISTY_UI:?the recipe names the misty-ui commit it builds with}"
cd "$SRC/app"
node -e 'const f=process.argv[1],fs=require("fs"),p=JSON.parse(fs.readFileSync(f,"utf8"));p.dependencies["@misty/sdk"]="file:"+process.argv[2];p.dependencies["@misty/ui"]="file:"+process.argv[3];fs.writeFileSync(f,JSON.stringify(p,null,2)+"\n")' package.json "$SDK" "$UI"
rm -f package-lock.json
npm install --no-audit --no-fund
npm run build
cp -R dist/. "$OUT/"
cp public/art/icon.png "$OUT/icon.png"
cp "$SRC/LICENSE" "$OUT/LICENSE"
cp "$SRC/NOTICE" "$OUT/NOTICE"
