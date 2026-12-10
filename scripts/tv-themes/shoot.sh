#!/usr/bin/env bash
# Миниатюры тем экрана меню: apps/web/public/tv-themes/<тема>-<вид>.jpg (270×480).
# Нужен запущенный предпросмотр (scripts/tv-themes/serve.ts) и Google Chrome.
#   bash scripts/tv-themes/shoot.sh [тема …]   — без аргументов все темы
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT=${PORT:-4710}
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT=apps/web/public/tv-themes
TMP=${TMPDIR_SSD:-/Volumes/SSD/tmp-tv-themes}
mkdir -p "$OUT" "$TMP"
keys=("$@")
if [ ${#keys[@]} -eq 0 ]; then
  keys=($(cd apps/api && npx tsx -e "import('./src/modules/screens/themes/index.ts').then(m => console.log(m.THEME_KEYS.join(' ')))"))
fi
for key in "${keys[@]}"; do
  for v in dark light; do
    png="$TMP/$key-$v.png"
    # Headless Chrome иногда снимает раньше, чем меню проявилось, — повторяем пустой снимок.
    for try in 1 2 3 4; do
      "$CHROME" --headless=new --disable-gpu --hide-scrollbars --mute-audio --no-first-run \
        --user-data-dir="$TMP/profile" --window-size=1080,1920 --virtual-time-budget=14000 \
        --screenshot="$png" "http://localhost:$PORT/screen/00000000-0000-0000-0000-000000000000?theme=$key&variant=$v" >/dev/null 2>&1
      python3 -c "import sys; from PIL import Image, ImageStat; im = Image.open(sys.argv[1]).convert('L').crop((40, 300, 1040, 1300)); sys.exit(0 if ImageStat.Stat(im).stddev[0] >= 18 else 1)" "$png" && break
      echo "  пусто, повтор: $key-$v"
    done
    python3 -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').resize((270, 480), Image.LANCZOS).save(sys.argv[2], quality=68, optimize=True, progressive=True)" "$png" "$OUT/$key-$v.jpg"
    echo "$key-$v"
  done
done
