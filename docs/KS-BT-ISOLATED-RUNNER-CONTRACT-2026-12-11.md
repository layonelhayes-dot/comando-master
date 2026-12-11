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
