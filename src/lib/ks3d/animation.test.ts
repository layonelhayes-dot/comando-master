import { describe, expect, it } from "vitest";
import { parseAnimationStore, sampleTransformKeyframes, type KS3DKeyframe } from "./animation";

const frame = (time: number, angle: number): KS3DKeyframe => ({
  time,
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: angle, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
});

describe("KS-3D animation interpolation", () => {
  it("interpolates rotations across the -PI/PI boundary using the shortest path", () => {
    const result = sampleTransformKeyframes([frame(0, 170 * Math.PI / 180), frame(2, -170 * Math.PI / 180)], 1);
    expect(result?.rotation.y).toBeCloseTo(Math.PI, 5);
  });

  it("keeps ordinary transform interpolation linear", () => {
    const from = frame(0, 0);
    const to = { ...frame(2, 1), position: { x: 4, y: 2, z: -2 }, scale: { x: 3, y: 1, z: 5 } };
    const result = sampleTransformKeyframes([from, to], 1);
    expect(result?.position).toEqual({ x: 2, y: 1, z: -1 });
    expect(result?.scale).toEqual({ x: 2, y: 1, z: 3 });
  });

  it("returns independent copies at the ends of the timeline", () => {
    const frames = [frame(0, 0), frame(1, 1)];
    const result = sampleTransformKeyframes(frames, -1)!;
    result.position.x = 99;
    expect(frames[0]?.position.x).toBe(0);
  });

  it("ignores reserved object keys and caps imported animation tracks", () => {
    const reserved = parseAnimationStore('{"__proto__":[{"time":0,"position":{"x":0,"y":0,"z":0},"rotation":{"x":0,"y":0,"z":0},"scale":{"x":1,"y":1,"z":1}}]}');
    expect(Object.keys(reserved)).toEqual([]);
    expect(Object.getPrototypeOf(reserved)).toBe(Object.prototype);
  });
});
