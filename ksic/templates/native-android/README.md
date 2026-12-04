# KSIC Native Android template

This is a standalone Android application template built with Kotlin and Android Views.
It does not embed a WebView and does not use React or Capacitor.

## Declarative app specification

The KSIC Builder accepts a JSON specification with 1–12 screens. Each screen has a
unique ID, title, message, optional local counter and up to eight actions.

Example:

```json
{
  "start": "home",
  "screens": [
    {
      "id": "home",
      "title": "Bem-vindo",
      "message": "Aplicativo criado com KSIC.",
      "showCounter": true,
      "actions": [
        { "label": "CONTAR AÇÃO", "type": "increment_counter" },
        { "label": "ABRIR CONTEÚDO", "type": "navigate", "target": "details" }
      ]
    },
    {
      "id": "details",
      "title": "Mais recursos",
      "message": "Esta tela foi definida pela especificação JSON.",
      "actions": [
        { "label": "VOLTAR AO INÍCIO", "type": "navigate", "target": "home" },
        { "label": "ZERAR CONTADOR", "type": "reset_counter" }
      ]
    }
  ]
}
```

Supported action types:
- `navigate`: opens another screen by its ID.
- `increment_counter`: increments the local counter in SharedPreferences.
- `reset_counter`: resets the local counter.

The workflow validates the JSON before compilation: maximum 12 KB, 1–12 screens,
unique IDs, valid start screen and navigation targets, bounded text and action counts.
The validated JSON is written as an Android asset and rendered by the native Kotlin
activity. The back button returns through the in-app navigation history.

## Build output

The workflow compiles a debug APK and uploads it as the `ksic-native-debug-apk`
artifact. It also accepts app display name, Android application ID and accent color.

This is a declarative native screen/flow generator, not yet a complete arbitrary
natural-language app generator. Native forms, arbitrary data models, per-app Supabase
integration, hardware capabilities, release signing and on-device tests remain future
work.

Build locally with Android SDK + JDK 17:
```sh
gradle assembleDebug
```

Generated applications must declare only the Android permissions they actually use.
Release signing must be supplied through protected CI secrets; never commit keystores
or passwords.
