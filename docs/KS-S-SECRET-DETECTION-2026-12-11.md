# KS-S — Expanded Local Secret Detection

## Added detection coverage

The bounded, local-only KS-S source scanner now recognizes additional common credential families:

- GitHub fine-grained personal access tokens.
- npm and PyPI tokens.
- Stripe secret and restricted keys (test and live prefixes).
- SendGrid API keys.
- JWT-shaped literal tokens.
- Complete PEM private-key blocks (including their contents).

The existing checks remain in place for classic GitHub tokens, GitLab, NVIDIA, OpenAI-style keys, Google API keys, Slack, AWS access-key IDs, bearer tokens, generic credential assignments, dynamic evaluation, unsafe HTML insertion, disabled TLS verification, wildcard CORS, RLS disabling and shell execution.

## Redaction and evidence handling

- New token patterns are redacted before findings/evidence are returned.
- Complete PEM private-key blocks are redacted before any evidence text is returned.
- Source content is processed locally; no network access or code execution is performed.
- Existing limits remain: 200 files, 200,000 characters per file, 5 MiB total source, 500 findings.
- Tests use synthetic placeholders and assert that literal values are absent from reports.

## Limitations

This remains a heuristic scanner, not a complete secret-scanning engine. It does not prove the absence of secrets, inspect Git history, perform entropy analysis, authenticate with provider APIs, or replace dedicated scanners such as Gitleaks. The CI history scan remains a separate control.
