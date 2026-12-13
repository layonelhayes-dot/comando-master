# KS-P — integrity-bound case report package

Date: 2026-12-12  
Status: local report generation and integrity verification, integrated with the central specialist runtime.

## Capability

- Builds a portable, versioned case-report object from an already-authorized persisted case bundle.
- Reuses the validated chronological timeline and preserves source labels and timestamp provenance.
- Includes tenant/case identifiers, report-generation timestamp, source counts, duplicate count and timeline.
- Computes a SHA-256 digest over a canonical JSON payload; verification detects post-generation modifications.
- Exposes `create-case-report` and `verify-case-report` through KS-P with `security:inspect`.

## Security boundaries

- The module does not fetch a case bundle or bypass tenant membership; callers must obtain the bundle through the authenticated persistence API.
- A digest detects accidental or deliberate content changes relative to the supplied report, but is not a digital signature and does not prove author identity, origin, trusted time or forensic admissibility.
- The report is not persisted or exported to external systems by this local operation.
- It does not execute response actions or change case state.

## Validation

Tests cover stable canonical digests, successful verification, tamper detection, malformed metadata, invalid UUIDs, impossible timestamps and central runtime permission enforcement.
