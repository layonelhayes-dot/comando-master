# KS-C security model — Phase 4 hardening

## Trust boundaries
- KSI is the owner-operated platform; KS-C is an internal runtime and packaging tool.
- Generated applications are untrusted workloads and must declare requested capabilities.
- The Android host is the only authority allowed to execute native operations.
- Supabase and build services are remote trust boundaries; privileged credentials never ship in client bundles or APKs.

## Enforced controls
- KSI access requires an authenticated Supabase user whose server-side membership is both `role = owner` and `status = approved`. UI and Edge Function checks use the same rule; email and editable user metadata are not authorization inputs.
- The Command Center verifies the Supabase user token and owner membership before buffering large JSON/file request bodies or invoking privileged integrations.
- RLS is enabled on all KSI public data tables. Browser-facing membership/chat tables have owner-scoped policies. STINGER tasks, project memory, access requests, signup rate-limit records and one-time operation approvals have no client grants and remain service-role-only; missing RLS policies on these five tables are intentional deny-by-privilege, not public access.
- Private integration credentials remain in the private vault and server-side Edge Function secrets; the client uses only a publishable Supabase key.
- Supabase integration URLs are allowlisted to exact 20-character project references on `*.supabase.co` or `*.supabase.in`; credentials, custom ports, paths, query strings and deceptive suffixes are rejected before any server-side request.
- The Android WebMessageListener is restricted to the bundled localhost origin and main frame; native bridge methods are allowlisted and input-bounded.
- The Windows Tauri adapter exposes only the allowlisted KSI host methods; Rust validates file/key names, blocks path separators/traversal, caps individual values/files at 150 KB and aggregate key/value storage at 1 MB, and writes inside the app-private data directory. Camera capture uses the WebView media permission flow; scheduled notifications are session-bound Web notifications, not persistent OS schedules.
- The Android wrapper applies a Content Security Policy that disallows object embedding and limits network connections to the KSI origin and Supabase.
- STINGER browser automation accepts HTTPS only, rejects private/reserved hostnames and IP literals, and checks DNS answers for each browser request before allowing it. This is defense in depth, not a complete DNS-rebinding guarantee: production Browserless execution still needs network-level egress restrictions that block private, loopback, link-local and metadata ranges.
- Request bodies, archive extraction, generated files, browser actions and diagnostic logs have explicit size/type limits; provider secrets are redacted before diagnostic logs are returned.
- GitHub Actions checkout, Node, Java and artifact actions were upgraded to Node 24-compatible major releases; Gradle setup was upgraded to `gradle/actions/setup-gradle@v6` (Node 24) and explicitly uses the GitHub-native `basic` cache provider. setup-node automatic package caching is disabled in these workflows.
- Gitleaks scans the full Git history. Its only exceptions are five individually fingerprinted synthetic test fixtures in two redaction/credential-parser test files; current versions also carry inline `gitleaks:allow` markers. No production paths or secret-scanning rules are broadly excluded.
- Provider credentials are intercepted and redacted before chat persistence or model calls; storing them in the project vault requires an explicit confirmation prompt. Critical external side effects require explicit owner confirmation. STINGER repository execution additionally requires a server-issued, single-use approval bound to the authenticated owner, exact repository, branch, request text and execution context; approvals expire after five minutes and are consumed server-side before execution. The approval ledger is service-role-only and protected by RLS.

## Repository and supply-chain exposure
- The GitHub repository is currently public. This audit found only public Supabase project identifiers/URL and publishable client keys in the tracked `.env`; no service-role, secret API or private key value was identified there. Public visibility still exposes all source code and commit history. The owner must decide whether to switch the repository to private; this audit did not change repository visibility.
- The current consolidation branch has committed npm lockfiles at the root, `android-wrapper/package-lock.json` and `desktop-wrapper/package-lock.json`; the previous `bun.lock` was removed. The packaging workflows use `npm ci` for these projects, so the checked-in lockfiles are the reproducibility source for CI. Re-check that every future dependency change updates the matching lockfile and that all workflows continue using frozen installs.
- Blocking npm audits cover the application and packaging dependency graphs. The Android wrapper has a documented temporary exception for a high-severity `tar` advisory in the `@capacitor/cli` development/build dependency; the exception is acceptable only while the package remains dev-only and runtime dependency audits stay clean. This is not a claim that the package itself is patched.

## Supabase findings and external control
- The five service-only tables reported by the Supabase RLS linter without policies are not client-accessible: `anon` and `authenticated` have no table privileges; `service_role` has the required backend privileges. Keep them service-only.
- Supabase Auth leaked-password protection is still disabled. Supabase documents this feature as available on Pro plans and above; the linked organization is currently on the Free plan. Enabling it therefore requires an owner-approved plan upgrade, then turning on the control in Auth password-security settings. No plan change or billing action was taken. This remains an explicit release prerequisite.

## Required before production
- Enable leaked-password protection and verify password policy in Supabase Auth.
- CI now emits unsigned JSON provenance manifests and SHA-256 hashes for Android APK/AAB, native Android APK, iOS XCArchive and Windows MSI. Signing those manifests and verifying them before install/update remain release requirements.
- Per-app storage namespaces and explicit grants with revocation.
- Release signing via protected CI secrets.
- Audit events that avoid recording private user content.
- Penetration tests, dependency scanning and upgrade/rollback tests.
- Physical installation and validation on target devices.

## Android isolation limit
Apps hosted in one Android package normally share its Linux UID and OS permission boundary. WebView origins, storage namespaces and API capabilities provide logical isolation, not a separate Android UID. Strong OS-level isolation requires separately installed packages (or a separate process under a separately provisioned package/UID). KS-C must not promise UID isolation for apps running inside one host APK.
