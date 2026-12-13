import { describe, expect, it } from "vitest";
import { buildNanofabricatedPrimitiveGeometry, resolveNanofabricationPrimitiveKind } from "./molecular";
import type { PrimitiveKind } from "./engine";
import {
  buildMolecularFilamentSegments,
  buildMolecularFabricationGeometry,
  validateClosedMolecularMesh,
  buildVolumetricMolecularFragments,
  relaxMolecularFragments,
  buildMolecularBondSegments,
  buildMolecularBondTopology,
  buildMolecularAssemblySchedule,
  buildMolecularBondSegmentsFromTopology,
  fragmentMeshGeometry,
  transformMeshGeometry,
  subdivideMolecularGeometry,
  createMolecularDynamicsState,
  stepMolecularFragmentDynamics,
} from "./molecular";

describe("fragmentMeshGeometry", () => {
  const mesh = [0,0,0, 1,0,0, 0,1,0, 1,0,0, 1,1,0, 0,1,0];

  it("preserves the original mesh when fully assembled", () => {
    expect(Array.from(fragmentMeshGeometry(mesh, { progress: 1 }))).toEqual(mesh);
  });

  it("moves triangle fragments apart before reconstruction", () => {
    const scattered = fragmentMeshGeometry(mesh, { progress: 0 });
    expect(Array.from(scattered)).not.toEqual(mesh);
    expect(scattered).toHaveLength(mesh.length);
    expect(Array.from(scattered).every(Number.isFinite)).toBe(true);
  });

  it("is deterministic and validates input", () => {
    expect(Array.from(fragmentMeshGeometry(mesh, { progress: 0.35 }))).toEqual(
      Array.from(fragmentMeshGeometry(mesh, { progress: 0.35 })),
    );
    expect(() => fragmentMeshGeometry([0, 1], { progress: 0.5 })).toThrow();
    expect(() => fragmentMeshGeometry(mesh, { progress: 2 })).toThrow();
  });
});


describe("subdivideMolecularGeometry", () => {
  it("splits a triangle into four smaller triangles without changing its surface", () => {
    const source = [0,0,0, 2,0,0, 0,2,0];
    const subdivided = subdivideMolecularGeometry(source);
    expect(subdivided).toHaveLength(36);
    expect(Array.from(subdivided).every(Number.isFinite)).toBe(true);
    expect(Array.from(subdivided.slice(0, 9))).toEqual([0,0,0, 1,0,0, 0,1,0]);
    expect(Array.from(subdivideMolecularGeometry(Array.from(subdivided)))).toHaveLength(144);
  });

  it("keeps oversized source meshes within the mobile subdivision budget", () => {
    const largeMesh = new Array(250_002).fill(0);
    const result = subdivideMolecularGeometry(largeMesh);
    expect(result).toHaveLength(largeMesh.length);
  });

  it("rejects malformed source geometry", () => {
    expect(() => subdivideMolecularGeometry([0, 1, 2])).toThrow();
  });
});

describe("buildVolumetricMolecularFragments", () => {
  it("converts each surface triangle into a closed eight-triangle prism", () => {
    const source = [0,0,0, 2,0,0, 0,2,0];
    const shards = buildVolumetricMolecularFragments(source);
    expect(shards).toHaveLength(72);
    expect(Array.from(shards).every(Number.isFinite)).toBe(true);
    const zValues = Array.from(shards).filter((_, index) => index % 3 === 2);
    expect(Math.max(...zValues)).toBeGreaterThan(Math.min(...zValues));
  });

  it("validates each volumetric shard as a closed manifold and rejects degenerate input", () => {
    const shard = buildVolumetricMolecularFragments([0,0,0, 2,0,0, 0,2,0]);
    const validation = validateClosedMolecularMesh(shard);
    expect(validation.valid).toBe(true);
    expect(validation.boundaryEdges).toBe(0);
    expect(validation.nonManifoldEdges).toBe(0);
    expect(validation.inconsistentWindingEdges).toBe(0);
    expect(validation.degenerateTriangles).toBe(0);
    expect(() => buildVolumetricMolecularFragments([0,0,0, 1,0,0, 2,0,0])).toThrow();
  });

  it("validates thickness and protects the mobile geometry budget", () => {
    expect(() => buildVolumetricMolecularFragments([0,0,0,1,0,0,0,1,0], 0)).toThrow();
    expect(() => buildVolumetricMolecularFragments(new Array(90_003).fill(0))).toThrow();
  });
});

