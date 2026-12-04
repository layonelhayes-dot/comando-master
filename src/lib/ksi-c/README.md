# KSIC — KSI Core Runtime

> KSI significa **Kinetic Solutions Interface**. KSIC é a ferramenta interna de runtime, APIs e geração de aplicativos da plataforma KSI.


KSIC is the KSI-owned, Capacitor-compatible application runtime. Its long-term role is to replace the third-party Capacitor runtime, not merely rename or wrap it.

## Runtime architecture
- **KSIC Runtime:** boot, health, module lifecycle and runtime state.
- **KSIC Bridge:** JavaScript-to-Android transport. Current transport is temporarily hosted by Capacitor's bridge.
- **KSIC Native Host:** first-party Android Java services for device/network metadata, camera handoff, app-private files and key/value storage, and scheduled notifications.
- **KSIC Modules:** versioned, capability-declaring modules registered before boot and initialized/health-checked by KSIC.
- **KSIC Storage:** app-private Android storage with web fallback and legacy Preferences migration.
- **KSIC Cloud:** Supabase authentication and synchronization; cloud does not replace local persistence.

## Current implementation
- Runtime lifecycle states: cold, starting, ready, degraded, stopped.
- Module registry with ID/version validation, duplicate protection, capability inventory, initialization, health checks and reverse-order shutdown.\n- In-process event bus with validated names, unsubscribe handles, listener limits and fault isolation.
- First-party Android Java bridge registered by the generated host.
- Native device/network, app-private key/value and file storage, camera permission/capture handoff, and scheduled notifications.
- Local snapshot/outbox persistence with Supabase sync.

## Migration boundary
The APK still uses Capacitor 7 for Android project generation, WebView hosting, JavaScript bridge transport, plugin registration and legacy Preferences migration. KSIC owns public app-facing contracts and first-party native services, but is not yet an independent replacement.

## Replacement roadmap
1. Complete KSIC runtime/module contracts and lifecycle.
2. Move every app capability behind KSIC module APIs and audit direct Capacitor imports.
3. Implement a KSIC-owned Android host and hardened JavaScript bridge with origin validation, allowlisted methods, bounded payloads, async request IDs and lifecycle handling.
4. Port native features and validate parity on physical Android devices.
5. Migrate local data without loss and test offline/restart/upgrade scenarios.
6. Remove Capacitor dependencies and generated runtime only after parity, regression tests and APK validation.

## Compatibility rules
- App features import KSIC APIs, not third-party Capacitor plugins directly.
- Keep the existing Android host until the KSIC host passes device tests.
- Never delete legacy storage or remove Capacitor before verified migration.
- Every capability must be permission-gated, input-validated and tested on-device.

## KSI Android Host and KSIC boundary

The KSI Android host is a first-party transport owned by the KSI application. It is
separate from the KSIC runtime: the host exposes a narrow set of Android primitives,
while KSIC organizes those primitives into reusable modules and capabilities that
future KSI-created applications can consume.

The Android host currently uses AndroidX WebKit's `WebMessageListener`, restricted
to the bundled `https://localhost` origin and the main frame. Requests use an
explicit method allowlist, request IDs, bounded message sizes, and structured
success/error responses. The current host-owned methods cover device information,
network state, app-private key/value storage, and app-private file reads/writes.

The TypeScript adapter prefers this first-party host when it is injected. Existing
Capacitor plugin calls remain as a compatibility fallback for capabilities not yet
migrated (including camera and notification permission/activity flows), and
Capacitor continues to host the current Android WebView while migration is in
progress. The KSIC runtime does not treat Capacitor as its engine or as its identity.

A successful CI APK build verifies compilation and packaging, not behavior on every
physical device. Camera, notifications, lifecycle edge cases, and device-specific
WebView support still require real-device validation before any Capacitor component
can be removed.

## Public application SDK

KSI-created applications import the stable `ksi` API from `src/lib/ksi-c`.
The initial API surface groups device metadata, network status, app-private
key/value storage, app-private files, camera permission/capture, and scheduled
notifications. The API delegates to KSI-owned facades; it does not expose
Capacitor plugin objects to application code. During migration, unsupported
native operations still use the documented compatibility adapter internally.

Example:

```ts
import { ksi } from "@/lib/ksi-c";

const device = await ksi.device.getInfo();
await ksi.storage.set("example", "saved locally");
const saved = await ksi.storage.get("example");
await ksi.files.write("notes.txt", "Hello from a KSI app");
```

The current SDK surface includes process-local `ksi.events.on/emit` for module communication. Event delivery is synchronous and in-memory; it is not a durable queue.\n\nThe current SDK surface is an initial version, not a claim of complete native
parity. Camera and notifications still rely on the temporary Capacitor adapter
until their first-party host implementations and device tests are complete.


## Official identity and expanded KSIC scope

KSI means **Kinetic Solutions Interface**. KSIC is an internal KSI tool, not a separate app. Its scope includes the runtime, native host integration, SDK, module lifecycle, security controls, diagnostics, and two app delivery targets: hybrid APKs and standalone native Android APKs.

## Builder foundations added

- `validateKsiBuildRequest` validates hybrid/native build metadata.
- `runKsiDiagnostics` provides an initial read-only runtime/host/network report.
- `ksic/templates/native-android` is a Kotlin + Android Views starter project with no WebView or Capacitor.
- `.github/workflows/ksic-native-android.yml` builds and uploads a standalone native debug APK. It is an initial native template pipeline, not yet a complete visual app generator or release-signing service.
- The existing Android workflow remains the hybrid APK pipeline while the independent KSI host is developed.


## Native builder: implemented capabilities and verification

The KSI-C workflow now accepts a natural-language app description from the KSI interface.
The server-side generator produces a bounded declarative specification, validates it
against an allowlisted schema, and passes it to the native Android build workflow.

The standalone Kotlin renderer supports multiple screens, navigation, bounded forms,
required-field validation, local form persistence, a local record list, record creation,
record editing by selecting a saved row, per-record deletion, and clearing records.
Records are isolated by screen and stored in app-private SharedPreferences, with a
500-record per-screen limit. The JSON specification is independently validated in
Python and covered by unit tests; the Android CI pipeline compiles the APK, installs and
launches it in an emulator, then exercises local record creation, display, editing and deletion
when the supplied specification exposes the CRUD controls.

This still does not provide arbitrary generated Kotlin code, relational/cloud CRUD,
authentication flows inside generated apps, external API connectors, camera/notification
features in the standalone template, release signing, or physical-device certification.
Those capabilities must not be represented as complete until implemented and tested.
