import {
  hasCriticalConfirmation,
  requiresCriticalConfirmation,
} from "./operation-policy.ts";

Deno.test("provider-backed operations require explicit owner confirmation", () => {
  for (const action of [
    "analyze",
    "analyze-image",
    "browser-plan",
    "chat",
    "chat-openai",
    "edit-image",
    "generate-image",
    "integration-test-provider",
    "web-search",
  ]) {
    if (!requiresCriticalConfirmation(action)) {
      throw new Error(`Expected provider-backed action to require confirmation: ${action}`);
    }
    if (hasCriticalConfirmation(action, false)) {
      throw new Error(`Rejected confirmation bypass for action: ${action}`);
    }
    if (!hasCriticalConfirmation(action, true)) {
      throw new Error(`Explicit confirmation was not accepted for action: ${action}`);
    }
  }
});

Deno.test("unknown and mutating operations fail closed", () => {
  for (const action of ["unknown-new-action", "execute", "repair-pr", "browser-automate"]) {
    if (!requiresCriticalConfirmation(action)) {
      throw new Error(`Expected fail-closed policy for action: ${action}`);
    }
    if (hasCriticalConfirmation(action, undefined)) {
      throw new Error(`Missing confirmation was accepted for action: ${action}`);
    }
  }
});

Deno.test("explicitly classified local/read-only operations remain available without cost consent", () => {
  for (const action of ["file-process", "github-file", "github-repositories", "integration-list", "task-history"]) {
    if (requiresCriticalConfirmation(action)) {
      throw new Error(`Expected classified read-only action not to require confirmation: ${action}`);
    }
    if (!hasCriticalConfirmation(action, false)) {
      throw new Error(`Read-only action unexpectedly blocked: ${action}`);
    }
  }
});
