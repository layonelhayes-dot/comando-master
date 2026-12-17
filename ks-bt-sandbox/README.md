# KS-BT disposable sandbox adapter

This package contains the first server-side execution adapter for KS-BT. It is deliberately separate from the browser bundle and from the STINGER worker. It does not expose a shell endpoint, accept arbitrary commands, or inherit server credentials into the test container.

## Execution sequence

1. A trusted service checks out the requested GitHub repository and exact commit SHA.
2. `prepareSandboxWorkspace` verifies the checkout HEAD and GitHub origin, requires a clean tracked worktree, reads only Git-indexed regular files, rejects symlinks/submodules and credential-shaped files/content, and copies the files into a private UUID workspace. Untracked and ignored files (including local environment files) are never copied.
3. The trusted service supplies the resulting workspace path and the signed-off platform command profile to `runSandboxedCommand`.
4. The adapter validates the trusted workspace manifest, exact repository/SHA, immutable image digest and exact allowlisted commands before invoking Docker without a shell.
5. Each phase runs in its own disposable container. The workspace is the only writable bind mount; no Docker socket, Git metadata, service credentials or host environment is passed through.
6. The runner parses recognized console output (JUnit XML, TAP, Go JSON, pytest, Cargo, Gradle, Vitest and Jest summaries) into normalized counts marked `attested: false`. Repository-controlled test code can print forged summaries, so these counts are diagnostic only and must never satisfy the delivery gate by themselves. Unknown or inconsistent output yields `testSummary: null`; a zero exit code alone is not sufficient evidence of executed tests.
7. The caller must collect test/build artifacts and upload evidence to a separately controlled store, then call `cleanupSandboxWorkspace`. A TTL janitor must remove abandoned UUID workspaces.

## Container security profile

- Docker image is pinned as `registry/name@sha256:<64 hex>`; mutable tags are rejected.
- Image pull is disabled at runtime (`--pull=never`). Images and dependency caches must be preloaded by the service operator.
- Network is disabled (`--network=none`); package installation is offline only.
- Root filesystem is read-only; only the per-job workspace is writable.
- Runs as UID/GID 65532, drops all Linux capabilities and disables privilege escalation.
- 4 GiB memory and swap ceiling, 2 CPU cores, 128 PIDs, 30-minute maximum per phase.
- `/tmp` is a 2 GiB noexec/nosuid/nodev tmpfs. A fixed image-owned shell bootstrap copies `/opt/ksi-cache` into this per-job tmpfs before executing the allowlisted command, so tools can write cache metadata without mutating the immutable image. Images must contain `/bin/sh`, `cp`, `mkdir` and their prewarmed offline caches.
- No secrets or credentials are injected into the container.
- Standard output/error are bounded and passed through secret-pattern redaction.

The adapter is defense in depth, not a claim that containers are an absolute security boundary. Production deployment should use a dedicated, disposable worker host or VM with a patched Docker/OCI runtime, no sensitive co-tenancy, restricted outbound access at the host layer, and a cleanup/rebuild policy.

## Supported first profiles

- Node: npm with a committed `package-lock.json`; `npm ci --offline --ignore-scripts`, then test and build scripts.
- Go: test/build with module proxy and checksum network access disabled.
- Rust: locked offline test/build; requires `Cargo.lock`.
- Android Gradle: Unix `gradlew` only, offline test and debug assemble.
- Python: pytest and bytecode compile using packages preloaded in the curated image; no package installation is performed.

pnpm, Yarn, Bun, Windows batch Gradle wrappers and projects requiring live dependency downloads are rejected for now. Missing offline dependencies fail closed rather than enabling network access.

## Server-side configuration

- Set `KS_BT_WORKSPACE_ROOT` to an absolute, private directory owned by the runner service. It must exist before staging.
- Configure the trusted image digest in the server environment using `KS_BT_NODE_IMAGE`, `KS_BT_PYTHON_IMAGE`, `KS_BT_GO_IMAGE`, `KS_BT_RUST_IMAGE` or `KS_BT_ANDROID_GRADLE_IMAGE`. The request image must exactly match that platform setting; arbitrary image references are rejected.
- Provide a preloaded, trusted immutable image digest for the selected platform. The image must contain the exact runtime/toolchain, `/bin/sh`, `cp`, `mkdir` and prewarmed offline caches under `/opt/ksi-cache` (npm, Gradle, Go and Cargo as applicable). The cache is copied into the per-job tmpfs before each command phase.
- Images must not contain credentials, Docker sockets, SSH agents or cloud metadata access.
- Keep source checkout credentials outside the workspace. The staging process copies tracked files only and does not copy `.git`.

## Current integration boundary

The Docker execution adapter and its contract tests are committed, but no Docker worker service, image registry, queue/table, artifact store or KSI UI entry point has been provisioned or connected yet. The adapter is not callable from the browser and is not activated by the STINGER queue. Do not mark KS-BT sandbox execution operational until a dedicated server-side worker, immutable images, job persistence, artifact evidence, cleanup monitoring and end-to-end tests are deployed and validated.

## Local contract tests

```sh
node --check ks-bt-sandbox/runner.mjs
node --check ks-bt-sandbox/workspace.mjs
node --test ks-bt-sandbox/*.test.mjs
```

## Test report normalization

`reports.mjs` accepts bounded reports only (maximum 1 MiB), rejects XML external entity declarations, counts individual JUnit testcases rather than trusting suite totals, deduplicates Go terminal events by test identity, and refuses inconsistent or empty summaries. Supported formats are JUnit XML, TAP, Go `go test -json`, pytest text summaries, Cargo summaries, Gradle summaries, Vitest summaries and Jest summaries. Unrecognized output is deliberately not converted into invented test counts. Console-derived summaries are explicitly untrusted and cannot satisfy the delivery gate; trustworthy, separately collected and integrity-protected framework reports are still required.

## Result status semantics

- `failed` means a command failed or a recognized diagnostic test report recorded failures.
- `timed_out` means a phase exceeded its execution deadline.
- `completed_unattested` means all allowlisted commands exited successfully, but the runner has not independently attested test execution. It is **not** a passing test result.
- This adapter never returns `passed` from a zero exit code or console-parsed summary. A trusted KS-BT service must collect integrity-protected reports and verify a signed evidence manifest before the KSI Test Engineer can return an attested result.
