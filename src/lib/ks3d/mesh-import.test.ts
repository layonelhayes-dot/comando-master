import { describe, expect, it } from "vitest";
import { parseOBJ, parseSTL } from "./mesh-import";

describe("KS-3D OBJ import",()=>{
  it("triangulates polygon faces and supports slash and negative indices",()=>{
    const result=parseOBJ("v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1/1/1 2/2/2 3/3/3 4/4/4\nf -4 -3 -2\n");
    expect(result.triangleCount).toBe(3);
    expect(result.geometry.slice(0,9)).toEqual([0,0,0,1,0,0,1,1,0]);
  });
  it("accepts inline comments and rejects non-integer face indices",()=>{
    const result=parseOBJ("v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1 2 3 # triangle\\n");
    expect(result.triangleCount).toBe(1);
    expect(()=>parseOBJ("v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1.5 2 3")).toThrow(/índice/);
  });
  it("rejects malformed faces and empty meshes",()=>{
    expect(()=>parseOBJ("v 0 0 0\nf 1 2 3")).toThrow(/índice/);
    expect(()=>parseOBJ("v 0 0 0")).toThrow(/malha/);
  });
});

describe("KS-3D STL import",()=>{
  it("reads ASCII STL triangles",()=>{
    const text="solid test\n facet normal 0 0 1\n outer loop\n vertex 0 0 0\n vertex 1 0 0\n vertex 0 1 0\n endloop\n endfacet\nendsolid test";
    const result=parseSTL(new TextEncoder().encode(text).buffer);
    expect(result.triangleCount).toBe(1);
    expect(result.geometry).toEqual([0,0,0,1,0,0,0,1,0]);
  });
  it("reads binary STL triangles",()=>{
    const data=new ArrayBuffer(134),view=new DataView(data);
    view.setUint32(80,1,true);
    const values=[0,0,1,0,0,0,1,0,0,0,1,0];
    values.forEach((value,index)=>view.setFloat32(84+index*4,value,true));
    const result=parseSTL(data);
    expect(result.triangleCount).toBe(1);
    expect(result.geometry).toEqual([0,0,0,1,0,0,0,1,0]);
  });
  it("rejects incomplete and non-finite triangle data",()=>{
    expect(()=>parseSTL(new TextEncoder().encode("solid empty\nendsolid empty").buffer)).toThrow(/malha/);
    const data=new ArrayBuffer(134),view=new DataView(data);view.setUint32(80,1,true);view.setFloat32(96,Number.NaN,true);
    expect(()=>parseSTL(data)).toThrow(/malha/);
  });
});
