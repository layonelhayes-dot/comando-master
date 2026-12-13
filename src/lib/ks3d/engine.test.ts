import { describe, expect, it } from "vitest";
import { buildPrimitiveGeometry, buildPrimitiveNormals, KS3DEngine, type PrimitiveKind } from "./engine";

describe("KS-3D primitive geometry", () => {
  const kinds: PrimitiveKind[] = ["cube", "sphere", "cylinder", "cone", "plane"];

  it.each(kinds)("creates finite triangle vertices for %s", (kind) => {
    const vertices = buildPrimitiveGeometry(kind);
    expect(vertices.length).toBeGreaterThan(0);
    expect(vertices.length % 9).toBe(0);
    expect(Array.from(vertices).every(Number.isFinite)).toBe(true);
  });

  it("keeps the expected base topology sizes", () => {
    expect(buildPrimitiveGeometry("cube").length).toBe(108);
    expect(buildPrimitiveGeometry("plane").length).toBe(18);
    expect(buildPrimitiveGeometry("sphere").length).toBe(32 * 32 * 6 * 3);
  });
});

describe("KS-3D scene import", () => {
  const makeEngine = () => Object.create(KS3DEngine.prototype) as KS3DEngine;
  const scene = (objects: unknown[]) => JSON.stringify({ format: "ksi-3d-scene", version: 1, objects });

  it("imports valid scene data and clears selection", () => {
    const engine = makeEngine();
    const count = engine.importScene(scene([{
      id: "object-1", name: "Cube", kind: "cube",
      position: { x: 1, y: 2, z: 3 }, rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 }, color: [0.2, 0.4, 0.6],
    }]));
    expect(count).toBe(1);
    expect(engine.listObjects()[0]).toMatchObject({ id: "object-1", kind: "cube", position: { x: 1, y: 2, z: 3 } });
    expect(JSON.parse(engine.exportScene()).objects).toHaveLength(1);
  });

  it("rejects unknown formats, duplicate IDs, invalid transforms and unsafe scale", () => {
    const engine = makeEngine();
    expect(() => engine.importScene(JSON.stringify({ format: "other", version: 1, objects: [] }))).toThrow(/Formato/);
    const valid = { id: "same", name: "Cube", kind: "cube", position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, color: [1, 1, 1] };
    expect(() => engine.importScene(scene([valid, valid]))).toThrow(/duplicado/);
    expect(() => engine.importScene(scene([{ ...valid, position: { x: 0, y: Number.NaN, z: 0 } }]))).toThrow(/Transformação/);
    expect(() => engine.importScene(scene([{ ...valid, scale: { x: 10001, y: 1, z: 1 } }]))).toThrow(/Escala/);
  });

  it("rejects scenes above the object limit and malformed JSON", () => {
    const engine = makeEngine();
    expect(() => engine.importScene("{")).toThrow();
    expect(() => engine.importScene(scene(Array.from({ length: 5001 }, (_, i) => ({ id: String(i) }))))).toThrow(/5.000/);
  });

  it("preserves valid material settings and supplies defaults for older scenes", () => {
    const engine=makeEngine();
    const base={id:"material-object",name:"Material",kind:"cube",position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},color:[0.4,0.5,0.6]};
    engine.importScene(scene([base]));
    expect(engine.listObjects()[0]?.material).toEqual({metallic:0.15,roughness:0.62});
    engine.importScene(scene([{...base,material:{metallic:0.9,roughness:0.12}}]));
    expect(engine.listObjects()[0]?.material).toEqual({metallic:0.9,roughness:0.12});
    expect(() => engine.importScene(scene([{...base,material:{metallic:2,roughness:0.5}}]))).toThrow(/Material/);
  });
});

