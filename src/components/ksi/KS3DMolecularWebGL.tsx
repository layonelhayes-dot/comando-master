import { useEffect, useRef } from "react";

type Props = { phase: number; density: number; animated: boolean };
type V3 = [number, number, number];
const faces: V3[][] = [
 [[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],[[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]],
 [[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]],[[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]],
 [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]],[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]]
];
const faceNormals: V3[]=[[0,0,1],[0,0,-1],[-1,0,0],[1,0,0],[0,1,0],[0,-1,0]];
const vs = '#version 300 es\nin vec3 aPosition;in vec3 aNormal;in vec3 aColor;uniform float uAngle;uniform float uAspect;out vec3 vNormal;out vec3 vColor;out float vDepth;void main(){float c=cos(uAngle),s=sin(uAngle);vec3 p=vec3(aPosition.x*c-aPosition.z*s,aPosition.y,aPosition.x*s+aPosition.z*c);float t=.28,ct=cos(t),st=sin(t);float y=p.y*ct-p.z*st,z=p.y*st+p.z*ct;float depth=5.6+z;float k=2.8/max(1.0,depth);gl_Position=vec4(p.x*k/uAspect,y*k,z/12.0,1.0);vNormal=normalize(vec3(aNormal.x*c-aNormal.z*s,aNormal.y,aNormal.x*s+aNormal.z*c));vColor=aColor;vDepth=depth;}';
const fs = '#version 300 es\nprecision highp float;in vec3 vNormal;in vec3 vColor;in float vDepth;out vec4 outColor;void main(){vec3 n=normalize(vNormal),l=normalize(vec3(-.45,.8,.5));float d=max(dot(n,l),0.0);float rim=pow(1.0-max(dot(n,vec3(0,0,1)),0.0),2.0);vec3 c=vColor*(.28+.72*d)+vec3(.12,.34,.48)*rim;float fog=clamp((vDepth-3.0)/9.0,0.0,.48);outColor=vec4(mix(c,vec3(.025,.045,.06),fog),1.0);}';
function compile(gl:WebGL2RenderingContext,type:number,source:string){const s=gl.createShader(type);if(!s)throw new Error("Shader molecular indisponível.");gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s)||"Falha no shader.");return s;}
function random(i:number,k:number){const n=Math.sin(i*127.1+k*311.7)*43758.5453;return n-Math.floor(n);}
function appendCube(p:number[],n:number[],c:number[],center:V3,size:number,color:V3){for(let f=0;f<6;f++){const q=faces[f]!,tri=[q[0]!,q[1]!,q[2]!,q[0]!,q[2]!,q[3]!];for(const v of tri){p.push(center[0]+v[0]*size,center[1]+v[1]*size,center[2]+v[2]*size);n.push(...faceNormals[f]!);c.push(...color);}}}
export function KS3DMolecularLabCanvas({phase,density,animated}:Props){
 const canvasRef=useRef<HTMLCanvasElement>(null),state=useRef({phase,density,animated});
 useEffect(()=>{state.current={phase,density,animated};},[phase,density,animated]);
 useEffect(()=>{
  const canvas=canvasRef.current,gl=canvas?.getContext("webgl2",{alpha:false,antialias:true});if(!canvas||!gl)return;
  let program:WebGLProgram|null=null,raf=0,last=0,elapsed=0;
  const buffers=[gl.createBuffer(),gl.createBuffer(),gl.createBuffer(),gl.createBuffer()];if(buffers.some(x=>!x))return;
  try{program=gl.createProgram();if(!program)throw new Error("Falha ao criar renderizador.");gl.attachShader(program,compile(gl,gl.VERTEX_SHADER,vs));gl.attachShader(program,compile(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program)||"Falha ao vincular renderizador.");}catch(e){console.error(e);return;}
  const pos=gl.getAttribLocation(program,"aPosition"),norm=gl.getAttribLocation(program,"aNormal"),col=gl.getAttribLocation(program,"aColor"),angle=gl.getUniformLocation(program,"uAngle"),aspectLoc=gl.getUniformLocation(program,"uAspect");
  gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);
  const resize=()=>{const r=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.max(1,Math.floor(r.width*d));canvas.height=Math.max(1,Math.floor(r.height*d));gl.viewport(0,0,canvas.width,canvas.height);};
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  const upload=(buffer:WebGLBuffer,data:number[],location:number)=>{gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,3,gl.FLOAT,false,0,0);};
  const draw=(now:number)=>{
   const dt=last?Math.min((now-last)/1000,.05):0;last=now;if(state.current.animated)elapsed+=dt*.22;
   const count=Math.round(24+state.current.density*1.5),progress=state.current.animated?(Math.sin(elapsed*Math.PI*2-Math.PI/2)+1)/2:state.current.phase/100,smooth=progress*progress*(3-2*progress);
   const p:number[]=[],n:number[]=[],c:number[]=[],lines:number[]=[];
   for(let i=0;i<count;i++){
    const face=i%6,u=random(i,1)*1.8-.9,v=random(i,2)*1.8-.9;
    const target:V3=face===0?[u,v,1]:face===1?[u,v,-1]:face===2?[1,u,v]:face===3?[-1,u,v]:face===4?[u,1,v]:[u,-1,v];
    const theta=random(i,3)*Math.PI*2,phi=Math.acos(2*random(i,4)-1),r=2+random(i,5)*1.8;
    const source:V3=[Math.sin(phi)*Math.cos(theta)*r,Math.cos(phi)*r,Math.sin(phi)*Math.sin(theta)*r];
    const wave=Math.sin(elapsed*3+i*.37)*.12*(1-smooth);
    const point:V3=[source[0]*(1-smooth)+target[0]*smooth+wave,source[1]*(1-smooth)+target[1]*smooth+Math.cos(elapsed*2+i*.29)*.1*(1-smooth),source[2]*(1-smooth)+target[2]*smooth];
    appendCube(p,n,c,point,.035+random(i,6)*.025,[.42+.2*random(i,7),.57+.18*random(i,8),.66+.2*random(i,9)]);
    const bend:V3=[(source[0]+target[0])*.5+Math.sin(i+elapsed)*.3,(source[1]+target[1])*.5+.45,(source[2]+target[2])*.5+Math.cos(i*.7+elapsed)*.3];
    let previous:V3=source;for(let step=1;step<=6;step++){const t=step/6,one:V3=[(1-t)*(1-t)*source[0]+2*(1-t)*t*bend[0]+t*t*target[0],(1-t)*(1-t)*source[1]+2*(1-t)*t*bend[1]+t*t*target[1],(1-t)*(1-t)*source[2]+2*(1-t)*t*bend[2]+t*t*target[2]];lines.push(...previous,...one);previous=one;}
   }
   const coreP:number[]=[],coreN:number[]=[],coreC:number[]=[],s=.88*smooth;
   if(s>.015){for(let f=0;f<6;f++){const q=faces[f]!,tri=[q[0]!,q[1]!,q[2]!,q[0]!,q[2]!,q[3]!];for(const v of tri){coreP.push(v[0]*s,v[1]*s,v[2]*s);coreN.push(...faceNormals[f]!);coreC.push(.25,.42,.53);}}}
   gl.clearColor(.025,.04,.052,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);gl.uniform1f(angle,now*.00012);gl.uniform1f(aspectLoc,canvas.width/Math.max(1,canvas.height));
   upload(buffers[0]!,p,pos);upload(buffers[1]!,n,norm);upload(buffers[2]!,c,col);gl.drawArrays(gl.TRIANGLES,0,p.length/3);
   if(coreP.length){upload(buffers[0]!,coreP,pos);upload(buffers[1]!,coreN,norm);upload(buffers[2]!,coreC,col);gl.drawArrays(gl.TRIANGLES,0,coreP.length/3);}
   gl.disable(gl.DEPTH_TEST);gl.bindBuffer(gl.ARRAY_BUFFER,buffers[3]);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(lines),gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,0,0);gl.disableVertexAttribArray(norm);gl.disableVertexAttribArray(col);gl.vertexAttrib3f(norm,0,0,1);gl.vertexAttrib3f(col,.24,.66,.84);gl.drawArrays(gl.LINES,0,lines.length/3);gl.enable(gl.DEPTH_TEST);gl.enableVertexAttribArray(norm);gl.enableVertexAttribArray(col);
   raf=requestAnimationFrame(draw);
  };
  raf=requestAnimationFrame(draw);
  return()=>{cancelAnimationFrame(raf);observer.disconnect();for(const b of buffers)if(b)gl.deleteBuffer(b);if(program)gl.deleteProgram(program);};
 },[]);
 return <canvas ref={canvasRef} className="ks3d-molecular-canvas" aria-label="Simulação molecular volumétrica em WebGL 2"/>;
}
