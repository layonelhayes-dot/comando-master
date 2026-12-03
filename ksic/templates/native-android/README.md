# KSIC Native Android template

This is a real Android application template built with Kotlin and Android Views.
It does not embed a WebView and does not use Capacitor.

Build locally with Android SDK + JDK 17:
```sh
gradle assembleDebug
```

The KSIC native builder workflow builds this template in CI and publishes a debug APK. The CI target is Android API 35, with a minimum supported API level of 23. The template build is validated independently from the hybrid KSI host.
Generated applications must replace the starter Activity and declare only the Android
permissions they actually use. Release signing must be supplied through protected CI
secrets; never commit keystores or passwords.