describe("KS-3D surface normals", () => {
  it.each(["cube", "sphere", "cylinder", "cone", "plane"] as PrimitiveKind[])("builds normalized face normals for %s", (kind) => {
    const positions = buildPrimitiveGeometry(kind);
    const normals = buildPrimitiveNormals(positions);
    expect(normals.length).toBe(positions.length);
    expect(Array.from(normals).every(Number.isFinite)).toBe(true);
    for (let i = 0; i < normals.length; i += 9) {
      const length = Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!);
      expect(length).toBeCloseTo(1, 5);
    }
  });

  it("rejects incomplete triangle data", () => {
    expect(() => buildPrimitiveNormals(new Float32Array([0, 0, 0, 1, 0, 0]))).toThrow(/triângulos/);
  });

  it.each(["cube", "sphere", "cylinder", "cone"] as PrimitiveKind[])("keeps solid faces oriented outward for %s", (kind) => {
    const positions=buildPrimitiveGeometry(kind), normals=buildPrimitiveNormals(positions);
    for(let i=0;i<positions.length;i+=9){
      const cx=(positions[i]!+positions[i+3]!+positions[i+6]!)/3;
      const cy=(positions[i+1]!+positions[i+4]!+positions[i+7]!)/3;
      const cz=(positions[i+2]!+positions[i+5]!+positions[i+8]!)/3;
      const dot=cx*normals[i]!+cy*normals[i+1]!+cz*normals[i+2]!;
      expect(dot).toBeGreaterThan(-0.00001);
    }
  });
});


describe("KS-3D object picking", () => {
  const makeEngine = (objects: ReturnType<KS3DEngine["listObjects"]>) => {
    const engine = Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine, {
      canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }) },
      objects, selectedId: null, target: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, distance: 8,
    });
    return engine;
  };
  const object = (id: string, position: {x:number;y:number;z:number}) => ({
    id, name:id, kind:"cube" as const, position, rotation:{x:0,y:0,z:0}, scale:{x:1,y:1,z:1},
    color:[0.5,0.5,0.5] as [number,number,number], material:{metallic:0.1,roughness:0.5},
  });
  it("selects the frontmost actual triangle hit, not merely the closest projected center", () => {
    const engine=makeEngine([object("back",{x:0,y:0,z:-1}),object("front",{x:0,y:0,z:1})]);
    expect(engine.pickObject(200,200)).toBe("front");
  });
  it("does not select an object when the pointer ray misses its geometry", () => {
    const engine=makeEngine([object("offscreen",{x:5,y:0,z:0})]);
    expect(engine.pickObject(200,200)).toBeNull();
  });
});

describe("KS-3D object update validation", () => {
  const makeEngine = () => {
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[{id:"valid",name:"Cube",kind:"cube",position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},color:[0.5,0.5,0.5],material:{metallic:0.1,roughness:0.5}}]});
    return engine;
  };
  it("rejects invalid transforms, colors, and materials without mutating the object", () => {
    const engine=makeEngine();
    expect(()=>engine.updateObject("valid",{scale:{x:0,y:1,z:1}})).toThrow(/Escala/);
    expect(()=>engine.updateObject("valid",{position:{x:NaN,y:0,z:0}})).toThrow(/Transformação/);
    expect(()=>engine.updateObject("valid",{color:[2,0,0]})).toThrow(/Cor/);
    expect(()=>engine.updateObject("valid",{material:{metallic:2,roughness:0.5}})).toThrow(/Material/);
    expect(engine.listObjects()[0]?.position).toEqual({x:0,y:0,z:0});
  });
});


describe("KS-3D object duplication", () => {
  it("creates an independent copy with a unique ID and preserved material", () => {
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    const source={id:"source",name:"Body",kind:"cube" as const,position:{x:1,y:2,z:3},rotation:{x:0.1,y:0.2,z:0.3},scale:{x:2,y:2,z:2},color:[0.2,0.3,0.4] as [number,number,number],material:{metallic:0.8,roughness:0.2}};
    Object.assign(engine,{objects:[source],selectedId:null});
    const copy=engine.duplicateObject("source");
    expect(copy).toMatchObject({name:"Body (cópia)",position:{x:2.5,y:2,z:3},material:source.material});
    expect(copy?.id).not.toBe(source.id);
    copy!.position.x=99;
    expect(engine.listObjects()[0]?.position.x).toBe(1);
    expect(engine.getSelectedObject()?.id).toBe(copy?.id);
  });
  it("returns null for an unknown object", () => {
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[],selectedId:null});
    expect(engine.duplicateObject("missing")).toBeNull();
  });
});


