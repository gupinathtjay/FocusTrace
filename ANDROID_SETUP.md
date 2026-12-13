# FocusTrace — Android Companion Setup (`clients/android_app/`)

The Android module (`clients/android_app/app/src/main/java/com/focustrace/UsageMonitorService.kt` + `AndroidManifest.xml`) monitors foreground distracting package launches via Android's `UsageStatsManager`.

> **Platform Honesty Notice**: Native Android usage monitoring cannot run inside a browser. It must be compiled into an Android APK and explicitly granted **Usage Access** by the user.

## 1. Required Android Permissions
Declared in `AndroidManifest.xml`:
- `android.permission.INTERNET`
- `android.permission.PACKAGE_USAGE_STATS` (requires user grant in Android Settings -> Apps -> Special App Access -> Usage access)
- `android.permission.FOREGROUND_SERVICE`

## 2. Build & Run in Android Studio
1. Open `clients/android_app` in Android Studio (Kotlin + Coroutines).
2. Configure `API_BASE` (`http://10.0.2.2:3000/api` for Android Emulator or your deployed HTTPS `/api` URL).
3. Pass the authenticated Firebase ID token into `UsageMonitorService` via `Intent.putExtra("TOKEN", firebaseIdToken)`.
4. Prompt the user to enable `Settings.ACTION_USAGE_ACCESS_SETTINGS`.

## 3. Monitored Distraction Packages
- `com.facebook.katana`
- `com.instagram.android`
- `com.google.android.youtube`
- `com.zhiliaoapp.musically`
When any of these enters the foreground, `UsageMonitorService` invokes `POST /api/interventions/attempt` with `sourcePlatform: "ANDROID"`.
