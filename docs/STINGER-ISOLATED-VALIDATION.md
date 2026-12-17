# STINGER isolated validation

This validation uses a disposable Supabase stack inside a GitHub Actions runner.
It does not connect to the hosted KSI project and does not require Supabase
credentials, API keys, database passwords, or paid preview branches.

The workflow:

1. Starts the local Supabase stack in the ephemeral runner.
2. Recreates the local database from every migration in this branch.
3. Checks the STINGER task, approval, and operational-event tables.
4. Verifies RLS is enabled and the worker RPC permissions are restricted.
5. Runs the STINGER worker contract tests.
6. Stops and discards the local stack even when a prior step fails.

A successful run proves that the checked-in migrations can be replayed in a
fresh local Supabase environment and that the listed schema/security
invariants hold there. It does not prove that the deployed Edge Function
matches this branch, that the hosted production project is identical, or that
a real GitHub operation has completed end to end.
