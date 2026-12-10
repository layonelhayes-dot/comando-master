# KSI Free-First Specialist Modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add tested, free-first implementations for KS-BT, KS-T, KS-3D, KS-S, KS-V, KS-I, KS-N, and KS-Ts without replacing KSI/STINGER/KS-C.

**Architecture:** Implement small TypeScript capability packages under `src/lib/specialists/`, each deterministic and independently testable. Add one shared typed registry and tests; preserve existing STINGER registry and wire discovery through an adapter rather than making modules autonomous services.

**Tech Stack:** Existing TypeScript, Vitest, browser Web Crypto, existing React/Capacitor/Supabase/GitHub integrations; no new paid service and no mandatory new runtime dependency.

**Spec:** `docs/superpowers/specs/2026-12-10-ksi-free-specialist-modules-design.md`

## Global Constraints
- Cost of mandatory external services: R$ 0.
- Exclude KS-DB and KS-F entirely.
- Preserve KSI, STINGER, KS-C and existing owner approval model.
- No merge to `main`, deployment, payment, subscription, or external destructive action.
- Existing optional provider integrations must not become module dependencies.
- Do not log or return secret values.
- Only mark a capability available when its core operation is implemented and tested.

## Review Focus
- Malformed or oversized untrusted project input must fail closed.
- URLs targeting localhost, private, link-local, or non-HTTPS endpoints must not be accepted by network adapters.
- Backup restore must not overwrite mismatched or unverified files.
- Currency arithmetic must remain exact in integer cents, including negative adjustments.
- 3D exporters must reject NaN/Infinity, invalid indices, degenerate geometry, and oversized meshes.
- Modules must not bypass STINGER's approval boundary or execute arbitrary scripts.

---

### Task 1: Shared specialist contracts and registry

**Files:**
- Create: `src/lib/specialists/contracts.ts`
- Create: `src/lib/specialists/registry.ts`
- Test: `src/test/specialist-registry.test.ts`

**Interfaces:**
- Produces `SpecialistId`, `SpecialistDescriptor`, `SpecialistPermission`, `SpecialistResult<T>`, `SPECIALIST_CATALOG`, `getSpecialist(id)`, and `validateSpecialistDescriptor()`.
- IDs: `ks-bt`, `ks-t`, `ks-3d`, `ks-s`, `ks-v`, `ks-i`, `ks-n`, `ks-ts`.

- [ ] Write failing tests for exact catalog coverage, unique IDs, permission metadata, and rejection of unavailable modules marked enabled.
- [ ] Run the targeted Vitest test and confirm failure.
- [ ] Implement the shared contracts and eight descriptors with honest initial capability status.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: add free-first specialist module contracts`.

### Task 2: KS-BT test planning and evidence

**Files:**
- Create: `src/lib/specialists/ks-bt.ts`
- Test: `src/test/ks-bt.test.ts`

**Interfaces:**
- Produces `createTestPlan()`, `validateTestCase()`, `summarizeTestResults()`, `groupRegressionFailures()`.
- Test results include command, status, duration, timestamp, and evidence references; no shell execution in the browser.

- [ ] Test required fields, duplicate test IDs, invalid durations, failure grouping, and empty result summaries.
- [ ] Run targeted test and confirm failure.
- [ ] Implement deterministic planning, validation, and summarization; delegate actual execution to explicitly approved existing runners.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: implement KS-BT test planning and evidence`.

### Task 3: KS-T technology evaluation

**Files:**
- Create: `src/lib/specialists/ks-t.ts`
- Test: `src/test/ks-t.test.ts`

**Interfaces:**
- Produces `evaluateTechnology()`, `rankTechnologyCandidates()`, `buildTechnologyReport()`.
- Score is deterministic and explainable; unknown license/security facts lower confidence and are never treated as verified.

- [ ] Test weighted criteria, missing evidence, invalid cost, and deterministic ordering.
- [ ] Run targeted test and confirm failure.
- [ ] Implement evaluation and report functions; never install or integrate a candidate.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: implement KS-T technology evaluation`.

### Task 4: KS-3D offline geometry core

**Files:**
- Create: `src/lib/specialists/ks-3d.ts`
- Test: `src/test/ks-3d.test.ts`

**Interfaces:**
- Produces `createBoxMesh()`, `validateMesh()`, `exportMeshToObj()`, `exportMeshToAsciiStl()`.
- Mesh type is vertices `number[][]` and triangular faces `number[][]`; deterministic exporters use local computation only.

- [ ] Test box topology/bounds, OBJ/STL headers and face count, malformed vertices/indices, non-finite values, and mesh-size caps.
- [ ] Run targeted test and confirm failure.
- [ ] Implement pure TypeScript mesh generation, validation, and OBJ/ASCII STL export.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: add offline KS-3D geometry and exporters`.

### Task 5: KS-S security posture reporting

**Files:**
- Create: `src/lib/specialists/ks-s.ts`
- Test: `src/test/ks-s.test.ts`

