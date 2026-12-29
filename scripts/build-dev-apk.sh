#!/usr/bin/env bash
# Build locally only. Never use a production signing key or upload to public Actions.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
: "${GYM_LOG_DEV_KEYSTORE:?Set to your separate private Dev keystore}"
: "${GYM_LOG_DEV_KEYSTORE_PASSWORD:?Set the Dev keystore password}"
npm ci --no-audit --no-fund
node --test tests/*.test.cjs
npm run build:web
if [[ ! -d android ]]; then npx cap add android; fi
npm run android:sync
python scripts/configure-dev-android.py
(cd android && ./gradlew assembleRelease)
tools="$ANDROID_HOME/build-tools/35.0.0"
out="${1:-Gym-Log-Dev.apk}"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
"$tools/zipalign" -P 16 -f 4 android/app/build/outputs/apk/release/app-release-unsigned.apk "$temp/aligned.apk"
"$tools/apksigner" sign --ks "$GYM_LOG_DEV_KEYSTORE" --ks-key-alias gym-log-dev --ks-pass env:GYM_LOG_DEV_KEYSTORE_PASSWORD --out "$out" "$temp/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$out"
"$tools/aapt" dump badging "$out" > "$temp/badging"
grep -F "name='uk.co.loglotechnologies.gymlog.dev'" "$temp/badging"
grep -F "application-label:'Gym Log Dev'" "$temp/badging"
! grep -F "android.permission.INTERNET" "$temp/badging"
