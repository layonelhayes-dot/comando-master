# KS-P — persisted case timeline reconstruction

Date: 2026-12-12  
Status: local deterministic investigation capability, integrated with the central specialist runtime.

## Sources merged

- Authorization records: registration/verification and revocation timestamps.
- Evidence ledger: action, reference, SHA-256 digest, actor and server recording time.
- Detection ledger: rule/version, asset, severity, confidence and observed detection time.
- Response approvals: request/decision state, approver and decision time.
- Cyber Range ledger: worker/system event, prior/next state and event time.

## Output

The builder merges records into a stable chronological timeline and preserves timestamp provenance (`issued`, `recorded`, `detected`, `created`, or `decided`). It deduplicates repeated IDs within each source, retains source labels, and produces a concise summary without inventing missing events or causal relationships.

Operation: `ks-p / build-case-timeline`  
Required permission: `security:inspect`.

## Validation

The builder validates bounded record counts, identifiers, timestamps, evidence references/digests and known authorization/approval states. Tests cover chronological ordering, timestamp provenance, duplicate handling, impossible calendar dates, oversized bundles and central runtime permission enforcement.

## Limits

This is a local reconstruction over a case bundle supplied by an authorized caller. It does not query production, recover missing logs, establish trusted external time, prove causality, alter case state, or execute incident response. The resulting timeline is an investigative aid, not a forensic certification.
