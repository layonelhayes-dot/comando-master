import { afterAll, describe, expect, it } from "vitest";
import "../lib/ksi-c/bootstrap";
import { bootKsiCRuntime, stopKsiCRuntime } from "../lib/ksi-c/runtime";

describe("KSIC runtime capability reporting", () => {
  afterAll(async () => {
    await stopKsiCRuntime();
  });

  it("advertises only capabilities owned by healthy registered modules", async () => {
    const runtime = await bootKsiCRuntime();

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
