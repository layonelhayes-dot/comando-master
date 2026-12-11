# KSI Windows Desktop

Windows packaging adapter owned by KS-C. The desktop shell uses Tauri 2 and bundles the same KSI React interface locally; it does not load the production UI from a remote website.

## Build

Requires Node.js 22, Rust stable, and the Microsoft C++ Build Tools / WebView2 runtime.

```powershell
# Na raiz do repositório, instale as dependências da aplicação KSI.
npm install --no-audit --no-fund --legacy-peer-deps

# Depois instale as dependências do adaptador Windows.
cd desktop-wrapper
npm install --no-audit --no-fund
npm run tauri:build
```

The MSI is produced under `src-tauri/target/release/bundle/msi/`.

## Security boundary

- The UI is bundled locally; Supabase and provider APIs are accessed through their existing authenticated HTTPS flows.
- No GitHub, Supabase service-role, provider, signing, or CI credentials belong in the desktop bundle.
- The Tauri shell intentionally exposes no arbitrary filesystem or shell command API.
- Windows native capability parity with the Capacitor Android/iOS bridges remains a separate implementation/validation item; browser-safe KSI functionality is available in this first desktop package.

The CI workflow builds an unsigned MSI artifact. Code-signing certificates and SmartScreen reputation require owner-controlled release credentials and remain in the final operational validation stage.