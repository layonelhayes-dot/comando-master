import { useEffect, useRef } from "react";
import { fragmentMeshGeometry } from "@/lib/ks3d/molecular";

type Props = { geometry: number[]; phase: number; density: number; animated: boolean; objectName: string };
const vertexShader = `#version 300 es
in vec3 aPosition;in vec3 aNormal;uniform float uAngle;uniform float uAspect;out vec3 vNormal;out float vDepth;
void main(){float c=cos(uAngle),s=sin(uAngle);vec3 p=vec3(aPosition.x*c-aPosition.z*s,aPosition.y,aPosition.x*s+aPosition.z*c);float tilt=.22,ct=cos(tilt),st=sin(tilt);float y=p.y*ct-p.z*st,z=p.y*st+p.z*ct;float depth=5.0+z;float k=2.5/max(1.0,depth);gl_Position=vec4(p.x*k/uAspect,y*k,z/10.0,1.0);vNormal=normalize(vec3(aNormal.x*c-aNormal.z*s,aNormal.y,aNormal.x*s+aNormal.z*c));vDepth=depth;}`;
const fragmentShader = `#version 300 es
precision highp float;in vec3 vNormal;in float vDepth;out vec4 outColor;
void main(){vec3 n=normalize(vNormal),light=normalize(vec3(-.45,.8,.55));float diffuse=max(dot(n,light),0.0);float rim=pow(1.0-max(dot(n,vec3(0,0,1)),0.0),2.0);vec3 base=vec3(.42,.57,.66)*(.24+.76*diffuse)+vec3(.12,.38,.52)*rim;float fog=clamp((vDepth-3.0)/9.0,0.0,.45);outColor=vec4(mix(base,vec3(.025,.04,.052),fog),1.0);}`;
function compile(gl:WebGL2RenderingContext,type:number,source:string){const shader=gl.createShader(type);if(!shader)throw new Error("Não foi possível criar shader.");gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader)||"Falha no shader.");return shader;}
function normalsFor(positions:Float32Array){const normals=new Float32Array(positions.length);for(let i=0;i<positions.length;i+=9){const ax=positions[i+3]!-positions[i]!,ay=positions[i+4]!-positions[i+1]!,az=positions[i+5]!-positions[i+2]!,bx=positions[i+6]!-positions[i]!,by=positions[i+7]!-positions[i+1]!,bz=positions[i+8]!-positions[i+2]!;let x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;const length=Math.hypot(x,y,z)||1;x/=length;y/=length;z/=length;for(let v=0;v<3;v++){normals[i+v*3]=x;normals[i+v*3+1]=y;normals[i+v*3+2]=z;}}return normals;}
export function KS3DMeshMolecularCanvas({geometry,phase,density,animated,objectName}:Props){
 const canvasRef=useRef<HTMLCanvasElement>(null),state=useRef({geometry,phase,density,animated,objectName});
 useEffect(()=>{state.current={geometry,phase,density,animated,objectName};},[geometry,phase,density,animated,objectName]);
 useEffect(()=>{
  const canvas=canvasRef.current,gl=canvas?.getContext("webgl2",{alpha:false,antialias:true});if(!canvas||!gl)return;
  let program:WebGLProgram|null=null,raf=0,last=0,elapsed=0;
  const positionBuffer=gl.createBuffer(),normalBuffer=gl.createBuffer();if(!positionBuffer||!normalBuffer)return;
  try{program=gl.createProgram();if(!program)throw new Error("Falha ao criar programa molecular.");gl.attachShader(program,compile(gl,gl.VERTEX_SHADER,vertexShader));gl.attachShader(program,compile(gl,gl.FRAGMENT_SHADER,fragmentShader));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program)||"Falha ao vincular programa.");}catch(error){console.error(error);return;}
  const position=gl.getAttribLocation(program,"aPosition"),normal=gl.getAttribLocation(program,"aNormal"),angle=gl.getUniformLocation(program,"uAngle"),aspect=gl.getUniformLocation(program,"uAspect");
  gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
  const resize=()=>{const rect=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,1.5);canvas.width=Math.max(1,Math.floor(rect.width*dpr));canvas.height=Math.max(1,Math.floor(rect.height*dpr));gl.viewport(0,0,canvas.width,canvas.height);};
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  const draw=(now:number)=>{const dt=last?Math.min((now-last)/1000,.05):0;last=now;if(state.current.animated)elapsed+=dt*.18;
   const progress=state.current.animated?(Math.sin(elapsed*Math.PI*2-Math.PI/2)+1)/2:state.current.phase/100;
   const mesh=fragmentMeshGeometry(state.current.geometry,{progress,spread:Math.min(7,1.2+state.current.density*.045)});
   const meshNormals=normalsFor(mesh);
   gl.clearColor(.025,.04,.052,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);gl.uniform1f(angle,now*.00012);gl.uniform1f(aspect,canvas.width/Math.max(1,canvas.height));
   gl.bindBuffer(gl.ARRAY_BUFFER,positionBuffer);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,3,gl.FLOAT,false,0,0);
   gl.bindBuffer(gl.ARRAY_BUFFER,normalBuffer);gl.bufferData(gl.ARRAY_BUFFER,meshNormals,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(normal);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,0,0);
   gl.drawArrays(gl.TRIANGLES,0,mesh.length/3);raf=requestAnimationFrame(draw);
  };
  raf=requestAnimationFrame(draw);
  return()=>{cancelAnimationFrame(raf);observer.disconnect();gl.deleteBuffer(positionBuffer);gl.deleteBuffer(normalBuffer);if(program)gl.deleteProgram(program);};
 },[]);
 return <canvas ref={canvasRef} className="ks3d-molecular-canvas" aria-label={`Fragmentação molecular da malha ${objectName}`}/>;
}
