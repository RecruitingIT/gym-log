# Gym Log Dev (Android-only)
This branch starts from Android production v1.0.1 and is for APK sideloading only.
Do not merge its isolation, app identity or signing changes to main/native-app.
Do not publish APKs or signing keys in this public repository or GitHub Actions.

- Package: uk.co.loglotechnologies.gymlog.dev
- Launcher: Gym Log Dev with red DEV badge.
- Cloud SDK excluded; local-only profile has separate Android app-private storage.
- Production endpoints and live ads/feedback are disabled; Android Internet permission
  is removed and automatic Android backup is disabled.
- Health Connect is read-only and normally requires a new permission grant for Dev.
- Test data starts empty. No production records are imported.
- Same separate private signing key and increasing versionCode required for Dev updates.

Build locally using Android SDK API 36, build tools 35.0.0, Java 21, Node 22+.
Set ANDROID_HOME, GYM_LOG_DEV_KEYSTORE (absolute path to private Dev key),
GYM_LOG_DEV_KEYSTORE_PASSWORD; run scripts/build-dev-apk.sh.
The signing key is never committed. Do not use production signing credentials.
The branch deliberately has no publishing or production CI workflow.
