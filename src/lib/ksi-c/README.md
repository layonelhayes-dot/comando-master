# KSIC — KSI Runtime

KSIC is the platform-owned runtime layer inside the existing KSI application.

## Current stage

- Own public runtime identity and capability contracts.
- Centralized startup/health handshake.
- A single adapter boundary for native device and network access.
- Existing KSI features remain compatible while the adapter currently delegates to the Capacitor-backed native implementation.

## Migration rule

New application features should depend on `src/lib/ksi-c` rather than importing Capacitor plugins. Native Kotlin implementations will replace the adapter capability-by-capability after parity tests exist.

## Important

This first stage does **not** remove Capacitor from the APK. Removing it before replacing camera, device, filesystem, notifications, network, and preferences would break native functionality. The actual Kotlin bridge and Gradle integration are the next migration stages.
