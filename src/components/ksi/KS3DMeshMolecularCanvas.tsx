import { useEffect, useRef } from "react";
import {
  buildMolecularFilamentSegments,
  buildVolumetricMolecularFragments,
  createMolecularDynamicsState,
  stepMolecularFragmentDynamics,
  type MolecularDynamicsState,
  buildMolecularBondTopology,
  buildMolecularAssemblySchedule,
  buildMolecularBondSegmentsFromTopology,
  fragmentMeshGeometry,
  subdivideMolecularGeometry,
} from "@/lib/ks3d/molecular";

type Props = {
  geometry: number[];
  phase: number;
  density: number;
  animated: boolean;
  objectName: string;
};

const vertexShader = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
uniform float uAngle;
uniform float uAspect;
uniform float uTime;
uniform float uFilament;
out vec3 vNormal;
out float vDepth;
void main() {
  float c = cos(uAngle), s = sin(uAngle);
  vec3 p = vec3(aPosition.x*c-aPosition.z*s, aPosition.y, aPosition.x*s+aPosition.z*c);
  if (uFilament > 0.5) {
    float wave = uTime * 2.1 + dot(aPosition, vec3(1.7, 2.3, 1.1));
    p += vec3(sin(wave) * 0.018, cos(wave * 0.83) * 0.026, sin(wave * 1.13) * 0.018);
  }
  float tilt = .22, ct = cos(tilt), st = sin(tilt);
  float y = p.y*ct-p.z*st, z = p.y*st+p.z*ct;
  float depth = 5.0+z;
  float k = 2.5/max(1.0, depth);
  gl_Position = vec4(p.x*k/uAspect, y*k, z/10.0, 1.0);
  vNormal = normalize(vec3(aNormal.x*c-aNormal.z*s, aNormal.y, aNormal.x*s+aNormal.z*c));
  vDepth = depth;
}`;

const fragmentShader = `#version 300 es
precision highp float;
in vec3 vNormal;
in float vDepth;
uniform float uFilament;
uniform float uFilamentAlpha;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 light = normalize(vec3(-.45,.8,.55));
  float diffuse = max(dot(n,light),0.0);
  float rim = pow(1.0-max(dot(n,vec3(0,0,1)),0.0),2.0);
  vec3 base = vec3(.42,.57,.66)*(.24+.76*diffuse)+vec3(.12,.38,.52)*rim;
  float fog = clamp((vDepth-3.0)/9.0,0.0,.45);
  base = mix(base,vec3(.025,.04,.052),fog);
  vec3 filamentColor = vec3(.22,.78,.96);
  outColor = vec4(mix(base,filamentColor,uFilament),mix(1.0,uFilamentAlpha,uFilament));
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Não foi possível criar shader molecular.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "Falha no shader molecular.";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function normalsFor(positions: Float32Array) {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i + 3]! - positions[i]!;
    const ay = positions[i + 4]! - positions[i + 1]!;
    const az = positions[i + 5]! - positions[i + 2]!;
    const bx = positions[i + 6]! - positions[i]!;
    const by = positions[i + 7]! - positions[i + 1]!;
    const bz = positions[i + 8]! - positions[i + 2]!;
    let x = ay*bz-az*by, y = az*bx-ax*bz, z = ax*by-ay*bx;
    const length = Math.hypot(x,y,z) || 1;
    x /= length; y /= length; z /= length;
    for (let vertex = 0; vertex < 3; vertex++) {
      normals[i + vertex*3] = x;
      normals[i + vertex*3 + 1] = y;
      normals[i + vertex*3 + 2] = z;
    }
  }
  return normals;
}

