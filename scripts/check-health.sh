#!/usr/bin/env sh
set -eu

: "${TWIGGY_HEALTH_URL:?Set TWIGGY_HEALTH_URL, for example https://gateway.up.railway.app/health}"

curl --fail --silent --show-error --max-time 15 "$TWIGGY_HEALTH_URL" | grep -q '"status":"ok"'
printf 'Twiggy health check passed: %s\n' "$TWIGGY_HEALTH_URL"
