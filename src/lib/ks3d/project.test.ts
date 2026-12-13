import { describe, expect, it } from "vitest";
import { insertTransformKeyframe, type KS3DKeyframe } from "./animation";
import { parseKS3DProject, serializeKS3DProject } from "./project";

const scene = () => JSON.stringify({
  format: "ksi-3d-scene",
  version: 1,
  objects: [{
    id: "object-1", name: "Cube", kind: "cube",
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    color: [0.5, 0.5, 0.5],
    material: { metallic: 0.1, roughness: 0.5 },
  }],
});

const frame = (time: number, x: number): KS3DKeyframe => ({
  time,
  position: { x, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
});

describe("KS-3D portable project documents", () => {
  it("round-trips scene geometry metadata and animation tracks", () => {
    const frames = insertTransformKeyframe([], frame(0, 0));
    const tracks = insertTransformKeyframe(frames, frame(2, 5));
    const serialized = serializeKS3DProject(scene(), { "object-1": tracks }, 12.5);
    const parsed = parseKS3DProject(serialized);
    expect(JSON.parse(parsed.scene).objects[0].id).toBe("object-1");
    expect(parsed.animations["object-1"]).toHaveLength(2);
    expect(parsed.animations["object-1"]?.[1]?.position.x).toBe(5);
    expect(parsed.timelineDuration).toBe(12.5);
  });

  it("imports legacy scene-only exports without losing compatibility", () => {
    const parsed = parseKS3DProject(scene());
    expect(JSON.parse(parsed.scene).format).toBe("ksi-3d-scene");
    expect(parsed.animations).toEqual({});
    expect(parsed.timelineDuration).toBe(5);
  });

  it("does not attach tracks to objects absent from the exported scene", () => {
    const serialized = serializeKS3DProject(scene(), {
      "object-1": [frame(0, 0), frame(1, 1)],
      "deleted-object": [frame(0, 0), frame(1, 2)],
    });
    expect(Object.keys(parseKS3DProject(serialized).animations)).toEqual(["object-1"]);
  });

  it("rejects malformed project envelopes and ignores invalid animation frames", () => {
    expect(() => parseKS3DProject(JSON.stringify({ format: "ksi-3d-project", version: 9 }))).toThrow(/Formato/);
    const malformed = JSON.stringify({
      format: "ksi-3d-project", version: 1, scene: scene(),
      animations: { "object-1": [{ time: -1, position: {}, rotation: {}, scale: {} }] },
    });
    expect(parseKS3DProject(malformed).animations).toEqual({});
  });
});
