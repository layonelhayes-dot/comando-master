# KS-C security model — initial baseline

## Trust boundaries
- KSI is the platform; KS-C is an internal tool and runtime.
- Generated applications are untrusted workloads and must declare requested capabilities.
- The Android host is the only authority allowed to execute native operations.
- Supabase and build services are remote trust boundaries; privileged credentials never ship in APKs.

## Initial controls in the repository
- Android WebMessageListener is restricted to the bundled localhost origin and main frame.
- Native methods use an allowlist and bounded request payloads.
- App manifests are validated before they enter the planned package/build pipeline.
- Capability checks are deny-by-default: a requested capability is not a grant.
- Build inputs are validated and passed through workflow environment variables rather than interpolated into shell commands.

## Required before production
- Signed package manifests and artifact hashes verified before install/update.
- Per-app storage namespaces and explicit grants with revocation.
- Content Security Policy, navigation restrictions, origin separation and IPC authorization.
- Secret-free client builds; release signing via protected CI secrets.
- Audit events that avoid recording private user content.
- Penetration tests, dependency scanning and upgrade/rollback tests.

## Android isolation limit
Apps hosted in one Android package normally share its Linux UID and OS permission boundary. WebView origins, storage namespaces and API capabilities provide logical isolation, not a separate Android UID. Strong OS-level isolation requires separately installed packages (or a separate process under a separately provisioned package/UID). KS-C must not promise UID isolation for apps running inside one host APK.
