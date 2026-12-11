import { afterAll, describe, expect, it } from "vitest";
import "../lib/ks-c/bootstrap";
import { bootKsCRuntime, stopKsCRuntime } from "../lib/ks-c/runtime";

describe("KS-C runtime capability reporting", () => {
  afterAll(async () => {
    await stopKsCRuntime();
  });

  it("advertises only capabilities owned by healthy registered modules", async () => {
    const runtime = await bootKsCRuntime();

    expect(runtime.state).toBe("ready");
    expect(runtime.modules.map(module => module.id)).toEqual(
      expect.arrayContaining(["ksi.platform", "ksi.storage", "ksi.files"]),
    );
    expect(runtime.capabilities).toContain("device.read");
    expect(runtime.capabilities).toContain("storage.write");
    expect(runtime.capabilities).toContain("file.read");
    expect(runtime.capabilities).not.toContain("cloud.sync");
    if (!runtime.native) {
      expect(runtime.capabilities).not.toContain("camera.permission");
      expect(runtime.capabilities).not.toContain("camera.capture");
      expect(runtime.capabilities).not.toContain("notification.schedule");
    }
  });
});
