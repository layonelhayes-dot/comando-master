import {
  createOperationRequestDigest,
  hasCriticalConfirmation,
  requiresCriticalConfirmation,
} from "./operation-policy.ts";

Deno.test("critical STINGER and external side-effect actions require explicit confirmation", () => {
  const critical = [
    "execute", "repair-pr", "operation-approval-issue", "github-dispatch",
    "github-create-repository", "browser-automate", "github-merge", "github-delete",
    "vercel-deploy", "vercel-domain-change", "render-deploy", "render-delete",
    "supabase-delete", "supabase-permission-change", "credential-revoke",
    "integration-save", "integration-configure", "integration-configure-platform",
  ];
  for (const action of critical) {
    if (!requiresCriticalConfirmation(action) || !hasCriticalConfirmation(action, true)) {
      throw new Error(`Critical action is missing its confirmation gate: ${action}`);
    }
    if (hasCriticalConfirmation(action, false) || hasCriticalConfirmation(action, "true")) {
      throw new Error(`Critical action accepted a non-boolean confirmation: ${action}`);
    }
  }
});

Deno.test("read-only actions do not require a critical confirmation", () => {
  for (const action of ["chat-openai", "chat-gemini", "analyze", "github-tree", "task-history"]) {
    if (requiresCriticalConfirmation(action) || !hasCriticalConfirmation(action, false)) {
      throw new Error(`Read-only action was incorrectly gated: ${action}`);
    }
  }
});

Deno.test("operation approval digest is deterministic and binds every scope field", async () => {
  const base = ["owner/repo", "ksi/work", "change the parser", "reviewed context"] as const;
  const digest = await createOperationRequestDigest(...base);
  if (!/^[0-9a-f]{64}$/.test(digest)) throw new Error("Approval digest is not a SHA-256 hex value.");
  if (await createOperationRequestDigest(...base) !== digest) throw new Error("Approval digest is not deterministic.");

  const variants = [
    ["owner/other", base[1], base[2], base[3]],
    [base[0], "main", base[2], base[3]],
    [base[0], base[1], "different request", base[3]],
    [base[0], base[1], base[2], "different context"],
  ] as const;
  for (const variant of variants) {
    if (await createOperationRequestDigest(...variant) === digest) {
      throw new Error("Approval digest did not bind all request scope fields.");
    }
  }
});
