#!/usr/bin/env bash
# Выложить новую версию Titan Menu (ТВ-приставка меню, apps/tv-menu) — приставки обновятся сами
# в течение получаса (AppUpdater):
#   https://mafhub.pro/apps/menu/latest.json  — {versionCode, versionName, apk, sha256}
#   https://mafhub.pro/apps/menu/titan-menu-<версия>-<код>.apk
#
# Перед выкладкой поднять versionCode в apps/tv-menu/app/build.gradle.kts и собрать:
#   cd apps/tv-menu && ./gradlew assembleRelease   (ключ ~/.titan-keys/titan-menu.*)
set -euo pipefail
cd "$(dirname "$0")/.."

SSH_KEY="${TITAN_SSH_KEY:-$HOME/.ssh/titan_vps}"
SSH_HOST="${TITAN_SSH_HOST:-root@95.170.111.169}"
REMOTE_DIR="/opt/titan-hub/nginx/apps/menu"
SSH=(ssh -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$SSH_HOST")

APK="apps/tv-menu/app/build/outputs/apk/release/app-release.apk"
[ -f "$APK" ] || { echo "Нет APK: $APK — сначала соберите (./gradlew assembleRelease в apps/tv-menu)"; exit 1; }
GRADLE="apps/tv-menu/app/build.gradle.kts"
VERSION_CODE=$(sed -n 's/^ *versionCode = \([0-9]*\)$/\1/p' "$GRADLE")
VERSION_NAME=$(sed -n 's/^ *versionName = "\(.*\)"$/\1/p' "$GRADLE")
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BT=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
APK_CODE=$("$BT/aapt" dump badging "$APK" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p")
[ "$APK_CODE" = "$VERSION_CODE" ] || { echo "В APK versionCode $APK_CODE, в build.gradle.kts $VERSION_CODE — пересоберите"; exit 1; }
# Подпись должна быть ключом приставки, иначе Android не поставит поверх.
"$BT/apksigner" verify --print-certs "$APK" | grep -q "CN=Titan" || { echo "APK подписан не ключом Titan Menu"; exit 1; }
SHA=$(shasum -a 256 "$APK" | cut -d' ' -f1)
FILE="titan-menu-$VERSION_NAME-$VERSION_CODE.apk"

echo "› Заливаю $FILE ($(du -h "$APK" | cut -f1))"
"${SSH[@]}" "mkdir -p '$REMOTE_DIR'"
scp -q -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$APK" "$SSH_HOST:$REMOTE_DIR/$FILE.part"
"${SSH[@]}" "mv '$REMOTE_DIR/$FILE.part' '$REMOTE_DIR/$FILE'"
MANIFEST=$(printf '{\n  "versionCode": %s,\n  "versionName": "%s",\n  "apk": "%s",\n  "sha256": "%s",\n  "publishedAt": "%s"\n}' \
  "$VERSION_CODE" "$VERSION_NAME" "$FILE" "$SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")
printf '%s\n' "$MANIFEST" | "${SSH[@]}" "cat > '$REMOTE_DIR/latest.json.part' && mv '$REMOTE_DIR/latest.json.part' '$REMOTE_DIR/latest.json' && cd '$REMOTE_DIR' && ls -t titan-menu-*.apk | tail -n +4 | xargs -r rm -f"

URL="https://mafhub.pro/apps/menu"
curl -fsS "$URL/latest.json" | grep -E '"versionCode"|"apk"' | sed 's/^/  /'
curl -fsSI "$URL/$FILE" | grep -i "^content-length" | sed 's/^/  /'
echo "✓ Titan Menu $VERSION_NAME ($VERSION_CODE) опубликован: приставки обновятся сами в течение 30 минут"
