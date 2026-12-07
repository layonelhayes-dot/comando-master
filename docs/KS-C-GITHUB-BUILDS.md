# KS-C GitHub project builds — Android initial pipeline

## Scope

The \`KS-C GitHub Project Android Builder\` workflow receives a repository and a **full immutable 40-character commit SHA**, checks out that exact revision, scans it with the KSI Security Guard, validates its Capacitor configuration and lockfile, then builds a debug APK.

The source repository is never modified. The build returns:
- \`app-debug.apk\`
- \`ks-c-build-provenance.json\` containing repository, commit SHA, application ID, variant and SHA-256.

## Required source project contract

The source project must contain:
- \`package.json\` with a \`build\` script.
- A committed lockfile: \`package-lock.json\`, \`pnpm-lock.yaml\`, \`yarn.lock\` or \`bun.lock\`.
- \`@capacitor/core\`, \`@capacitor/cli\` and \`@capacitor/android\` dependencies.
- \`capacitor.config.json\`, \`.ts\`, \`.js\` or \`.mjs\` with literal \`appId\`, \`appName\` and \`webDir\`.
- A \`.gitignore\` that ignores \`.env*\` and explicitly preserves \`!.env.example\`.
- No tracked \`.env\` files, private keys, recognizable API tokens or symlinks.

The \`server.url\` remote option is rejected. The APK must package local build assets.

## Private repositories

For public repositories, the workflow can use the repository's read-only \`GITHUB_TOKEN\`.

For private source repositories, configure a repository Actions secret named \`KS_C_SOURCE_READ_TOKEN\` with a fine-grained token restricted to the source repositories and **Contents: Read-only**. The token is used only in the source-checkout job, with \`persist-credentials: false\`. It is not passed to the build job or source build scripts.

The build job receives only the validated source artifact. No source-read token, deployment token, API key or signing key is made available to package installation or build scripts.

## Build execution hardening

The generic Android builder applies defense in depth before running project-controlled code:

- The build job has read-only repository permissions and receives no source-read token, deploy token, signing key or provider API key.
- The validated source is built under a dedicated unprivileged Linux UID, not the GitHub runner account. The project process therefore cannot read the runner user's private home or its process environment through same-UID process inspection.
- Trusted KS-C scripts are copied to a root-owned, read-only directory outside the project tree. The original trusted checkout is removed from the workspace before the project build starts.
- The child process receives a small allowlisted environment containing only toolchain paths and Android/Java settings. GitHub Actions, OIDC, cache, artifact and credential environment variables are not forwarded.
- Dependency lifecycle scripts are disabled during installation (`npm/pnpm/bun --ignore-scripts`; Yarn `--mode=skip-builds`). Only the project's explicit `build` script is invoked afterward.
- Node/Corepack, Gradle and Android user caches/configuration are redirected to a temporary build-user home. Build steps have bounded timeouts, and timeout cleanup terminates the process group.
- The job has a 45-minute upper bound and publishes only the APK and provenance file after package/application-ID verification.

**Residual risk:** this is a credential-minimized, unprivileged build on an ephemeral GitHub-hosted runner, not a fully isolated no-network sandbox. Project build scripts still need network access for dependencies and may consume runner CPU/memory until the timeout. Projects that require dependency install lifecycle scripts may not build under the secure default; those packages need explicit review before any exception is considered.

## Current limitations

- This initial workflow produces Android **debug APK** only.
- It does not sign release APK/AAB packages or publish to a store.
- iOS requires a separate macOS/Xcode pipeline and Apple signing credentials.
- Windows requires a separate desktop adapter (Tauri or Electron) and installer workflow.
- A green template build is not evidence that an arbitrary project has passed installation or device testing.
