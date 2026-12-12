# KS-N Pinned DNS Target Contract — 2026-12-11

KS-N now provides a pure validation contract that compares the actual connected IP address with the complete, previously validated DNS answer set. It returns a pinned address, TLS server name and an explicit no-redirect requirement.

This prevents callers from treating DNS validation as sufficient by itself. The transport adapter must connect to the pinned IP, retain the original hostname for TLS/SNI and certificate verification, and disable automatic redirects so every redirect can be resolved and validated again.

**Important:** this is a contract and validator only. The current project does not yet contain a universal HTTP transport adapter that guarantees the socket uses the pinned IP. No generic connector is declared SSRF-safe until that adapter is implemented and tested.
