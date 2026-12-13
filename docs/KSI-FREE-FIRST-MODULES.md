# KSI Free-First Specialist Modules

## Current implementation boundary

The eight initial specialist modules have deterministic TypeScript core operations and no mandatory paid provider:
- KS-BT: test plan validation, result summaries, regression grouping. Actual command execution remains with an explicitly approved runner.
- KS-T: explainable technology scoring and reports. Research evidence must be supplied; no automatic installation or integration.
- KS-3D: offline box mesh generation, mesh validation, OBJ and ASCII STL export.
- KS-S: security evidence normalization, secret redaction and reports. It does not claim scanners ran unless execution evidence says so.
- KS-V: SHA-256 manifests, integrity verification and restore preflight. This core does not overwrite files or provide unlimited cloud backup.
- KS-I: deterministic operational metrics and bottleneck summaries; no unsupported prediction.
- KS-N: integration endpoint policy, permission checks and retry calculation. It does not connect or install services automatically.
- KS-Ts: local ledger calculations and budget thresholds in integer cents. It does not access banks, charge cards or move money.

KS-DB and KS-F are now being developed separately in PR #16. Their initial foundations are documented in `KS-DB-KS-F-FOUNDATION.md`.

## Free resource policy

Core logic uses the existing TypeScript/Vitest stack and platform Web Crypto where available. No new runtime dependency, paid API, subscription, cloud worker, paid browser automation, paid database, or new hosting service is required. Existing connected providers remain optional and may have their own quotas or costs; deterministic specialist cores do not call them.

## Security boundaries

- Discovery is not authorization.
- Every protected operation has an explicit permission and approval policy; read-only analysis may run without per-operation approval.
- KS-T recommendations never install dependencies.
- KS-N rejects insecure/local endpoints and only evaluates policy; callers must still enforce network egress protections.
- KS-V restore is preflight-only.
- KS-S redacts common credential formats and must be treated as defense-in-depth, not a replacement for secret scanning.
- KS-BT does not execute arbitrary project scripts in the browser.
- KS-Ts records and calculates only.
- KS-DB produces parameterized SQL plans; a trusted driver and authorization context are required for execution.
- KS-F validates repository snapshots and prepares commit plans; a trusted isolated Git adapter and explicit owner approval are required for writes.

## Not implemented by these cores

Full browser E2E orchestration, automated external technology crawling, image-to-3D inference, GLB/GLTF/FBX exporters, active security scanning, persistent encrypted backup storage, predictive analytics, live integration provisioning, production database driver provisioning, isolated Git execution, and billing/payment rails are not included. They require additional free/local adapters and explicit tests.
