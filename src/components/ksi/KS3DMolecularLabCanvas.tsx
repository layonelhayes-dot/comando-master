import { useEffect, useRef } from "react";

type Props = {
  phase: number;
  density: number;
  animated: boolean;
};

type Point3 = { x: number; y: number; z: number };

const cubeVertices: Point3[] = [
  {x:-1,y:-1,z:-1},{x:1,y:-1,z:-1},{x:1,y:1,z:-1},{x:-1,y:1,z:-1},
  {x:-1,y:-1,z:1},{x:1,y:-1,z:1},{x:1,y:1,z:1},{x:-1,y:1,z:1},
];
const cubeEdges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];

function project(point: Point3, width: number, height: number, angle: number) {
  const c=Math.cos(angle),s=Math.sin(angle);
  const x=point.x*c-point.z*s, z=point.x*s+point.z*c;
  const tilt=0.34, y=point.y*Math.cos(tilt)-z*Math.sin(tilt), depth=point.y*Math.sin(tilt)+z*Math.cos(tilt);
  const perspective=3.8/(3.8+depth*0.34);
  return {x:width*0.5+x*width*0.205*perspective,y:height*0.48-y*height*0.29*perspective,depth};
}

export function KS3DMolecularLabCanvas({phase,density,animated}:Props) {
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const phaseRef=useRef(phase);
  const densityRef=useRef(density);
  const animatedRef=useRef(animated);
  useEffect(()=>{phaseRef.current=phase;},[phase]);
  useEffect(()=>{densityRef.current=density;},[density]);
  useEffect(()=>{animatedRef.current=animated;},[animated]);

  useEffect(()=>{
    const canvas=canvasRef.current;
    const ctx=canvas?.getContext("2d");
    if(!canvas||!ctx)return;
    let raf=0,last=0,elapsed=0;
    const resize=()=>{
      const rect=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
      canvas.width=Math.max(1,Math.floor(rect.width*dpr));
      canvas.height=Math.max(1,Math.floor(rect.height*dpr));
      ctx.setTransform(dpr,0,0,dpr,0,0);
    };
    const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
    const draw=(now:number)=>{
      const dt=last?Math.min((now-last)/1000,0.05):0;last=now;
      if(animatedRef.current)elapsed+=dt*0.18;
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h){raf=requestAnimationFrame(draw);return;}
      const t=animatedRef.current?(Math.sin(elapsed*Math.PI*2-Math.PI/2)+1)/2:phaseRef.current/100;
      const angle=now*0.00016;
      ctx.clearRect(0,0,w,h);
      const bg=ctx.createRadialGradient(w*.5,h*.48,4,w*.5,h*.48,Math.max(w,h)*.72);
      bg.addColorStop(0,"#18232b");bg.addColorStop(.55,"#0b1116");bg.addColorStop(1,"#070b0e");
      ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
      ctx.strokeStyle="#8db6c018";ctx.lineWidth=1;
      for(let i=-5;i<=5;i++){const x=w*.5+i*34;ctx.beginPath();ctx.moveTo(x,h*.58);ctx.lineTo(w*.5+i*85,h);ctx.stroke();}
      for(let i=0;i<9;i++){const y=h*.59+i*i*4;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
      const center={x:w*.5,y:h*.49};
      const count=Math.round(90+densityRef.current*5.2);
      const projectAt=(p:Point3)=>project(p,w,h,angle);
      const smooth=t*t*(3-2*t);\n      const deformation=Math.sin(smooth*Math.PI);
      const fragments:Point3[]=[];
      for(let i=0;i<count;i++){
        const seed=i*12.9898+78.233;
        const rand=(v:number)=>{const x=Math.sin(seed+v*91.7)*43758.5453;return x-Math.floor(x);};
        const face=i%6, u=rand(1)*2-1,v=rand(2)*2-1;
        const target:Point3=face===0?{x:u,y:v,z:1}:face===1?{x:u,y:v,z:-1}:face===2?{x:1,y:u,z:v}:face===3?{x:-1,y:u,z:v}:face===4?{x:u,y:1,z:v}:{x:u,y:-1,z:v};
        const outward=1.15+rand(3)*1.35;
        const curl=Math.sin(elapsed*4+i*.31)*.12;
        const source={x:target.x*outward+Math.sin(i*2.1)*curl,y:target.y*outward+Math.cos(i*1.7)*curl,z:target.z*outward};
        const p={x:source.x*(1-smooth)+target.x*smooth+Math.sin(elapsed*3+i*.7)*deformation*.18,y:source.y*(1-smooth)+target.y*smooth+Math.cos(elapsed*2.7+i*.4)*deformation*.16,z:source.z*(1-smooth)+target.z*smooth+Math.sin(elapsed*2+i*.9)*deformation*.14};
        fragments.push(p);
      }
      // Filament paths connect the disassembled fragments to their target surface.
      for(let i=0;i<Math.min(count,150);i+=3){
        const p=fragments[i]!,q=cubeVertices[i%8]!;
        const a=projectAt(p),b=projectAt(q);
        const bendX=(a.x+b.x)*.5+Math.sin(i*1.8+elapsed*2)*18;
        const bendY=(a.y+b.y)*.5-Math.cos(i*1.2+elapsed*2)*24;
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(bendX,bendY,b.x,b.y);
        ctx.strokeStyle=`rgba(91,183,225,${0.08+0.28*(1-smooth)})`;ctx.lineWidth=.65;ctx.stroke();
      }
      // The molecular lattice grows from a loose cloud into a solid wireframe.
      const edgeAlpha=.12+smooth*.82;
      ctx.lineWidth=1.1;ctx.strokeStyle=`rgba(145,205,231,${edgeAlpha})`;
      for(const [a,b] of cubeEdges){const p=projectAt(cubeVertices[a]!),q=projectAt(cubeVertices[b]!);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();}
      for(let i=0;i<fragments.length;i++){
        const p=projectAt(fragments[i]!);
        const size=1.1+(i%4)*.35;
        const glow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,size*4);
        glow.addColorStop(0,"rgba(181,229,255,.95)");glow.addColorStop(1,"rgba(51,157,214,0)");
        ctx.fillStyle=glow;ctx.beginPath();ctx.arc(p.x,p.y,size*4,0,Math.PI*2);ctx.fill();
        ctx.fillStyle=i%7===0?"#d5f1ff":"#66b9e5";ctx.fillRect(p.x-size/2,p.y-size/2,size,size);
      }
      const pulse=1+Math.sin(now*.003)*.08;
      const ring=ctx.createRadialGradient(center.x,center.y,24,center.x,center.y,Math.min(w,h)*.34*pulse);
      ring.addColorStop(0,"rgba(44,128,170,.12)");ring.addColorStop(1,"rgba(44,128,170,0)");
      ctx.fillStyle=ring;ctx.fillRect(0,0,w,h);
      ctx.fillStyle="#a9c5d3";ctx.font="9px ui-monospace,monospace";ctx.fillText("MOLECULAR FIELD // KS-3D",16,22);
      ctx.fillStyle="#64899b";ctx.fillText(`FRAGMENTS: ${count}  ·  CONSOLIDATION: ${Math.round(smooth*100)}%`,16,h-16);
      raf=requestAnimationFrame(draw);
    };
    raf=requestAnimationFrame(draw);
    return()=>{cancelAnimationFrame(raf);observer.disconnect();};
  },[]);
  return <canvas ref={canvasRef} className="ks3d-molecular-canvas" aria-label="Simulação molecular tridimensional em andamento"/>;
}
