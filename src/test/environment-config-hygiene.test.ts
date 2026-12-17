import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

describe("tracked environment configuration hygiene", () => {
  it("does not track a local .env file", () => {
    expect(existsSync(".env")).toBe(false);
  });

  it("provides placeholders without embedding project credentials", () => {
    const example = readFileSync(".env.example", "utf8");
    expect(example).toContain("your-project-id");
    expect(example).toContain("your-project.supabase.co");
    expect(example).not.toMatch(/sb_(?:publishable|secret)_[A-Za-z0-9]+/);
  });

  it("ignores local environment files while allowing the example template", () => {
    const gitignore = readFileSync(".gitignore", "utf8");
    expect(gitignore).toContain(".env");
    expect(gitignore).toContain(".env.*");
    expect(gitignore).toContain("!.env.example");
  });
});
