# Gym Log native development

This branch packages the existing web app locally with Capacitor 7. No remote server URL is configured. The web source remains unchanged; the native bundle disables PWA service-worker checks and excludes sw.js.

## Android
Install Node 22, JDK 21 and Android Studio with Android SDK 36.
Run npm install, npm run android:init (once), npm run android:sync, then npm run android:open. Build a debug APK in Android Studio or run ./gradlew assembleDebug from android.
The native branch GitHub Actions workflow builds a signed release APK and AAB using the persistent PKCS12 signing key stored in Actions secrets and its pinned certificate fingerprint. Upload the AAB to Google Play; Play App Signing manages the distribution key separately.

## iOS
On macOS with Xcode and CocoaPods, run npm install, npm run ios:init, then npm run ios:sync and npx cap open ios. iOS builds are not yet tested.

## Decisions and testing
Registered Play application ID: uk.co.loglotechnologies.gymlog. Do not change for subsequent releases. Previous APKs using fit.gymlog.app are a separate installation. Capacitor 7 selected as a baseline; dependencies resolve within major version until a lockfile is generated and committed. Generated Android/iOS projects should be committed after reviewing them, before native customisations.
Debug builds are not store releases. The v1.0.1 maintenance release uses versionCode 32 (public versionName 1.0.1), compile SDK 36 and target SDK 36.
Before release, test PIN/email sign-in, Supabase requests and CORS, workout recovery after process termination, offline operation, supersets, rest timer audio, safe areas, keyboard and back navigation. Existing PWA local storage does not automatically migrate to the native app. Use a test account and avoid modifying real workout history during tests.
