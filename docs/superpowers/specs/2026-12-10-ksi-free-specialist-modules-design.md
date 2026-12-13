# KSI Free-First Specialist Modules — Design

## Intent
Implement the eight requested specialist modules in the existing KSI repository without replacing the KSI/STINGER/KS-C core and without introducing mandatory paid services, subscriptions, API keys, or new paid infrastructure.

## Scope
Included: KS-BT, KS-T, KS-3D, KS-S, KS-V, KS-I, KS-N, KS-Ts.
Excluded: KS-DB and KS-F. Do not create their implementations, schemas, screens, or placeholder products.
Preserve existing KSI, STINGER, KS-C work and current branch history.

## Architecture
The modules are capability packages inside the existing TypeScript application, not separately deployed microservices. STINGER remains the only central executor. Modules expose typed, deterministic operations; they do not autonomously execute destructive actions. A shared specialist registry advertises capabilities, availability, permissions, cost class, and health. The current KSI auth, Supabase integration, GitHub integration, and approval ledger remain the infrastructure; modules must not create a new mandatory database or service.

## Free-first constraints
- No paid API, paid model, paid browser service, paid hosting, paid database, or paid SDK may be required for core module functionality.
- No new runtime dependency unless already present or demonstrably necessary and free/open-source with a compatible license.
- Prefer local TypeScript, Web Crypto, browser APIs, Vitest, existing GitHub/Supabase connections, and open standards.
- Network-dependent discovery/integration is optional and must degrade gracefully without credentials or internet.
- Existing OpenAI/Gemini/NVIDIA/Browsers services are optional integrations, never hard dependencies for these modules.
- No automatic purchases, subscriptions, deployments, payments, external integrations, destructive filesystem changes, or publication.
- Never store plaintext secrets in module state, logs, reports, or generated artifacts.

## Module responsibilities and first functional boundary
### KS-BT — KSI Bot Tester
Provide deterministic test-plan validation, test-case execution adapters for pure functions and existing Vitest suites, structured result summaries, regression grouping, and evidence records. Browser E2E execution is optional when a free local runner is available; no Browserless dependency.

### KS-T — KSI Transformium
Provide a technology evaluation pipeline: normalize candidate metadata, score compatibility, license clarity, maintenance, security, platform fit, and total cost; produce a report. Research sources may be supplied by STINGER or free public sources. Never install or integrate a candidate automatically; require owner approval.

### KS-3D — KSI 3D Generative Engine
Provide offline procedural geometry primitives and deterministic exporters for OBJ and ASCII STL initially. Include validation for finite coordinates, indices, normals/degenerate triangles, bounds, and export limits. GLB/GLTF/FBX and image-to-3D/model inference are future adapters, not claims of current support; no paid cloud inference.

### KS-S — KSI Sentinel
Provide local security posture checks for repository/project metadata, secret-pattern findings without printing secret values, dependency and configuration evidence supplied by existing scanners, severity normalization, and audit reports. Do not claim a scanner ran when only static evidence was inspected.

### KS-V — KSI Vault
Provide integrity manifests, SHA-256 hashing, versioned backup metadata, safe restore preflight, and optional browser-local export/import. Encryption uses Web Crypto where available. No cloud storage or persistent browser storage is assumed to be unlimited; existing Supabase storage can be an optional destination only.

### KS-I — KSI Intelligence
Provide cost-free operational metrics aggregation from explicit event records, trends, bottleneck indicators, and deterministic reports. No predictive claims without sufficient data; no paid analytics service.

### KS-N — KSI Nexus
Provide a typed integration catalog, endpoint validation, permission/approval metadata, health checks, retry/timeout policy helpers, and adapters for already-connected integrations. No secrets in URLs or logs; no automatic connection or installation.

### KS-Ts — KSI Treasury
Provide a local-first ledger for cost estimates, actual expenses, revenue, subscriptions entered by the owner, usage credits, and budget thresholds. No payment processing, bank access, billing provider, or financial transaction execution. Currency defaults to BRL; calculations use integer cents.

## Shared contract
Each module exports:
- a stable module id and display name;
- a versioned capability descriptor;
- explicit permissions and confirmation requirements;
- deterministic pure functions where practical;
- structured result/evidence types;
- errors that distinguish invalid input, unavailable optional dependency, and execution failure.

Modules are selected and invoked by STINGER. KS-T recommendations and KS-N integrations require owner approval before any external change. KS-S and KS-V are advisory/protective; KS-I is read-only; KS-Ts records and calculates but never moves money. KS-BT runs only in explicitly authorized test environments. KS-3D generates local artifacts only.

## Security and safety
Validate all untrusted input and output sizes. Reject private-network or unsafe URLs when network access is used. Do not execute arbitrary project scripts as part of static inspection. Test runners must use existing CI/local test commands and explicit project permissions. Backup restore must preflight paths and hashes and must never overwrite silently. Financial calculations must avoid floating-point currency arithmetic.

## Non-goals
- Building KS-DB or KS-F.
- Replacing STINGER or creating autonomous agents per module.
- Building a universal remote build farm.
- Guaranteeing native iOS builds without macOS/Xcode.
- Providing paid cloud AI, image-to-3D, video generation, payment processing, or unlimited hosting.
- Claiming 95% completion before integration and real validation evidence.

## Acceptance criteria
- Each of the eight modules has a tested, documented core operation.
- Shared registry lists only implemented capabilities as available.
- STINGER can discover module metadata without coupling to module internals.
- No paid service or secret is required to run unit tests or core deterministic operations.
- Module permission boundaries and approval requirements are covered by tests.
- Existing core tests/build remain green.
- All changes remain on a feature branch and are not merged into main.