**Interfaces:**
- Produces `inspectSecurityEvidence()`, `normalizeSecurityFindings()`, `buildSecurityReport()`.
- Input is evidence supplied by existing scanners/static checks; scanner execution is not implied.

- [ ] Test severity mapping, secret redaction, duplicate findings, evidence provenance, and unknown scanner state.
- [ ] Run targeted test and confirm failure.
- [ ] Implement safe normalization and reporting; never include matched secret text.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: implement KS-S security evidence reporting`.

### Task 6: KS-V integrity and backup manifests

**Files:**
- Create: `src/lib/specialists/ks-v.ts`
- Test: `src/test/ks-v.test.ts`

**Interfaces:**
- Produces `createIntegrityManifest()`, `verifyIntegrityManifest()`, `validateRestorePlan()`, `sha256Hex()`.
- Hashing uses Web Crypto where available; restore is preflight-only and returns an explicit plan, never writes files.

- [ ] Test deterministic manifests, tampering detection, missing/extra files, invalid paths, and unsupported crypto behavior.
- [ ] Run targeted test and confirm failure.
- [ ] Implement SHA-256 manifests and safe restore preflight.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: implement KS-V integrity manifests and restore preflight`.

### Task 7: KS-I operational metrics

**Files:**
- Create: `src/lib/specialists/ks-i.ts`
- Test: `src/test/ks-i.test.ts`

**Interfaces:**
- Produces `aggregateOperationalMetrics()`, `detectOperationalBottlenecks()`, `buildIntelligenceReport()`.
- Uses explicit event records; predictive conclusions are excluded.

- [ ] Test aggregation, invalid timestamps, zero denominators, grouping, and deterministic reports.
- [ ] Run targeted test and confirm failure.
- [ ] Implement read-only metrics aggregation and bottleneck summaries.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: implement KS-I operational intelligence`.

### Task 8: KS-N integration catalog and resilience policy

**Files:**
- Create: `src/lib/specialists/ks-n.ts`
- Test: `src/test/ks-n.test.ts`

**Interfaces:**
- Produces `validateIntegrationEndpoint()`, `createIntegrationDescriptor()`, `calculateRetryDelay()`, `canInvokeIntegration()`.
- Endpoint policy accepts HTTPS only, rejects local/private literal IPs and credential-bearing URLs, and records owner approval requirements.

- [ ] Test URL schemes, credentials in URLs, local/private hosts, retry bounds, and permission checks.
- [ ] Run targeted test and confirm failure.
- [ ] Implement typed catalog and resilience helpers without opening network connections.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: implement KS-N integration governance`.

### Task 9: KS-Ts local financial ledger

**Files:**
- Create: `src/lib/specialists/ks-ts.ts`
- Test: `src/test/ks-ts.test.ts`

**Interfaces:**
- Produces `createTreasuryEntry()`, `summarizeTreasury()`, `evaluateBudgetThreshold()`.
- Currency is integer cents (BRL by default); no payment or banking integration.

- [ ] Test exact addition/subtraction, invalid amounts, date grouping, budget thresholds, and negative/zero values.
- [ ] Run targeted test and confirm failure.
- [ ] Implement local-first ledger calculation and reports.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: implement KS-Ts local treasury ledger`.

### Task 10: Wire specialist discovery into STINGER

**Files:**
- Create: `src/lib/specialists/index.ts`
- Modify: `src/lib/stinger-capability-contracts.ts`
- Modify: `src/lib/stinger-plugin-registry.ts`
- Test: `src/test/stinger-specialist-discovery.test.ts`

**Interfaces:**
- Produces `listStingerSpecialists()` and `getStingerSpecialist()`.
- STINGER discovers descriptors through a read-only adapter; specialist modules do not invoke one another or bypass STINGER.

- [ ] Test STINGER discovery, excluded KS-DB/KS-F, status and permission boundaries.
- [ ] Run targeted test and confirm failure.
- [ ] Implement adapter and catalog integration without changing existing provider behavior.
- [ ] Run targeted test and full `npm test`.
- [ ] Commit: `feat: connect specialist discovery to STINGER`.

### Task 11: Documentation and final verification

**Files:**
- Create: `docs/KSI-FREE-FIRST-MODULES.md`
- Modify: `docs/superpowers/plans/2026-12-10-ksi-free-specialist-modules.md`

- [ ] Document actual capabilities, free constraints, limitations, and owner approval boundaries.
- [ ] Run full `npm test`, `npm run lint`, and `npm run build` through repository CI.
- [ ] Inspect workflow results and fix failures using a failing regression test first.
- [ ] Commit: `docs: document free-first specialist modules`.

## Completion contract
The work is complete only when all eight modules have passing targeted tests, STINGER discovery exposes them with correct permissions, existing tests/build pass, and the documentation distinguishes implemented features from future adapters. No merge or deployment is part of this plan.
