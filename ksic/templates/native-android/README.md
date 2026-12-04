# KSIC Native Android template

This is a standalone Android application template built with Kotlin and Android Views.
It does not embed a WebView and does not use React or Capacitor.

The KSIC App Builder and workflow `.github/workflows/ksic-native-android.yml` accept:
- app display name and Android application ID
- first-screen title and welcome message
- second-screen title and message
- primary action button label and accent color

The generated APK contains two native screens with forward/back navigation, a working
local action counter, and persistence through Android SharedPreferences. The workflow
validates all input values, compiles a debug APK and uploads it as the
`ksic-native-debug-apk` artifact.

This is a reusable native starter, not yet an arbitrary natural-language app generator.
Dynamic screen counts, custom forms and data models, per-app Supabase integration,
hardware capabilities, automated release signing and on-device tests still need to be
implemented and validated for each app specification.

Build locally with Android SDK + JDK 17:
```sh
gradle assembleDebug
```

Generated applications must declare only the Android permissions they actually use.
Release signing must be supplied through protected CI secrets; never commit keystores
or passwords.
