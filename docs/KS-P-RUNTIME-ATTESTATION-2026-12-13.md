# KS-P — signed runtime attestation and cleanup evidence

Added verifier contracts for a future isolated Cyber Range supervisor:
- Attestation bound to exact tenant, case, authorization row, job, generated-lab asset, immutable image digest and approved resource ceilings.
- Deny-all network claims and required isolation controls (namespace, no host mounts, no privileged mode, read-only root, seccomp and cleanup supervisor).
- ECDSA P-256/SHA-256 signature verification against a separately trusted public key.
- Canonical SHA-256 attestation digest to bind cleanup evidence.
- Signed cleanup receipt bound to job, runner and attestation digest, requiring removal of container, namespace, volumes, network rules and residual processes.

## Boundary
This is verification logic, not a real sandbox or independent host attestation. A signature proves only that the trusted key signed the claims; it does not prove kernel/network state or supervisor integrity. The trust key must come from an authenticated independent trust store. No worker, provisioner, cloud resource, Supabase deployment or runtime execution was created. Execution remains disabled.