describe("KS-3D undo and redo history", () => {
  const makeEngine = () => {
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[],selectedId:null,undoStack:[],redoStack:[]});
    return engine;
  };
  it("undoes and redoes primitive creation", () => {
    const engine=makeEngine();
    const created=engine.addPrimitive("cube");
    expect(engine.listObjects()).toHaveLength(1);
    expect(engine.canUndo()).toBe(true);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()).toHaveLength(0);
    expect(engine.canRedo()).toBe(true);
    expect(engine.redo()).toBe(true);
    expect(engine.listObjects()[0]?.id).toBe(created.id);
  });
  it("records object changes and clears redo after a new operation", () => {
    const engine=makeEngine();
    const created=engine.addPrimitive("sphere");
    engine.updateObject(created.id,{position:{x:3,y:0,z:0}});
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()[0]?.position.x).toBe(0);
    expect(engine.redo()).toBe(true);
    expect(engine.listObjects()[0]?.position.x).toBe(3);
    engine.undo();
    engine.addPrimitive("cone");
    expect(engine.canRedo()).toBe(false);
  });
  it("restores scene import and deletion as reversible operations", () => {
    const engine=makeEngine();
    const object=engine.addPrimitive("cube");
    engine.removeObject(object.id);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()).toHaveLength(1);
    const imported=JSON.stringify({format:"ksi-3d-scene",version:1,objects:[]});
    engine.importScene(imported);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()).toHaveLength(1);
  });
  it("returns false when history is empty", () => {
    const engine=makeEngine();
    expect(engine.undo()).toBe(false);
    expect(engine.redo()).toBe(false);
  });
});


describe("KS-3D editable vertex geometry",()=>{
  const makeEngine=()=>{
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[],selectedId:null,undoStack:[],redoStack:[],buffers:new Map()});
    return engine;
  };
  it("converts a primitive to independent editable geometry and supports undo/redo",()=>{
    const engine=makeEngine();
    const object=engine.addPrimitive("cube");
    const original=engine.listObjects()[0]!;
    expect(original.geometry).toBeUndefined();
    expect(engine.updateVertex(object.id,0,{x:-2,y:-1,z:1})).toBe(true);
    expect(engine.listObjects()[0]?.geometry?.slice(0,3)).toEqual([-2,-1,1]);
    const external=engine.listObjects()[0]!;
    external.geometry![0]=999;
    expect(engine.listObjects()[0]?.geometry?.[0]).toBe(-2);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()[0]?.geometry).toBeUndefined();
    expect(engine.redo()).toBe(true);
    expect(engine.listObjects()[0]?.geometry?.[0]).toBe(-2);
  });
  it("rejects invalid vertex indices and non-finite coordinates",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("cube");
    expect(()=>engine.updateVertex(object.id,-1,{x:0,y:0,z:0})).toThrow(/Índice/);
    expect(()=>engine.updateVertex(object.id,999,{x:0,y:0,z:0})).toThrow(/fora da malha/);
    expect(()=>engine.updateVertex(object.id,0,{x:NaN,y:0,z:0})).toThrow(/Posição/);
    expect(()=>engine.updateVertex(object.id,0,{x:1e20,y:0,z:0})).toThrow(/limite/);
  });

  it("duplicates custom geometry without sharing vertex arrays",()=>{
    const engine=makeEngine();
    const object=engine.addPrimitive("cube");
    engine.updateVertex(object.id,0,{x:-2,y:-1,z:1});
    const duplicate=engine.duplicateObject(object.id)!;
    duplicate.geometry![0]=1234;
    expect(engine.listObjects()[1]?.geometry?.[0]).toBe(-2);
  });
  it("round-trips custom geometry and rejects malformed vertex arrays",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("plane");
    engine.updateVertex(object.id,0,{x:-3,y:0,z:-1});
    const serialized=engine.exportScene();
    const restored=makeEngine();
    restored.importScene(serialized);
    expect(restored.listObjects()[0]?.geometry?.slice(0,3)).toEqual([-3,0,-1]);
    const invalid=JSON.parse(serialized);
    invalid.objects[0].geometry=[0,1,2,3];
    expect(()=>makeEngine().importScene(JSON.stringify(invalid))).toThrow(/Malha/);
  });
});