describe("relaxMolecularFragments", () => {
  it("uses spring attraction and short-range repulsion while keeping coordinates finite", () => {
    const source = [0,0,0, 1,0,0, 0,1,0, 1,0,0, 1,1,0, 0,1,0];
    const topology = buildMolecularBondTopology(source);
    const scattered = fragmentMeshGeometry(source, { progress: 0, spread: 2 });
    const relaxed = relaxMolecularFragments(source, scattered, topology, 0.6, 6);
    expect(relaxed).toHaveLength(source.length);
    expect(Array.from(relaxed).every(Number.isFinite)).toBe(true);
    expect(Array.from(relaxMolecularFragments(source, scattered, topology, 1))).toEqual(source);
  });

  it("separates coincident non-neighbor fragments with bounded collision avoidance", () => {
    const source = [
      0,0,0, 1,0,0, 0,1,0,
      3,0,0, 4,0,0, 3,1,0,
    ];
    const overlapping = [
      0,0,0, 1,0,0, 0,1,0,
      0,0,0, 1,0,0, 0,1,0,
    ];
    const relaxed = relaxMolecularFragments(source, overlapping, new Uint32Array(), 0, 4);
    const centerA = [0,1,2].map(axis => (relaxed[axis]! + relaxed[axis+3]! + relaxed[axis+6]!)/3);
    const centerB = [0,1,2].map(axis => (relaxed[9+axis]! + relaxed[12+axis]! + relaxed[15+axis]!)/3);
    expect(Math.hypot(centerA[0]!-centerB[0]!, centerA[1]!-centerB[1]!, centerA[2]!-centerB[2]!)).toBeGreaterThan(0.0001);
    expect(Array.from(relaxed).every(Number.isFinite)).toBe(true);
  });

  it("rejects invalid solver settings and incompatible topology", () => {
    const source = [0,0,0, 1,0,0, 0,1,0];
    expect(() => relaxMolecularFragments(source, source, new Uint32Array([2,0,0,0]), 0.5)).toThrow();
    expect(() => relaxMolecularFragments(source, source, new Uint32Array(), 2)).toThrow();
  });
});

describe("buildMolecularBondSegments", () => {
  const square = [0,0,0, 1,0,0, 0,1,0, 1,0,0, 1,1,0, 0,1,0];

  it("assembles fragments in a deterministic adjacency-first wave", () => {
    const topology = buildMolecularBondTopology(square);
    const schedule = buildMolecularAssemblySchedule(topology, 2);
    expect(Array.from(schedule)).toEqual([0, 1]);
    expect(Array.from(buildMolecularAssemblySchedule(topology, 2))).toEqual(Array.from(schedule));
  });
  it("connects neighboring triangles through their shared edge", () => {
    const bonds = buildMolecularBondSegments(square);
    expect(bonds).toHaveLength(18);
    expect(Array.from(bonds).every(Number.isFinite)).toBe(true);
  });

  it("keeps bridges attached to fragments while they move", () => {
    const scattered = fragmentMeshGeometry(square, { progress: 0, spread: 2 });
    const bonds = buildMolecularBondSegments(square, scattered);
    expect(bonds).toHaveLength(18);
    expect(Array.from(bonds).every(Number.isFinite)).toBe(true);
    expect(Array.from(bonds)).not.toEqual(Array.from(buildMolecularBondSegments(square)));
  });

  it("reuses adjacency topology while updating only fragment positions", () => {
    const topology = buildMolecularBondTopology(square);
    expect(topology).toHaveLength(4);
    const scattered = fragmentMeshGeometry(square, { progress: 0, spread: 2 });
    const bonds = buildMolecularBondSegmentsFromTopology(scattered, topology);
    expect(bonds).toHaveLength(18);
    expect(Array.from(bonds).every(Number.isFinite)).toBe(true);
  });

  it("rejects mismatched source and fragment geometry", () => {
    expect(() => buildMolecularBondSegments(square, [0, 1, 2])).toThrow();
  });
});

