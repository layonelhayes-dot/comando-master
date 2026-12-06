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

## Current limitations

- This initial workflow produces Android **debug APK** only.
- It does not sign release APK/AAB packages or publish to a store.
- iOS requires a separate macOS/Xcode pipeline and Apple signing credentials.
- Windows requires a separate desktop adapter (Tauri or Electron) and installer workflow.
- A green template build is not evidence that an arbitrary project has passed installation or device testing.
