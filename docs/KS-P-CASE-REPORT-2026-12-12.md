# KS-P — cryptographically signed case reports

Date: 2026-12-12  
Status: local signing and verification, integrated with the central specialist runtime for verification.

## Capability

- Signs a case report only after its canonical SHA-256 integrity digest verifies.
- Uses ECDSA P-256 with SHA-256 and a domain-separated signature payload bound to tenant ID, case ID, generation timestamp and report digest.
- Requires a non-exportable private CryptoKey; checks that the supplied public/private keys form a matching pair.
- Derives signer key ID from the canonical public JWK fingerprint.
- Verifies the detached signature only against a separately supplied trusted public key. The public key carried by an untrusted package is never trusted.
- Adds `verify-signed-case-report` to the KS-P central runtime under `security:inspect`.

## Security boundaries

- Private-key custody, signer identity enrollment, revocation, rotation and approval policy remain external responsibilities.
- The signing function is local and does not persist or export private key material.
- A valid signature proves that the holder of the matching private key signed the bound report payload; it does not independently prove the human identity, authority or legal admissibility of that holder.
- The report generation timestamp is caller-supplied and is not a trusted timestamp.
- No remote services, filesystem, network, deployment or case-state mutation are performed.

## Validation

Tests cover non-exportable P-256 signing, trusted-key fingerprint matching, successful signature verification, report tampering, untrusted signer rejection, malformed signatures and central runtime permission enforcement.