describe("buildMolecularFilamentSegments", () => {
  const mesh = [0,0,0, 1,0,0, 0,1,0, 1,0,0, 1,1,0, 0,1,0];

  it("creates three centroid-to-vertex tendrils for each triangle", () => {
    const filaments = buildMolecularFilamentSegments(mesh);
    expect(filaments).toHaveLength(36);
    expect(Array.from(filaments).every(Number.isFinite)).toBe(true);
    expect(filaments[0]).toBeCloseTo(1 / 3, 6);
    expect(filaments[1]).toBeCloseTo(1 / 3, 6);
    expect(filaments[2]).toBe(0);
    expect(Array.from(filaments.slice(3, 6))).toEqual([0, 0, 0]);
  });

  it("rejects malformed or non-finite geometry", () => {
    expect(() => buildMolecularFilamentSegments([0, 1, 2])).toThrow();
    expect(() => buildMolecularFilamentSegments([0, 0, 0, 1, 0, 0, 0, Infinity, 0])).toThrow();
  });
});

describe("buildMolecularFabricationGeometry", () => {
  it("creates closed, finite, non-indexed meshes for each fabrication recipe", () => {
    for (const recipe of ["core", "spindle", "turbine"] as const) {
      const geometry = buildMolecularFabricationGeometry(recipe, 24);
      expect(geometry.length).toBe(2 * 24 * 7 * 9);
      expect(geometry.length % 9).toBe(0);
      expect(Array.from(geometry).every(Number.isFinite)).toBe(true);
      expect(Math.min(...Array.from(geometry).filter((_, index) => index % 3 === 1))).toBe(-1);
      expect(Math.max(...Array.from(geometry).filter((_, index) => index % 3 === 1))).toBe(1);
    }
  });

  it("validates all generated recipes as closed manifold solids", () => {
    for (const recipe of ["core", "spindle", "turbine"] as const) {
      const result = validateClosedMolecularMesh(buildMolecularFabricationGeometry(recipe, 16));
      expect(result.valid).toBe(true);
      expect(result.boundaryEdges).toBe(0);
      expect(result.nonManifoldEdges).toBe(0);
      expect(result.inconsistentWindingEdges).toBe(0);
      expect(result.degenerateTriangles).toBe(0);
    }
  });
  it("changes the generated silhouette by recipe and validates resolution", () => {
    const core = buildMolecularFabricationGeometry("core");
    const turbine = buildMolecularFabricationGeometry("turbine");
    expect(Array.from(core)).not.toEqual(Array.from(turbine));
    expect(() => buildMolecularFabricationGeometry("core", 7)).toThrow();
    expect(() => buildMolecularFabricationGeometry("spindle", 97)).toThrow();
    expect(() => buildMolecularFabricationGeometry("unknown" as never)).toThrow();
  });
});

describe("transformMeshGeometry", () => {
  it("applies object scale and translation before fragmentation", () => {
    expect(transformMeshGeometry([1,2,3], {
      position: {x:4,y:5,z:6},
      rotation: {x:0,y:0,z:0},
      scale: {x:2,y:3,z:4},
    })).toEqual([6,11,18]);
  });
});