describe("KS-3D camera framing",()=>{
  it("focuses the camera target and distance on an object's bounds",()=>{
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[{id:"target",name:"Target",kind:"cube",position:{x:4,y:2,z:-3},rotation:{x:0,y:0,z:0},scale:{x:2,y:3,z:1},color:[1,1,1],material:{metallic:0,roughness:0.5}}],target:{x:0,y:0,z:0},distance:8});
    expect(engine.focusObject("target")).toBe(true);
    expect(engine["target"]).toEqual({x:4,y:2,z:-3});
    expect(engine["distance"]).toBe(14);
    expect(engine.focusObject("missing")).toBe(false);
  });
});


describe("KS-3D custom mesh insertion",()=>{
  it("adds imported triangle geometry as an editable scene object",()=>{
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[],selectedId:null,undoStack:[],redoStack:[],buffers:new Map()});
    const mesh=engine.addMesh("Imported mesh",[0,0,0,1,0,0,0,1,0]);
    expect(mesh.kind).toBe("mesh");
    expect(mesh.geometry).toEqual([0,0,0,1,0,0,0,1,0]);
    expect(engine.getSelectedObject()?.id).toBe(mesh.id);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()).toHaveLength(0);
  });
  it("rejects malformed or excessive custom mesh geometry",()=>{
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[],selectedId:null,undoStack:[],redoStack:[],buffers:new Map()});
    expect(()=>engine.addMesh("Invalid",[0,1,2])).toThrow(/Geometria/);
    expect(()=>engine.addMesh("Invalid",[0,0,0,1e20,0,0,0,1,0])).toThrow(/Geometria/);
    const invalidScene=JSON.stringify({format:"ksi-3d-scene",version:1,objects:[{id:"mesh",name:"Mesh",kind:"mesh",position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},color:[1,1,1],material:{metallic:0,roughness:0.5}}]});
    expect(()=>engine.importScene(invalidScene)).toThrow(/vértices/);
  });
});


describe("KS-3D face extrusion",()=>{
  const makeEngine=()=>{
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[],selectedId:null,undoStack:[],redoStack:[],buffers:new Map()});
    return engine;
  };
  it("extrudes a triangle into a closed prism-like section and supports history",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("cube");
    const original=buildPrimitiveGeometry("cube").length;
    expect(engine.extrudeFace(object.id,0,1)).toBe(true);
    expect(engine.listObjects()[0]?.geometry).toHaveLength(original+18*3);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()[0]?.geometry).toBeUndefined();
    expect(engine.redo()).toBe(true);
    expect(engine.listObjects()[0]?.geometry).toHaveLength(original+18*3);
  });
  it("rejects invalid face indices and extrusion distances",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("cube");
    expect(()=>engine.extrudeFace(object.id,-1,1)).toThrow(/Índice/);
    expect(()=>engine.extrudeFace(object.id,999,1)).toThrow(/fora da malha/);
    expect(()=>engine.extrudeFace(object.id,0,0)).toThrow(/Distância/);
  });
});


