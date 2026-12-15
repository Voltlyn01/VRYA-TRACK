# VYRA TRACK — ₹0 Free Native Android Studio APK Guide

## Why Android Studio (₹0) Instead of Paid Median.co Upgrades
Median.co's **Free** plan does not include custom Kotlin/Java native plugins (`AlarmManager`, `BOOT_COMPLETED`, `ForegroundService` countdowns, or `SYSTEM_ALERT_WINDOW` movable floating overlays).
The `android/` folder provides a **100% free** native Android Studio wrapper around `https://vyratrack.vercel.app/` that preserves your existing Vercel hosting and Firebase Spark free backend.

## Build the APK in Android Studio (₹0)
1. Install **Android Studio** (free).
2. Create a new **Empty Views Activity (Kotlin)** project with package name `com.vyratrack.app` (minSdk 26, targetSdk 34).
3. Copy `android/app/src/main/AndroidManifest.xml` and all `.kt` files from `android/app/src/main/java/com/vyratrack/app/` into your Android Studio project.
4. Ensure `androidx.core:core-ktx` is in `app/build.gradle.kts` (included by default in Android Studio templates).
5. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)** to generate your free Android APK.

## Native JavaScript Bridge (`window.VyraNative`)
The web app (`js/services/native-bridge.js`) automatically detects `window.VyraNative`:
- **Alarms**: `scheduleAlarm(json)` / `cancelAlarm(id)` → `AlarmManager.setAlarmClock` + `AlarmReceiver` + `AlarmRingingService` (loud `RingtoneManager.TYPE_ALARM`, vibration, Snooze 5m, Dismiss, `BOOT_COMPLETED` restore).
- **Countdown Timer**: `startTimer(ms, label, tone)`, `pauseTimer()`, `resumeTimer()`, `resetTimer()`, `getTimerState()` → `TimerForegroundService` with persistent notification and state restore.
- **Floating Timer**: `showFloatingTimer(label)` / `hideFloatingTimer()` → `FloatingTimerService` (`SYSTEM_ALERT_WINDOW`, movable overlay with Pause/Resume/Stop).
- **Permissions**: `hasNotificationPermission()`, `requestNotificationPermission()`, `openNotificationSettings()`, `hasExactAlarmPermission()`, `openExactAlarmSettings()`, `hasOverlayPermission()`, `openOverlaySettings()`.

## Real Android Device Testing Checklist
1. Schedule an alarm for 2 minutes later → close APK → lock phone → disconnect internet → verify loud ring, vibration, Snooze 5m, and Dismiss.
2. Start a countdown timer → put app in background → verify persistent notification & completion sound.
3. Grant `Display over other apps` in Settings → enable Floating Timer → verify movable overlay over other apps.
4. Revoke Notification / Exact Alarm / Overlay permissions in Android Settings → verify Settings shows real status and in-app fallbacks still work.
5. Reboot phone → verify scheduled alarms restore via `BOOT_COMPLETED`.
