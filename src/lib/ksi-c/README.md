# KSIC — KSI Runtime

KSIC is the platform-owned runtime layer inside the existing KSI Android application.

## Implemented foundation

- Own runtime identity, version and capability contracts.
- Startup health handshake when the Android app launches.
- First-party Kotlin plugin registered by the generated Android host.
- Native device metadata through `KSINative.getDeviceInfo`.
- Native Android connectivity detection through `KSINative.getNetworkStatus`.
- Native app-private key/value storage through Android `SharedPreferences`.
- Migration of the previous KSI snapshot and sync-outbox values from Capacitor Preferences into KSIC storage.
- Supabase remains the cloud synchronization layer; KSIC local storage is the offline source of truth.

## Still using Capacitor during migration

Capacitor currently provides the WebView/JavaScript transport and the not-yet-migrated camera, file and local-notification capabilities. This is intentional: removing the transport or plugins before their replacements exist would break the APK and risk user data.

## Migration sequence

1. Move every app feature behind the `src/lib/ksi-c` and `src/lib/ksi-core/native.ts` facades.
2. Replace camera permission/capture, file APIs and notification scheduling with tested first-party Android implementations.
3. Build and test a KSI-owned WebView bridge and lifecycle layer.
4. Only after feature parity and device tests, remove Capacitor dependencies and its generated Android runtime.

## Rules

- New app features must not import Capacitor plugins directly.
- All native capabilities require explicit validation, bounded input and app-private storage.
- Never remove a legacy implementation until its replacement passes Android build and on-device tests.
