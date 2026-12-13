import { describe, expect, it } from "vitest";
import { exportSceneOBJ, exportSceneSTL } from "./mesh-export";
import type { KS3DObject } from "./engine";

const cube=(overrides:Partial<KS3DObject>={}):KS3DObject=>({
  id:"cube-1",name:"Test Cube",kind:"cube",position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},
  scale:{x:1,y:1,z:1},color:[0.5,0.5,0.5],material:{metallic:0.1,roughness:0.5},...overrides,
});

describe("KS-3D mesh export",()=>{
  it("exports transformed vertices and valid indexed triangle faces to OBJ",()=>{
    const output=exportSceneOBJ([cube({position:{x:3,y:2,z:1},scale:{x:2,y:1,z:1}})]);
    expect(output).toContain("o Test_Cube");
    expect(output).toContain("v 1.0000000 1.0000000 2.0000000");
    expect(output).toContain("f 1 2 3");
    expect(output.trim().split("\n").filter(line=>line.startsWith("v "))).toHaveLength(36);
    expect(output.trim().split("\n").filter(line=>line.startsWith("f "))).toHaveLength(12);
  });
  it("keeps object face indices independent across multiple objects",()=>{
    const output=exportSceneOBJ([cube(),cube({id:"second",name:"Second"})]);
    expect(output).toContain("f 1 2 3");
    expect(output).toContain("f 37 38 39");
  });
  it("exports an ASCII STL with one normalized facet per source triangle",()=>{
    const output=exportSceneSTL([cube()]);
    expect(output.startsWith("solid ksi_ks3d")).toBe(true);
    expect(output.trim().split("\n").filter(line=>line.includes("facet normal"))).toHaveLength(12);
    expect(output.trim().split("\n").filter(line=>line.trim().startsWith("vertex "))).toHaveLength(36);
    expect(output.trim().endsWith("endsolid ksi_ks3d")).toBe(true);
  });
  it("exports empty scenes as valid empty files",()=>{
    expect(exportSceneOBJ([])).toBe("# KSI KS-3D Wavefront OBJ export\n");
    expect(exportSceneSTL([])).toContain("endsolid ksi_ks3d");
  });
});
