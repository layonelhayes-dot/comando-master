# KSI Repository Operating Rules

## Project ownership and change control
- This repository is maintained through GitHub and the connected Supabase project. Do not use Lovable or any Lovable editor, gateway, connector, or MCP workflow.
- Preserve published Git history. Never force-push, rebase, amend, or squash commits that are already published.
- Work on the explicitly designated feature branch. Do not modify `main` unless the owner explicitly authorizes it.
- Before editing, inspect the current branch, working tree, relevant files, and existing tests. Preserve working architecture and progress; do not rebuild existing systems from scratch.
- Keep changes scoped, reviewable, and backed by tests. Do not claim a change is complete until its checks have passed.

## Database and Supabase
- Supabase is the authoritative hosted backend. All schema changes must be represented by versioned SQL migrations in `supabase/migrations/`.
- Inspect the live schema and migration ledger before changing database structures. Never blindly reapply migrations or assume the repository and hosted schema are synchronized.
- Deploy Edge Functions through the controlled Supabase deployment workflow, including every relative dependency and the intended JWT verification setting.
- Never commit secret values. Use Supabase secrets or the approved credential vault; never expose service-role credentials in browser code.

## Application and security
- KSI is a personal owner-operated application. Authenticate with Supabase Auth and authorize privileged operations server-side using the immutable authenticated user ID and the `ksi_members.role = 'owner'` membership.
- Never trust client metadata, email addresses, or frontend-only checks as authorization.
- STINGER must produce its plan and wait for an explicit owner confirmation before making repository changes. No automatic execution after analysis or planning.
- Critical external operations require their own explicit confirmation.
- Preserve auditability: use branches, commits, Pull Requests, CI checks, and verifiable execution results.
