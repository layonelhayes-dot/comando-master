import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { resolveIntelligenceAgent } from "./native-intelligence.ts";
import {
  assertAgentPermission,
  containsPotentialCredential,
  hasAgentPermission,
} from "./native-agent-security.ts";

Deno.test("native agent capabilities match the declared least-privilege matrix", () => {
  const programmer = resolveIntelligenceAgent("ksi-programmer");
  const testEngineer = resolveIntelligenceAgent("ksi-test-engineer");

  assertEquals(hasAgentPermission(programmer, "read_repository"), true);
  assertEquals(hasAgentPermission(programmer, "propose_patch"), true);
  assertEquals(hasAgentPermission(programmer, "run_tests"), false);
  assertEquals(hasAgentPermission(testEngineer, "read_repository"), true);
  assertEquals(hasAgentPermission(testEngineer, "run_tests"), true);
  assertEquals(hasAgentPermission(testEngineer, "propose_patch"), false);
});

Deno.test("native agent permission assertion fails closed for ungranted capabilities", () => {
  const programmer = resolveIntelligenceAgent("ksi-programmer");
  const testEngineer = resolveIntelligenceAgent("ksi-test-engineer");

  assertAgentPermission(programmer, "read_repository");
  assertAgentPermission(testEngineer, "run_tests");
  assertRejects(async () => assertAgentPermission(programmer, "run_tests"));
  assertRejects(async () => assertAgentPermission(testEngineer, "propose_patch"));
  const unknownAgent = { id: "ksi-unknown", permissions: ["read_repository"] } as unknown as ReturnType<typeof resolveIntelligenceAgent>;
  assertEquals(hasAgentPermission(unknownAgent, "read_repository"), false);
  assertRejects(async () => assertAgentPermission(unknownAgent, "read_repository"));
});

Deno.test("native agent credential detector recognizes common provider and cloud secrets", () => {
  const credentials = [
    ["sk-", "proj-", "123456789012345678901234567890"].join(""),
    ["github", "_pat_", "123456789012345678901234567890"].join(""),
    ["ghp_", "123456789012345678901234567890"].join(""),
    ["nvapi-", "123456789012345678901234567890"].join(""),
    ["AIza", "123456789012345678901234567890123456"].join(""),
    ["AKIA", "1234567890ABCDEF"].join(""),
    String.fromCharCode(65, 83, 73, 65) + "1234567890ABCDEF",
    String.fromCharCode(65, 87, 83, 95, 83, 69, 67, 82, 69, 84, 95, 65, 67, 67, 69, 83, 83, 95, 75, 69, 89, 61) + "sample-value",
    ["Bearer ", "eyJabcdefghijk.eyJabcdefghijk.abcdefghijk"].join(""),
    ["-----BEGIN RSA ", "PRIVATE KEY-----"].join(""),
    ["client", "_secret=", "not-for-logs"].join(""),
    ["xoxb-", "123456789012-", "abcdefghijklmnop"].join(""),
    ["sk_live_", "12345678901234567890"].join(""),
  ];

  for (const value of credentials) {
    if (!containsPotentialCredential(value)) {
      throw new Error("Credential detector failed to identify a supported secret pattern.");
    }
  }
});

Deno.test("native agent credential detector allows ordinary project text", () => {
  const safeValues = [
    "O projeto usa Supabase para persistência.",
    "A chave estrangeira relaciona tarefas e usuários.",
    "A equipe deve revisar a política de segurança.",
    "A palavra secret pode aparecer em documentação sem conter um segredo.",
  ];

  for (const value of safeValues) {
    assertEquals(containsPotentialCredential(value), false);
  }
});
