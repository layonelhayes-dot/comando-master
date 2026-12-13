import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { resolveIntegrationScope, validateIntegrationProject } from "../../supabase/functions/command-center/integration-project";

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
