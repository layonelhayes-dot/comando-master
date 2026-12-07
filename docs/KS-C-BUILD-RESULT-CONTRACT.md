# KS-C Build Result Contract

Version: 1.0
Producer: KS-C GitHub Actions workflow
Artifact: `ks-c-result-<run_id>-<attempt>` containing `ks-c-build-result.json`

## Purpose

Provide a normalized evidence envelope for every manually dispatched Android build, including failed source preparation and failed compilation. The workflow publishes this envelope independently from the APK artifact.

## Contract fields

- `schemaVersion`: contract version (`1.0`).
- `producer` and `event`: fixed identifiers (`KS-C`, `build.completed`).
- `status`: `succeeded` only when Android build succeeds; otherwise `failed`.
- `source`: repository, immutable 40-character commit SHA and relative project path.
- `application`: app name, application ID, platform and variant.
- `stages`: source-preparation and build job conclusions (`success`, `failure`, `cancelled` or `skipped`).
- `artifact`: APK filename and SHA-256 when available, plus embedded build provenance; null values when no APK exists.
- `execution`: repository, workflow name, run ID, attempt, exact run URL and UTC completion time.
- `failure`: first unsuccessful stage and a pointer to detailed diagnostics in the linked workflow logs.

## Producer guarantees

1. A separate `always()` job generates the result after source preparation and Android build jobs.
2. The result artifact is uploaded even when either prerequisite job fails or is skipped.
3. The source identity is the immutable SHA accepted by the validated build request, never a moving branch name.
4. APK SHA-256 is populated only when the APK exists and was downloaded successfully.
5. Detailed diagnostics remain in GitHub Actions job logs; the envelope links to the exact run and identifies the failing stage.
6. The APK and detailed build provenance remain a separate artifact.

## Consumer requirements for STINGER

1. Verify repository, workflow identity, run ID, attempt, source repository and full source SHA.
2. Fetch the result artifact through the authenticated GitHub Actions API; never trust user-supplied artifact URLs or arbitrary callback URLs.
3. Validate schema version, allowed status values, field sizes and SHA formats.
4. Bind evidence to the existing STINGER task and expected project/commit; reject mismatches and duplicate `(runId, attempt)` events.
5. Persist the envelope, artifact metadata and log URL as task evidence.
6. On failure, fetch bounded job logs, redact secrets, classify the failing stage and produce a repair proposal.
7. Require existing task authorization/approval before modifying source or dispatching another build.
8. After repair, dispatch a new build against a new immutable source SHA and link the new run to the prior attempt.

## Explicit limitations

This is the producer-side evidence layer only. It does not yet implement automatic ingestion by the STINGER Edge Function, task-table persistence, log retrieval/redaction, repair orchestration or automatic rebuild. Those require a backend consumer and the Lovable-managed task schema. No callback secret or arbitrary network endpoint is introduced.