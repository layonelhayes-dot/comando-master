# KS-BT Isolated Runner Contract — 2026-12-11

## Implemented

- Detects supported project profiles from repository paths: Node, Android Gradle, Python, Go and Rust.
- Requires an exact 40-character commit SHA.
- Requires lockfiles for Node and Rust profiles.
- Produces argument-array commands (no shell command concatenation).
- Requires a disposable checkout, no credentials, restricted network and workspace-only filesystem.
- Validates runner result identity against the exact repository and SHA.
- Validates test counts, status, duration and bounded evidence references.
- Integrates plan creation and result validation into the local specialist dispatcher and central runtime.

## Not implemented

The plan generator does not execute commands and is not itself a sandbox. No arbitrary repository code is run from the KSI application. A real runner still requires a separately provisioned ephemeral execution service, network egress controls, resource limits, artifact storage and a worker identity. No service, token, secret or production infrastructure was provisioned in this change.

## KNIA Test Engineer boundary (2026-12-17)

- The native KSI Test Engineer produces a bounded JSON test plan with positive, negative, regression, boundary and security cases. Model output cannot specify shell commands, container images, host paths or network permissions.
- Repository inspection is read-only and tied to an immutable ref. Test execution is requested separately by the trusted orchestrator.
- A result is accepted as trusted only when repository and exact commit SHA match, counts are internally consistent, evidence references are present, and an injected KS-BT verifier validates the signed evidence manifest.
- The current `runSandboxedCommand` adapter parses console output with `attested: false`. Those summaries are diagnostic only and are intentionally rejected by the Test Engineer as trusted pass evidence.
- The verifier callback is an integration contract, not a production cryptographic verifier. No signing key, evidence store, isolated worker service or verifier endpoint is currently provisioned. Until those components are deployed and exercised end-to-end, the Test Engineer can create plans but cannot claim operational isolated execution.
- No deployment, worker provisioning, secret creation or production change is included in this implementation.
