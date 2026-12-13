# KS-P — detection correlation and incident triage

Date: 2026-12-12  
Status: deterministic local analysis integrated into the central specialist runtime; no live telemetry collection or response execution.

## Input contract

The correlation engine consumes normalized detection events containing event ID and exact asset ID; rule ID and rule version; severity and confidence in the range 0–1; timestamp with an explicit timezone; and SHA-256 signal digest.

It rejects malformed events, unsupported severities, invalid digests, more than 2,000 events and correlation windows outside 1 second–1 hour.

## Processing

- Sorts events chronologically.
- Deduplicates repeated event IDs and repeated `(asset, rule, version, digest)` signals.
- Groups events by exact asset and bounded time window.
- Produces an incident timeline with first/last seen, rules, severities, event count, the highest individual event confidence (no additive confidence inflation), priority score and recommended triage.
- Uses a deterministic severity-weighted heuristic; it is not CVSS and does not establish causality.
- Marks every result `causalRelationshipConfirmed: false`.

## Runtime and permissions

Operation: `ks-p / correlate-detections`  
Required permission: `security:inspect`.

The operation is registered in the central specialist dispatcher and runtime. It can analyze persisted event bundles or another caller-provided normalized set; it does not fetch data from the network, query production, change assets, or launch response actions.

## Tests

Automated tests cover deduplication, per-asset grouping, time-window separation, priority, causal uncertainty, malformed events, unsupported severity, invalid limits and central runtime permission enforcement.

## Limits

- No continuous Sentinel event stream is connected.
- Correlation is heuristic and can produce false grouping or miss relationships across assets.
- No threat-intelligence enrichment, graph traversal, cross-tenant correlation or ML model is included.
- No automatic containment, blocking, account changes or remediation is triggered.
