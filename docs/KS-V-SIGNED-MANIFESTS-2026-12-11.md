# KS-V Detached Manifest Signatures — 2026-12-11

## Implemented

- ECDSA P-256 / SHA-256 key-pair generation using Web Crypto.
- Detached signatures over a canonical integrity-manifest payload.
- Public-key fingerprint (key ID) binding.
- Verification requires a separately trusted public key; the manifest cannot establish its own trust.
- File hash verification remains part of the signed-manifest verification path.
- Tests cover valid signatures, manifest tampering and mismatched trusted keys.

## Key management limitation

KS-V does not persist, upload or embed private signing keys. The caller must store the private key in a separately protected vault and maintain a trusted copy of the public key. Losing the private key prevents future signatures; losing the trusted public key prevents independent verification. Key rotation and recovery procedures remain future work.

## Scope

This signs and verifies manifests. It does not yet implement automated backups, immutable storage, retention, restore execution or disaster-recovery drills.
