import { describe, expect, it } from "vitest";
import { createKsiSourceProjectPlan, detectKsiSourceStack } from "../lib/ks-c/intake";

const validRequest = {
  repository: "layonelhayes-dot/demo-app",
  sourceRevision: "a".repeat(40),
  appName: "Demo App",
  applicationId: "com.ksi.demo",
  target: "native-android" as const,
  variant: "debug" as const,
};

describe("KS-C immutable source intake", () => {
  it("detects supported source stacks from repository paths", () => {
    expect(detectKsiSourceStack(["package.json", "capacitor.config.ts"])).toBe("capacitor");
    expect(detectKsiSourceStack(["capacitor.config.ts"])).toBe("unsupported");
    expect(detectKsiSourceStack(["package.json", "index.html", "vite.config.ts"])).toBe("web");
    expect(detectKsiSourceStack(["src-tauri/Cargo.toml", "src-tauri/tauri.conf.json"])).toBe("tauri");
    expect(detectKsiSourceStack(["ks-c/app.json"])).toBe("native-spec");
    expect(detectKsiSourceStack(["README.md"])).toBe("unsupported");
  });

  it("creates a deterministic Android plan tied to a full commit SHA", () => {
    const result = createKsiSourceProjectPlan(validRequest, ["package.json", "capacitor.config.ts"]);
    expect(result.valid).toBe(true);
    expect(result.stack).toBe("capacitor");
    expect(result.plan).toMatchObject({
      repository: "layonelhayes-dot/demo-app",
      sourceRevision: "a".repeat(40),
      target: "native-android",
      variant: "debug",
      stack: "capacitor",
    });
    expect(result.plan?.stages).toContain("resolve-and-verify-immutable-sha");
    expect(result.plan?.stages).toContain("verify-artifact-and-source-provenance");
  });

  it("plans both mobile builds for the hybrid target", () => {
    const result = createKsiSourceProjectPlan({ ...validRequest, target: "hybrid" }, ["package.json", "capacitor.config.ts"]);
    expect(result.valid).toBe(true);
    expect(result.plan?.stages).toContain("compile-android-artifacts");
    expect(result.plan?.stages).toContain("compile-ios-archive");
  });

  it("rejects branch names instead of immutable source revisions", () => {
    const result = createKsiSourceProjectPlan({ ...validRequest, sourceRevision: "main" }, ["package.json", "capacitor.config.ts"]);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("commit SHA completo");
  });

  it("rejects incompatible target and source stack combinations", () => {
    const result = createKsiSourceProjectPlan({ ...validRequest, target: "ios" }, ["src-tauri/Cargo.toml", "src-tauri/tauri.conf.json"]);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("não é compatível");
  });

  it("rejects unsafe source paths before planning a build", () => {
    const result = createKsiSourceProjectPlan(validRequest, ["package.json", "../secrets/.env"]);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toContain("caminhos da origem");
  });

  it("limits the native JSON prototype to Android builds", () => {
    const result = createKsiSourceProjectPlan(validRequest, ["ks-c/app.json"]);
    expect(result.valid).toBe(true);
    expect(result.plan?.stages).toContain("compile-android-template");
    expect(result.plan?.stages).toContain("verify-artifact-and-source-provenance");
    expect(createKsiSourceProjectPlan({ ...validRequest, target: "ios" }, ["ks-c/app.json"]).valid).toBe(false);
  });
});
