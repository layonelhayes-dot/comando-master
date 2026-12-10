# KS-C Native Android template

This is a standalone Android application template built with Kotlin and Android Views.
It does not embed a WebView and does not use React or Capacitor.

## Declarative app specification

The KS-C Builder accepts a JSON specification with 1–12 screens. Each screen has a
unique ID, title, message, optional local counter, up to 12 form fields and up to eight actions.

Example:

```json
{
  "start": "home",
  "screens": [
    {
      "id": "home",
      "title": "Bem-vindo",
      "message": "Aplicativo criado com KS-C.",
      "showCounter": true,
      "actions": [
        { "label": "CONTAR AÇÃO", "type": "increment_counter" },
        { "label": "ABRIR CONTEÚDO", "type": "navigate", "target": "details" }
      ]
    },
    {
      "id": "details",
      "title": "Mais recursos",
      "message": "Preencha e salve os dados localmente.",
      "showRecords": true,
      "fields": [
        { "id": "name", "label": "Seu nome", "placeholder": "Digite seu nome", "required": true, "maxLength": 80 },
        { "id": "email", "label": "E-mail", "placeholder": "voce@exemplo.com", "required": false, "maxLength": 120 }
      ],
      "actions": [
        { "label": "SALVAR REGISTRO", "type": "save_record" },
        { "label": "LIMPAR REGISTROS", "type": "reset_records" },
        { "label": "VOLTAR AO INÍCIO", "type": "navigate", "target": "home" }
      ]
    }
  ]
}
```

Supported action types:
- `navigate`: opens another screen by its ID.
- `increment_counter`: increments the local counter in SharedPreferences.
- `reset_counter`: resets the local counter.
- `save_form`: validates required fields and saves values locally in SharedPreferences.
- `reset_form`: clears the current screen's saved form values.
- `save_record`: creates a local record or updates the selected record.
- `reset_records`: removes all records stored for the current screen.
- Set `showRecords: true` to render the local record list. Tap a record to load it into the form for editing; each record has an explicit delete action.

Records are stored per screen in the app's private Android SharedPreferences. This is an on-device CRUD foundation; cloud synchronization and relational database support are separate capabilities and are not implied by local CRUD.

The workflow validates the JSON before compilation: maximum 12 KB, 1–12 screens,
unique IDs, valid start screen and navigation targets, bounded text, fields and action counts, field IDs, required flags and maximum lengths.
The validated JSON is written as an Android asset and rendered by the native Kotlin
activity. The back button returns through the in-app navigation history.

## Build output

The workflow compiles a debug APK and uploads it as the `ks-c-native-debug-apk`
artifact. It also accepts app display name, Android application ID and accent color.

This is a declarative native screen/flow generator, not yet a complete arbitrary
natural-language app generator. Arbitrary data models, CRUD, per-app Supabase
integration, hardware capabilities, release signing and on-device tests remain future
work.

Build locally with Android SDK + JDK 17:
```sh
gradle assembleDebug
```

Generated applications must declare only the Android permissions they actually use.
Release signing must be supplied through protected CI secrets; never commit keystores
or passwords.
