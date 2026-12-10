# KS-DB and KS-F — Free-first foundation

## KS-DB — KSI Database
KS-DB is the database management component. This first foundation provides provider-neutral schema contracts, identifier validation, parameterized query planning for PostgreSQL and SQLite, migration planning, and explicit authorization checks.

Current operations are deterministic and local: they produce SQL plans but do not open database connections or execute SQL by themselves. A trusted database driver must be supplied by a later runtime integration. No credentials, network access, database server, paid service, or runtime dependency is added.

Safety rules:
- Identifiers are validated and quoted; user values are always parameters.
- Unfiltered UPDATE and DELETE plans are rejected.
- Writes require the database:write permission and explicit owner approval.
- Schema changes require owner approval; DROP is marked destructive.
- The initial core does not accept arbitrary raw SQL.

## KS-F — KSI Forge
KS-F manages source projects, repository metadata, Git refs, file snapshots, diffs, and commit plans. This foundation validates repository names, branch names, paths, snapshot integrity constraints, commit size/count limits, and owner authorization.

The Git adapter is an interface only. No shell command, remote Git operation, filesystem mutation, commit, push, or repository creation is executed by this core. A later adapter must run in an isolated, permission-limited environment.

Safety rules:
- Absolute paths, traversal segments, duplicate paths, and invalid refs are rejected.
- Commit plans have configurable file and byte limits.
- Repository writes require repository:write and explicit owner approval.
- The core never stores credentials or embeds tokens in repository metadata.

## Cost and boundaries
- No new runtime dependency.
- No paid API or infrastructure.
- No database server or Git hosting service required for these pure-core operations.
- Production database drivers, durable storage, isolated Git execution, authentication, and UI remain future integration work.
