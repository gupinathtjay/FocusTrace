# FocusTrace Native Android Companion (`clients/android_app`)

## Project Structure
`clients/android_app/` contains a complete Kotlin + Gradle Android Studio project targeting `minSdk = 26` / `targetSdk = 34`:
- `settings.gradle.kts`, `build.gradle.kts`, `gradle.properties`, `app/build.gradle.kts`
- `app/src/main/AndroidManifest.xml`
- `app/src/main/java/com/focustrace/MainActivity.kt` — Firebase Email/Password authentication, explicit consent switches, permission shortcuts, Sync Now, and Study Browser launcher
- `app/src/main/java/com/focustrace/UsageMonitorService.kt` — Foreground `UsageStatsManager` service (`MEASURED` app screen time) + `ACTION_SCREEN_OFF` / `ACTION_USER_PRESENT` morning unlock estimation
- `app/src/main/java/com/focustrace/FocusTraceAccessibilityService.kt` — Optional, incognito-excluding browser address-bar domain extractor (`CHROME_ACCESSIBILITY` / `ESTIMATED`)
- `app/src/main/java/com/focustrace/FocusBrowserActivity.kt` — Built-in WebView Study Browser (`ANDROID_FOCUS_BROWSER` / `MEASURED`) enforcing configured daily website limits & strict blocking
- `app/src/main/java/com/focustrace/FirebaseSyncRepository.kt` — Syncs verified user sessions, offline queues, and website telemetry to `/api/websites/sync` and Firestore DB `ai-studio-51a0caa3-a942-468d-9603-f1b6ef6e856d`
- `app/src/main/java/com/focustrace/DomainCategorizer.kt` & `TrackingConsentManager.kt`

## Opening & Running in Android Studio
1. Open `clients/android_app` in **Android Studio**.
2. Download your Android `google-services.json` from Firebase Project **`neural-circlet-6drm3`** (package name `com.focustrace`) and place it at `clients/android_app/app/google-services.json`.
3. Sync Gradle and run on an Android emulator (`http://10.0.2.2:3000/api`) or physical device on the same LAN (`http://<your-pc-ip>:3000/api`).
4. Sign in with your verified FocusTrace account, toggle explicit Usage Access / optional Accessibility consents, and launch monitoring or the Study Browser.

## Privacy & Platform Honesty
- **Measured vs Estimated**: Android `UsageStatsManager` records Chrome app foreground time accurately (`MEASURED`); per-domain tracking inside external mobile browsers is only enabled if you turn on **Chrome Domain Detector** (`ESTIMATED`), whereas **FocusTrace Study Browser** records exact domain seconds (`MEASURED`).
- Private/Incognito tabs, keystrokes, passwords, and personal messages are never collected.