export function KS3DMeshMolecularCanvas({
  geometry,
  phase,
  density,
  animated,
  objectName,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef({ geometry, phase, density, animated, objectName });

  useEffect(() => {
    state.current = { geometry, phase, density, animated, objectName };
  }, [geometry, phase, density, animated, objectName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl2", { alpha: false, antialias: true });
    if (!canvas || !gl) return;

    let program: WebGLProgram | null = null;
    let raf = 0;
    let last = 0;
    let elapsed = 0;
    let cachedGeometry: number[] | null = null;
    let cachedMolecularUnits: Float32Array | null = null;
    let cachedBondTopology: Uint32Array | null = null;
    let cachedAssemblyOrder: Uint32Array | null = null;
    let dynamicsState: MolecularDynamicsState | null = null;
    let previousProgress = -1;
    let previousPhase = -1;
    let previousAnimated = false;
    const positionBuffer = gl.createBuffer();
    const normalBuffer = gl.createBuffer();
    const vertex = compile(gl, gl.VERTEX_SHADER, vertexShader);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentShader);

    if (!positionBuffer || !normalBuffer) {
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      return;
    }

    try {
      program = gl.createProgram();
      if (!program) throw new Error("Falha ao criar programa molecular.");
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || "Falha ao vincular programa molecular.");
      }
    } catch (error) {
      console.error(error);
      gl.deleteBuffer(positionBuffer);
      gl.deleteBuffer(normalBuffer);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (program) gl.deleteProgram(program);
      return;
    }

    gl.deleteShader(vertex);
    gl.deleteShader(fragment);

    const position = gl.getAttribLocation(program, "aPosition");
    const normal = gl.getAttribLocation(program, "aNormal");
    const angle = gl.getUniformLocation(program, "uAngle");
    const aspect = gl.getUniformLocation(program, "uAspect");
    const time = gl.getUniformLocation(program, "uTime");
    const filament = gl.getUniformLocation(program, "uFilament");
    const filamentAlpha = gl.getUniformLocation(program, "uFilamentAlpha");

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(rect.width*dpr));
      canvas.height = Math.max(1, Math.floor(rect.height*dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const draw = (now: number) => {
      const dt = last ? Math.min((now-last)/1000, .05) : 0;
      last = now;
      if (state.current.animated) elapsed += dt*.18;

      const progress = state.current.animated ? elapsed%1 : state.current.phase/100;
      const spread = Math.min(7, 1.2+state.current.density*.045);
      if (cachedGeometry !== state.current.geometry || !cachedMolecularUnits || !cachedBondTopology) {
        cachedGeometry = state.current.geometry;
        dynamicsState = null;
        cachedMolecularUnits = subdivideMolecularGeometry(state.current.geometry);
        cachedBondTopology = buildMolecularBondTopology(cachedMolecularUnits);
        cachedAssemblyOrder = buildMolecularAssemblySchedule(cachedBondTopology, cachedMolecularUnits.length / 9);
      }
      const molecularUnits = cachedMolecularUnits;
      const displaced = fragmentMeshGeometry(molecularUnits, { progress, spread, assemblyOrder: cachedAssemblyOrder ?? undefined });
      const modeChanged = previousAnimated !== state.current.animated;
      const cycleRestarted = state.current.animated && previousProgress > 0.9 && progress < 0.1;
      const manualTargetChanged = !state.current.animated && previousPhase !== state.current.phase;
      if (!dynamicsState || modeChanged || cycleRestarted || manualTargetChanged) {
        dynamicsState = createMolecularDynamicsState(molecularUnits, displaced, cachedBondTopology!);
      }
      const relaxedSurface = stepMolecularFragmentDynamics(displaced, dynamicsState, progress, dt);
      previousProgress = progress;
      previousPhase = state.current.phase;
      previousAnimated = state.current.animated;
      let mesh: Float32Array;
      if (progress >= 0.999) {
        // The fully consolidated state returns to the exact source surface.
        mesh = relaxedSurface;
      } else {
        try {
          const shardThickness = Math.max(0.001, 0.035 * (1 - progress));
          mesh = buildVolumetricMolecularFragments(relaxedSurface, shardThickness);
        } catch {
          // Retain the surface representation for meshes above the mobile budget.
          mesh = relaxedSurface;
        }
      }
      const meshNormals = normalsFor(mesh);
      const filaments = buildMolecularFilamentSegments(mesh);
      const bonds = progress < .995
        ? buildMolecularBondSegmentsFromTopology(relaxedSurface, cachedBondTopology!)
        : new Float32Array(0);
      const connectionLines = new Float32Array(filaments.length + bonds.length);
      connectionLines.set(filaments);
      connectionLines.set(bonds, filaments.length);
      const filamentNormals = new Float32Array(connectionLines.length);
      for (let i = 2; i < filamentNormals.length; i += 3) filamentNormals[i] = 1;

      gl.clearColor(.025,.04,.052,1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform1f(angle, now*.00012);
      gl.uniform1f(aspect, canvas.width/Math.max(1,canvas.height));
      gl.uniform1f(time, now * 0.001);

      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, meshNormals, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(normal);
      gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 0, 0);
      gl.uniform1f(filament, 0);
      gl.uniform1f(filamentAlpha, 1);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.length/3);

      if (progress < .995) {
        gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, connectionLines, gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, filamentNormals, gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 0, 0);
        gl.uniform1f(filament, 1);
        gl.uniform1f(filamentAlpha, Math.max(.08, (1-progress)*.9));
        gl.depthMask(false);
        gl.drawArrays(gl.LINES, 0, connectionLines.length/3);
        gl.depthMask(true);
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      gl.deleteBuffer(positionBuffer);
      gl.deleteBuffer(normalBuffer);
      if (program) gl.deleteProgram(program);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="ks3d-molecular-canvas"
      aria-label={`Fragmentação molecular da malha ${objectName}`}
    />
  );
}
