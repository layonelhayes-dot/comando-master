import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { resolveIntegrationObjectPath, resolveIntegrationScope, validateIntegrationProject } from "../../supabase/functions/command-center/integration-project";

describe("KSI integration project isolation key", () => {
  beforeEach(() => vi.stubGlobal("crypto", webcrypto));
  afterEach(() => vi.unstubAllGlobals());
  it("creates a stable opaque key for an owner/repository pair", async () => {
    const first = await validateIntegrationProject("LayonelHayes-Dot/Comando-Master");
    const second = await validateIntegrationProject("layonelhayes-dot/comando-master");
    expect(first).toEqual(second);
    expect(first.display).toBe("layonelhayes-dot/comando-master");
    expect(first.key).toMatch(/^repo-[a-f0-9]{40}$/);
  });

  it("does not collide when two owners use the same repository name", async () => {
    const first = await validateIntegrationProject("owner-one/project");
    const second = await validateIntegrationProject("owner-two/project");
    expect(first.key).not.toBe(second.key);
    expect(first.display).not.toBe(second.display);
  });

  it("supports legacy single repository slugs", async () => {
    const project = await validateIntegrationProject("comando-master");
    expect(project.display).toBe("comando-master");
    expect(project.key).toMatch(/^repo-[a-f0-9]{40}$/);
  });

  it("rejects malformed owners, repositories and path traversal", async () => {
    for (const value of ["", "../repo", "owner/../repo", "owner/repo/extra", "/repo", "owner/", "a".repeat(206)]) {
      await expect(validateIntegrationProject(value)).rejects.toThrow();
    }
  });

  it("keeps the KSI vault namespace separate from every repository namespace", async () => {
    const ksi = await resolveIntegrationScope("ksi", "ignored/project");
    const project = await resolveIntegrationScope("project", "owner/project");
    expect(ksi).toEqual({ key: "global", display: "KSI", scope: "ksi" });
    expect(project.scope).toBe("project");
    expect(project.key).toMatch(/^repo-[a-f0-9]{40}$/);
    expect(project.key).not.toBe(ksi.key);
  });

  it("rejects unknown credential scopes instead of silently falling back", async () => {
    await expect(resolveIntegrationScope("shared", "owner/project")).rejects.toThrow(/Escopo/);
    await expect(resolveIntegrationScope(undefined, "owner/project")).rejects.toThrow(/Escopo/);
  });

  it("rejects non-string identifiers", async () => {
    await expect(validateIntegrationProject(null)).rejects.toThrow();
    await expect(validateIntegrationProject({ owner: "owner", repo: "repo" })).rejects.toThrow();
  });
});


describe("KSI integration vault object paths", () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  it("keeps KSI and project credentials in distinct object paths", () => {
    const ksi = resolveIntegrationObjectPath(userId, "global", "openai");
    const project = resolveIntegrationObjectPath(userId, "repo-" + "a".repeat(40), "openai");
    expect(ksi).toBe(userId + "/global.openai.json");
    expect(project).toBe(userId + "/repo-" + "a".repeat(40) + ".openai.json");
    expect(ksi).not.toBe(project);
  });
  it("stores Supabase connection objects only in project namespaces", () => {
    expect(resolveIntegrationObjectPath(userId, "repo-" + "b".repeat(40), "supabase"))
      .toBe(userId + "/repo-" + "b".repeat(40) + ".json");
    expect(() => resolveIntegrationObjectPath(userId, "global", "supabase")).toThrow(/somente a um projeto/i);
  });
  it("rejects unsafe user, namespace and provider values", () => {
    expect(() => resolveIntegrationObjectPath("../user", "global", "openai")).toThrow();
    expect(() => resolveIntegrationObjectPath(userId, "../../project", "openai")).toThrow();
    expect(() => resolveIntegrationObjectPath(userId, "global", "unknown")).toThrow();
  });
});
