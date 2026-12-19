# Suraksh Android AutoSOS Background Monitoring Service

Web browsers suspend JavaScript timers and `DeviceMotionEvent` listeners when the phone screen is locked, the browser tab is switched, or the OS enters background sleep.

This folder provides a native **Kotlin** Android foreground-service module targeting your existing Suraksh Android repository (`namespace = "com.example"`, `minSdk = 24`, `targetSdk = 36`) that runs reliably with the screen off and talks to the existing Suraksh web backend over HTTPS.

## Files

- `AutoSosConfig.kt` — configuration, user/contact snapshots, and `AutoSosHostBridge` so the service reuses your existing Room/DataStore contacts, profile, and Firebase Auth ID token without duplicating storage.
- `FallImpactDetectorEngine.kt` — the same 4-stage multi-sensor state machine used in the web app (free-fall/impact + gyroscope + orientation shift + post-impact stillness + 30s cooldown).
- `AutoSosBackendClient.kt` — zero-dependency HTTPS client (`HttpURLConnection` + `org.json`) calling `/api/autosos/trigger`, `/api/autosos/events/:id/location`, and `/api/autosos/events/:id/resolve` with `Authorization: Bearer <Firebase ID token>`.
- `AutoSosMonitoringService.kt` — Android 14+ foreground service (`specialUse` + `location` when permitted) with countdown cancel/activate notification actions, immediate-calling mode, and `FusedLocationProviderClient` periodic updates during active SOS.
- `AndroidManifest.snippet.xml` — required permissions and `<service>` declaration.

## No Extra Gradle Dependencies

The module uses only standard Android SDK APIs, `androidx.core`, `org.json`, `kotlinx-coroutines-android`, and `com.google.android.gms:play-services-location` (already present in the Suraksh Android project).

## Integration Steps

1. Copy the four `.kt` files into `app/src/main/java/com/example/autosos/`.
2. Merge `AndroidManifest.snippet.xml` into `app/src/main/AndroidManifest.xml`.
3. In your `Application.onCreate()`, set `AutoSosDependencies.hostBridge` returning your existing Firebase ID token, AutoSOS settings (including your deployed HTTPS Suraksh backend URL), user profile, and prioritized emergency contacts.
4. Request the required runtime permissions before calling `AutoSosMonitoringService.start(context)`.
5. Call `AutoSosMonitoringService.stop(context)` when the user disables AutoSOS, and `AutoSosMonitoringService.resolveActive(context)` when the user marks the alert resolved.

## Required Runtime Permissions

- **Location (API 23+)**: `ACCESS_FINE_LOCATION` (and `ACCESS_COARSE_LOCATION`). Required to share live GPS during an alert and to attach `FOREGROUND_SERVICE_TYPE_LOCATION`.
- **Background Location (API 29+)**: `ACCESS_BACKGROUND_LOCATION`. On Android 11+ (API 30+), this must be requested *after* foreground location is granted; Android directs the user to system settings ("Allow all the time").
- **Notifications (API 33+)**: `POST_NOTIFICATIONS`. Required so the persistent monitoring notification and the cancel countdown notification are visible.
- **High Sampling Rate Sensors (API 31+)**: `HIGH_SAMPLING_RATE_SENSORS` (normal install-time permission, already in the manifest snippet).
- **Foreground Service Types (API 34+)**: `FOREGROUND_SERVICE_SPECIAL_USE` and `FOREGROUND_SERVICE_LOCATION`. On Google Play Console, declare the `specialUse` subtype justification (already included in the manifest snippet).

## Platform Limitations & Battery Optimization

- **Android OEM battery killers**: Devices from Xiaomi/Redmi (MIUI/HyperOS), Samsung, OnePlus, Vivo, and Oppo may pause or stop foreground services after extended screen-off time unless the user sets battery usage for Suraksh to **Unrestricted** (exempt from battery optimization).
- **Wake lock & battery use**: Continuous accelerometer monitoring while the screen is locked uses a timeout-bounded `PARTIAL_WAKE_LOCK` (30-minute window in the snippet). Expect noticeable battery drain compared to normal standby; users should enable AutoSOS only when needed (e.g., commuting or walking alone).
- **No direct telecom credentials on device**: Twilio/Exotel and AI API keys stay strictly on the Suraksh backend. The Android device only sends the signed-in user's Firebase ID token.
- **Accuracy caveat**: A sudden drop of the phone cannot confirm whether the user fell or is injured. Alerts always report a *possible phone drop or impact*.
