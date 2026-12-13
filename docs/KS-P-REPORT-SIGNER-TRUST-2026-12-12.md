# KS-P — trusted signer governance for case reports

Date: 2026-12-12  
Status: deterministic local trust-policy evaluation; no persistent key registry is deployed.

## Capability

- Evaluates signed report packages against a separately supplied trusted signer record.
- Pins the record to a canonical ECDSA P-256 public-key fingerprint.
- Enforces explicit active/revoked status and a half-open validity interval (`validFrom <= now < validUntil`).
- Requires exact tenant and case allow-lists; no wildcard, prefix or implicit scope expansion.
- Verifies the report digest and detached ECDSA signature only after the trust record passes policy.
- Exposes `evaluate-report-signer-trust` through the KS-P runtime with `security:inspect`.

## Security boundaries

- The trust record must be retrieved from an authenticated, independently controlled trust store by the caller. A report package cannot establish its own signer trust.
- This module does not persist, enroll, revoke, rotate or distribute signer records.
- Revocation is enforced only when the caller supplies the current authoritative record; stale cached records remain a caller-side risk.
- Key custody, human identity proofing, approval policy, audit persistence and trusted time remain external.
- Evaluation is local and read-only; it does not execute operations or change case state.

## Validation

Tests cover valid signer acceptance, revocation, expired validity, exact tenant/case scoping, key fingerprint mismatch, malformed/duplicate scopes and central runtime permission enforcement.
