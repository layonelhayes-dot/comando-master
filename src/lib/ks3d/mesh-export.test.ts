import { describe, expect, it } from "vitest";
import { exportSceneGLTF, exportSceneOBJ, exportSceneSTL } from "./mesh-export";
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
  it("exports glTF 2.0 with embedded geometry buffers and PBR material values",()=>{
    const gltf=JSON.parse(exportSceneGLTF([cube({material:{metallic:0.8,roughness:0.25}})]));
    expect(gltf.asset.version).toBe("2.0");
    expect(gltf.nodes).toHaveLength(1);
    expect(gltf.meshes[0].primitives[0].attributes).toHaveProperty("POSITION");
    expect(gltf.meshes[0].primitives[0].attributes).toHaveProperty("NORMAL");
    expect(gltf.materials[0].pbrMetallicRoughness).toMatchObject({metallicFactor:0.8,roughnessFactor:0.25});
    expect(gltf.buffers[0].uri).toMatch(/^data:application\/octet-stream;base64,/);
    expect(gltf.buffers[0].byteLength).toBeGreaterThan(0);
    expect(gltf.bufferViews.every((view:{byteOffset:number})=>view.byteOffset%4===0)).toBe(true);
  });

  it("exports edited vertex positions instead of regenerating the original primitive",()=>{
    const edited=cube({geometry:[-2,-1,1,1,-1,1,1,1,1]});
    const obj=exportSceneOBJ([edited]);
    expect(obj).toContain("v -2.0000000 -1.0000000 1.0000000");
    const stl=exportSceneSTL([edited]);
    expect(stl).toContain("vertex -2.0000000 -1.0000000 1.0000000");
    const gltf=JSON.parse(exportSceneGLTF([edited]));
    expect(gltf.accessors[0].count).toBe(3);
  });
  it("exports empty scenes as valid empty files",()=>{
    expect(exportSceneOBJ([])).toBe("# KSI KS-3D Wavefront OBJ export\n");
    expect(exportSceneSTL([])).toContain("endsolid ksi_ks3d");
  });

  it("exports UV texture coordinates in OBJ and glTF",()=>{
    const mapped=cube({geometry:[0,0,0,1,0,0,0,1,0],uv:[0,0,1,0,0,1]});
    const obj=exportSceneOBJ([mapped]);
    expect(obj).toContain("vt 0.0000000 0.0000000");
    expect(obj).toContain("f 1/1 2/2 3/3");
    const gltf=JSON.parse(exportSceneGLTF([mapped]));
    expect(gltf.meshes[0].primitives[0].attributes).toHaveProperty("TEXCOORD_0");
    const uvAccessor=gltf.accessors[gltf.meshes[0].primitives[0].attributes.TEXCOORD_0];
    expect(uvAccessor.count).toBe(3);
  });
});
