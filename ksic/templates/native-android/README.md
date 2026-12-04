# KSIC Native Android template

This is a standalone Android application template built with Kotlin and Android Views.
It does not embed a WebView and does not use React or Capacitor.

The GitHub Actions workflow `.github/workflows/ksic-native-android.yml` accepts:
- app display name and Android application ID
- initial screen title and welcome message
- primary accent color

It validates those values, compiles a native APK and uploads it as the
`ksic-native-debug-apk` artifact. The starter demonstrates native UI and local
persistence through Android SharedPreferences. It is a generator foundation:
product-specific screens, backend integration, hardware capabilities, automated
release signing and on-device tests still need to be added for each app's spec.

Build locally with Android SDK + JDK 17:
```sh
gradle assembleDebug
```

Generated applications must declare only the Android permissions they actually use.
Release signing must be supplied through protected CI secrets; never commit keystores
or passwords.
