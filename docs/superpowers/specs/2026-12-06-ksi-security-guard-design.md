# KSI Security Guard — Design

**Status:** approved for implementation; design checkpoint  
**Branch:** `feature/ksi-security-guard`  
**Base:** `feature/stinger-multi-ai`

## Objective

Make security checks a first-class part of the KSI build, repair, integration and release workflows without removing STINGER's authorized ability to manage credentials and configure platform secrets.

## Non-goals

- Do not disable STINGER's ability to save encrypted credentials or configure Supabase/Vercel/Render secrets.
- Do not place secret values in generated source, Git commits, logs, chat responses, APKs or browser-visible state.
- Do not grant broad platform permissions merely to make automation convenient.
- Do not merge or deploy this feature as part of implementation.
- Do not claim that static checks guarantee security.

## Existing capabilities discovered

The Multi-IA branch already contains:
- An encrypted integration vault for provider credentials.
- A Supabase `integration-configure` action that reads credentials from the vault and creates/updates Edge Function secrets through the Supabase Management API.
- A critical-action confirmation gate for `integration-configure` and `integration-configure-platform`.
- Secret-pattern checks for model-generated files before Git blobs are created.
- Integration tests and redaction logic.

These are useful foundations, but they are not yet a complete, centralized security gate. In particular, the secret-sync flow is an explicit integration action; this design will connect it to a controlled STINGER workflow rather than silently granting every chat request permission to mutate secrets.

## Security architecture

### 1. KSI Security Guard

A deterministic, server-side policy layer. It must run independently of model output and be called before generated files are committed or release artifacts are produced.

Initial checks:
- Secret and private-key detection in source and generated artifacts.
- Block `.env` and environment-specific secret files from generated commits.
- Detect risky public environment-variable prefixes containing secret-like names.
- Verify `.gitignore` covers `.env`, `.env.*`, and explicitly preserve safe examples such as `.env.example`.
- Detect Supabase exposed-schema migrations that create tables without enabling RLS, and report policy coverage gaps for human review.
- Flag unsafe use of `service_role` / secret keys in frontend code.
- Produce structured findings: rule ID, severity, file, evidence excerpt with secrets redacted, and remediation.
- Fail closed on confirmed secret exposure; report heuristic RLS findings as review-required, not as proof of exploitability.

### 2. STINGER credential operations

STINGER retains the ability to:
- Accept credentials supplied by the authorized user.
- Identify the provider and destination; ambiguous formats must be rejected rather than guessed.
- Save credentials to the existing encrypted KSI vault.
- Create/update platform secrets only through an explicit, authenticated, critical-action-confirmed operation.
- Return names and operation status only, never secret values.
- Verify configuration through read-only health checks where supported.

### 3. Secret synchronization rules

- Keep the existing least-privilege requirement for Supabase Management API scopes.
- Show a plan of secret names to create/update before writing.
- Never delete unrelated secrets.
- Preserve unchanged values.
- Do not overwrite an existing secret silently; require explicit confirmation for replacements.
- On partial failure, verify state and attempt safe rollback; clearly report uncertain outcomes.
- Do not expose Management API tokens or provider keys to the model.
- Treat platform secrets and KSI's encrypted credential vault as separate stores with explicit sync.

### 4. Release gate

Before a generated project is packaged by KS-C or published:
- Run Security Guard against the project snapshot.
- Block confirmed secret leaks and private-key material.
- Block missing `.gitignore` coverage for environment secret files.
- Emit a machine-readable report and human-readable summary.
- Do not claim an app is secure merely because it passes these checks.

## Implementation sequence

1. Audit current generated-file validation, secret vault, Supabase secret sync, and release paths.
2. Implement deterministic Security Guard rules and unit tests.
3. Integrate the guard into STINGER's generated-file / repair pipeline.
4. Integrate a pre-package gate in KS-C.
5. Harden secret synchronization with a preview/confirmation contract and regression tests.
6. Run type-check, unit tests, KS-C specification tests, production build, and Android template CI.
7. Report verified results and remaining limitations. Keep PR in draft; no merge or production deploy.

## Acceptance criteria

- A real-looking credential in generated source is blocked before Git blob creation.
- `.env` and private key files cannot be added through generated-file flows.
- `.gitignore` omissions for environment files are detected.
- Supabase tables in exposed schemas without RLS generate a high-severity finding.
- RLS findings do not auto-modify database policies.
- STINGER can still save credentials encrypted and configure approved secrets.
- Secret values never appear in API responses, logs, generated files, tests, or user-visible confirmation.
- Replacing an existing secret requires explicit confirmation; unrelated secrets remain untouched.
- CI passes on the feature branch before the work is considered validated.
