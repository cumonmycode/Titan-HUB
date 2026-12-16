#!/usr/bin/env bash
# Выложить Titan Menu — то же, что scripts/publish-device-app.sh menu.
exec "$(dirname "$0")/publish-device-app.sh" menu "$@"
