# KS-DB and KS-F — development-only foundation

## Activation policy

**Both components are being developed but must remain disabled and unavailable to STINGER at runtime.** The current KSI environment does not have the resources required to operate them safely. Do not connect drivers, execute SQL, run Git operations, create commits, push branches, or provision infrastructure for either component until the owner explicitly authorizes activation after reviewing resource availability.

Their pure TypeScript foundations may be implemented, tested, documented, and reviewed in isolated branches. Development status is not operational availability.

## KS-DB — KSI Database

KS-DB is the database management component. Its foundation provides provider-neutral schema contracts, identifier validation, parameterized query planning for PostgreSQL and SQLite, migration planning, and explicit authorization checks.

Current operations are deterministic and local: they produce SQL plans but do not open database connections or execute SQL. A trusted database driver and suitable infrastructure would be required for later activation.

Safety rules:
- Identifiers are validated and quoted; user values are always parameters.
- Unfiltered UPDATE and DELETE plans are rejected.
- Writes require database:write permission and explicit owner approval.
- Schema changes require owner approval; DROP is destructive.
- No arbitrary raw SQL execution.

## KS-F — KSI Forge

KS-F manages source projects, repository metadata, Git refs, file snapshots, diffs, and commit plans. Its foundation validates repository names, branch names, paths, snapshot integrity constraints, commit size/count limits, and owner authorization.

The Git adapter is an interface only. A later activation would require a trusted, isolated, permission-limited Git execution environment.

Safety rules:
- Absolute paths, traversal segments, duplicate paths, and invalid refs are rejected.
- Commit plans have configurable file and byte limits.
- Repository writes require repository:write and explicit owner approval.
- Credentials must never be stored in repository metadata.

## Current resource boundary
- No runtime driver, worker, Git execution environment, database server, paid API, paid service, or new hosting is provisioned.
- Catalog availability is marked planned.
- STINGER's runtime dispatcher rejects both modules while they are development-only.
- Re-enable only after explicit owner approval and a separate readiness review.
