#!/usr/bin/env bash
# Выложить новую версию приложения устройства клуба — устройства обновятся сами за полчаса
# (AppUpdater в каждом приложении: качает APK, сверяет SHA-256, пакет и версию, ставит):
#   menu — Titan Menu, ТВ-приставка меню   (apps/tv-menu,     ru.titan.menu)
#   tv   — Titan TV, лаунчер ТВ в кабинке  (apps/tv-launcher, ru.titan.tv)
#   home — Titan Home, планшет кабинки     (apps/home,        ru.titan.home)
# Сервер: https://mafhub.pro/apps/<menu|tv|home>/latest.json {versionCode, versionName, apk, sha256}.
#
# Перед выкладкой поднять versionCode и собрать APK:
#   menu, tv — build.gradle.kts → ./gradlew assembleRelease в папке приложения (ключ ~/.titan-keys);
#   home     — app.json → bash scripts/install-android.sh NONE в apps/home (путь без пробелов).
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  menu) DIR=apps/tv-menu;     NAME=titan-menu; PKG=ru.titan.menu; APK="$DIR/app/build/outputs/apk/release/app-release.apk" ;;
  tv)   DIR=apps/tv-launcher; NAME=titan-tv;   PKG=ru.titan.tv;   APK="$DIR/app/build/outputs/apk/release/app-release.apk" ;;
  home) DIR=apps/home;        NAME=titan-home; PKG=ru.titan.home; APK="$DIR/android/app/build/outputs/apk/release/app-release.apk" ;;
  *) echo "Укажите приложение: menu, tv или home"; exit 1 ;;
esac
SLUG="$1"

SSH_KEY="${TITAN_SSH_KEY:-$HOME/.ssh/titan_vps}"
SSH_HOST="${TITAN_SSH_HOST:-root@95.170.111.169}"
REMOTE_DIR="/opt/titan-hub/nginx/apps/$SLUG"
SSH=(ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$SSH_HOST")

[ -f "$APK" ] || { echo "Нет APK: $APK — сначала соберите"; exit 1; }
if [ "$SLUG" = home ]; then
  VERSION_CODE=$(node -p "require('./$DIR/app.json').expo.android.versionCode")
  VERSION_NAME=$(node -p "require('./$DIR/app.json').expo.version")
else
  VERSION_CODE=$(sed -n 's/^ *versionCode = \([0-9]*\)$/\1/p' "$DIR/app/build.gradle.kts")
  VERSION_NAME=$(sed -n 's/^ *versionName = "\(.*\)"$/\1/p' "$DIR/app/build.gradle.kts")
fi
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BT=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
BADGING=$("$BT/aapt" dump badging "$APK" | head -1)
APK_PKG=$(printf '%s' "$BADGING" | sed -n "s/^package: name='\([^']*\)'.*/\1/p")
APK_CODE=$(printf '%s' "$BADGING" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p")
[ "$APK_PKG" = "$PKG" ] || { echo "В APK пакет $APK_PKG, нужен $PKG"; exit 1; }
[ "$APK_CODE" = "$VERSION_CODE" ] || { echo "В APK versionCode $APK_CODE, в исходниках $VERSION_CODE — пересоберите"; exit 1; }
SHA=$(shasum -a 256 "$APK" | cut -d' ' -f1)
FILE="$NAME-$VERSION_NAME-$VERSION_CODE.apk"

echo "› Заливаю $FILE ($(du -h "$APK" | cut -f1))"
"${SSH[@]}" "mkdir -p '$REMOTE_DIR'"
scp -q -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$APK" "$SSH_HOST:$REMOTE_DIR/$FILE.part"
"${SSH[@]}" "mv '$REMOTE_DIR/$FILE.part' '$REMOTE_DIR/$FILE'"
MANIFEST=$(printf '{\n  "versionCode": %s,\n  "versionName": "%s",\n  "apk": "%s",\n  "sha256": "%s",\n  "publishedAt": "%s"\n}' \
  "$VERSION_CODE" "$VERSION_NAME" "$FILE" "$SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")
printf '%s\n' "$MANIFEST" | "${SSH[@]}" "cat > '$REMOTE_DIR/latest.json.part' && mv '$REMOTE_DIR/latest.json.part' '$REMOTE_DIR/latest.json' && cd '$REMOTE_DIR' && ls -t $NAME-*.apk | tail -n +4 | xargs -r rm -f"

URL="https://mafhub.pro/apps/$SLUG"
curl -fsS "$URL/latest.json" | grep -E '"versionCode"|"apk"' | sed 's/^/  /'
curl -fsSI "$URL/$FILE" | grep -i "^content-length" | sed 's/^/  /'
echo "✓ $NAME $VERSION_NAME ($VERSION_CODE) опубликован: устройства обновятся сами в течение 30 минут"
