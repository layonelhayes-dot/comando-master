# KSIC — KSI Core Runtime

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
- Module registry with ID/version validation, duplicate protection, capability inventory, initialization, health checks and reverse-order shutdown.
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