describe("mass-aware molecular fragment dynamics", () => {
  const source = [
    0,0,0, 1,0,0, 0,1,0,
    1,0,0, 1,1,0, 0,1,0,
  ];

  it("creates finite positive fragment masses and persistent velocity state", () => {
    const initial = fragmentMeshGeometry(source, { progress: 0, spread: 2 });
    const state = createMolecularDynamicsState(source, initial, buildMolecularBondTopology(source));
    expect(state.positions).toHaveLength(6);
    expect(state.velocities).toHaveLength(6);
    expect(state.angularVelocities).toHaveLength(6);
    expect(state.angularRotations).toHaveLength(6);
    expect(Array.from(state.masses).every((mass) => Number.isFinite(mass) && mass > 0)).toBe(true);
    expect(Array.from(state.inertias).every((inertia) => Number.isFinite(inertia) && inertia > 0)).toBe(true);
    expect(Array.from(state.collisionRadii).every((radius) => Number.isFinite(radius) && radius > 0)).toBe(true);
  });

  it("advances fragments with bounded inertial motion and restores the exact source at consolidation", () => {
    const initial = fragmentMeshGeometry(source, { progress: 0, spread: 2 });
    const state = createMolecularDynamicsState(source, initial, buildMolecularBondTopology(source));
    const before = Array.from(state.positions);
    const first = stepMolecularFragmentDynamics(initial, state, 0.2, 1 / 60);
    expect(Array.from(first).every(Number.isFinite)).toBe(true);
    expect(Array.from(state.positions)).not.toEqual(before);
    expect(Array.from(state.angularVelocities).every(Number.isFinite)).toBe(true);
    expect(Array.from(state.angularRotations).every(Number.isFinite)).toBe(true);
    expect(Array.from(state.angularRotations).some((angle) => Math.abs(angle) > 1e-7)).toBe(true);
    const consolidated = stepMolecularFragmentDynamics(source, state, 1, 1 / 60);
    expect(Array.from(consolidated)).toEqual(source);
    expect(Array.from(state.positions)).toEqual(Array.from(state.sourceCenters));
    expect(Array.from(state.velocities)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(Array.from(state.angularVelocities)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(Array.from(state.angularRotations)).toEqual([0, 0, 0, 0, 0, 0]);
  });

 
  it("separates coincident fragments through collision impulses", () => {
    const separatedSource = [
      0,0,0, 1,0,0, 0,1,0,
      3,0,0, 4,0,0, 3,1,0,
    ];
    const overlapping = [
      0,0,0, 1,0,0, 0,1,0,
      0,0,0, 1,0,0, 0,1,0,
    ];
    const state = createMolecularDynamicsState(separatedSource, overlapping, new Uint32Array());
    stepMolecularFragmentDynamics(overlapping, state, 0, 1 / 60);
    const distance = Math.hypot(
      state.positions[0]! - state.positions[3]!,
      state.positions[1]! - state.positions[4]!,
      state.positions[2]! - state.positions[5]!,
    );
    expect(distance).toBeGreaterThan(0.0001);
    expect(Array.from(state.positions).every(Number.isFinite)).toBe(true);
    expect(Array.from(state.velocities).every(Number.isFinite)).toBe(true);
  });

  it("rejects invalid state and time-step inputs", () => {
    expect(() => createMolecularDynamicsState(source, source, new Uint32Array([9, 0, 0, 0]))).toThrow();
    const initial = fragmentMeshGeometry(source, { progress: 0, spread: 2 });
    const state = createMolecularDynamicsState(source, initial, new Uint32Array());
    expect(() => stepMolecularFragmentDynamics(initial, state, 0.5, -1)).toThrow();
    expect(() => stepMolecularFragmentDynamics(initial, state, 2, 0.016)).toThrow();
    const malformed = { ...state, masses: new Float32Array([0, 1]) };
    expect(() => stepMolecularFragmentDynamics(initial, malformed, 0.5, 0.016)).toThrow();
  });
});


describe("KS-3D nanofabrication request pipeline", () => {
  const kinds: Exclude<PrimitiveKind, "mesh">[] = ["cube", "sphere", "cylinder", "cone", "plane"];

  it("resolves supported Portuguese and English prompt forms without guessing unsupported objects", () => {
    expect(resolveNanofabricationPrimitiveKind("Crie uma esfera metálica")).toBe("sphere");
    expect(resolveNanofabricationPrimitiveKind("gerar um tubo")).toBe("cylinder");
    expect(resolveNanofabricationPrimitiveKind("construa um cone")).toBe("cone");
    expect(resolveNanofabricationPrimitiveKind("fazer uma plataforma")).toBe("plane");
    expect(resolveNanofabricationPrimitiveKind("criar um bloco")).toBe("cube");
    expect(resolveNanofabricationPrimitiveKind("crie uma cadeira detalhada")).toBeNull();
    expect(resolveNanofabricationPrimitiveKind("")).toBeNull();
  });

  it("converts every supported prompt primitive into a finite editable mesh", () => {
    for (const kind of kinds) {
      const geometry = buildNanofabricatedPrimitiveGeometry(kind);
      expect(geometry.length).toBeGreaterThanOrEqual(9);
      expect(geometry.length % 9).toBe(0);
      expect(Array.from(geometry).every(Number.isFinite)).toBe(true);
    }
  });

  it("survives 1000 repeated nanofabrication cycles across all supported primitive families", () => {
    for (let iteration = 0; iteration < 1000; iteration += 1) {
      const kind = kinds[iteration % kinds.length]!;
      const geometry = buildNanofabricatedPrimitiveGeometry(kind);
      expect(geometry.length).toBeGreaterThanOrEqual(9);
      expect(geometry.length % 9).toBe(0);
      expect(Array.from(geometry).every(Number.isFinite)).toBe(true);
    }
  });
});