describe("KS-3D sculpt brush",()=>{
  const makeEngine=()=>{
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[],selectedId:null,undoStack:[],redoStack:[],buffers:new Map()});
    return engine;
  };
  it("inflates and deflates vertices within the brush radius",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("cube");
    const before=engine.listObjects()[0]!;
    expect(engine.sculptBrush(object.id,0,0.2,0.5,"inflate")).toBe(true);
    const inflated=engine.listObjects()[0]!.geometry!;
    expect(inflated[0]).not.toBe(before.geometry?.[0]??-1);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()[0]?.geometry).toBeUndefined();
    expect(engine.redo()).toBe(true);
    expect(engine.listObjects()[0]?.geometry?.[0]).toBe(inflated[0]);
    expect(engine.sculptBrush(object.id,0,0.2,0.5,"deflate")).toBe(true);
  });
  it("smooths a local triangle neighborhood and validates brush inputs",()=>{
    const engine=makeEngine(),mesh=engine.addMesh("Sculpt mesh",[0,0,0,2,0,0,0,2,0]);
    expect(engine.sculptBrush(mesh.id,0,3,0.5,"smooth")).toBe(true);
    expect(engine.listObjects()[0]?.geometry?.[0]).toBeGreaterThan(0);
    expect(()=>engine.sculptBrush(mesh.id,-1,1,0.5,"inflate")).toThrow(/Índice/);
    expect(()=>engine.sculptBrush(mesh.id,0,0,0.5,"inflate")).toThrow(/Raio/);
    expect(()=>engine.sculptBrush(mesh.id,0,1,2,"inflate")).toThrow(/Intensidade/);
    expect(()=>engine.sculptBrush(mesh.id,99,1,0.5,"inflate")).toThrow(/fora da malha/);
  });
});


describe("KS-3D UV mapping",()=>{
  const makeEngine=()=>{
    const engine=Object.create(KS3DEngine.prototype) as KS3DEngine;
    Object.assign(engine,{objects:[],selectedId:null,undoStack:[],redoStack:[],buffers:new Map()});
    return engine;
  };
  it("generates bounded UVs for planar, box, spherical and cylindrical projections",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("sphere");
    for(const projection of ["planar","box","sphere","cylinder"] as const){
      expect(engine.generateUVs(object.id,projection)).toBe(true);
      const uv=engine.listObjects()[0]!.uv!;
      expect(uv).toHaveLength(buildPrimitiveGeometry("sphere").length/3*2);
      expect(uv.every(value=>Number.isFinite(value)&&value>=0&&value<=1)).toBe(true);
    }
  });
  it("preserves UV coordinates in scene snapshots and undo history",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("cube");
    engine.generateUVs(object.id,"box");
    const saved=engine.exportScene();
    const restored=makeEngine();restored.importScene(saved);
    expect(restored.listObjects()[0]?.uv).toEqual(engine.listObjects()[0]?.uv);
    expect(restored.listObjects()[0]?.geometry).toEqual(engine.listObjects()[0]?.geometry);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()[0]?.uv).toBeUndefined();
  });
  it("rejects malformed UV data during scene import",()=>{
    const scene={format:"ksi-3d-scene",version:1,objects:[{id:"mesh",name:"Mesh",kind:"mesh",position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},color:[1,1,1],material:{metallic:0,roughness:0.5},geometry:[0,0,0,1,0,0,0,1,0],uv:[0,0]}]};
    expect(()=>makeEngine().importScene(JSON.stringify(scene))).toThrow(/UV/);
  });
  it("subdivides mesh triangles fourfold while interpolating UVs and supporting undo",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("plane");
    engine.generateUVs(object.id,"planar");
    const before=engine.listObjects()[0]!;
    expect(engine.subdivideMesh(object.id)).toBe(true);
    const after=engine.listObjects()[0]!;
    expect(after.geometry).toHaveLength((before.geometry?.length??buildPrimitiveGeometry("plane").length)*4);
    expect(after.uv).toHaveLength((before.uv?.length??0)*4);
    expect(after.uv?.every(value=>Number.isFinite(value)&&value>=0&&value<=1)).toBe(true);
    expect(engine.undo()).toBe(true);
    expect(engine.listObjects()[0]?.geometry).toEqual(before.geometry);
    expect(engine.listObjects()[0]?.uv).toEqual(before.uv);
  });
  it("rejects subdivision levels and mesh growth beyond safe limits",()=>{
    const engine=makeEngine(),object=engine.addPrimitive("cube");
    expect(()=>engine.subdivideMesh(object.id,0)).toThrow(/1 a 3/);
    expect(()=>engine.subdivideMesh(object.id,4)).toThrow(/1 a 3/);
  });
});
