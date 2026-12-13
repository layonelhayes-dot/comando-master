import { useEffect, useRef, useState } from "react";
import { KS3DEngine, type PrimitiveKind } from "@/lib/ks3d/engine";

type Props={engineRef?:{current:KS3DEngine|null};className?:string;onStatusChange?:(status:"ready"|"error")=>void};
export function KS3DViewport({engineRef:externalEngineRef,className,onStatusChange}:Props){
 const canvasRef=useRef<HTMLCanvasElement>(null),engineRef=useRef<KS3DEngine|null>(null);
 const [error,setError]=useState("");
 useEffect(()=>{const canvas=canvasRef.current;if(!canvas)return;
  try{const engine=new KS3DEngine(canvas);engineRef.current=engine;if(externalEngineRef)externalEngineRef.current=engine;onStatusChange?.("ready");}
  catch(e){const message=e instanceof Error?e.message:"Falha ao iniciar o motor KS-3D.";setError(message);onStatusChange?.("error");}
  return()=>{engineRef.current?.dispose();engineRef.current=null;if(externalEngineRef)externalEngineRef.current=null;};
 },[externalEngineRef,onStatusChange]);
 return <div className={className||"ks3d-render-surface"}><canvas ref={canvasRef} aria-label="Viewport 3D da KS-3D"/>{error&&<div className="ks3d-render-error">{error}</div>}</div>;
}
export function createPrimitiveFromPrompt(engine:KS3DEngine,prompt:string){
 const text=prompt.toLowerCase();
 const choices:Array<{kind:PrimitiveKind;terms:string[]}>= [
  {kind:"sphere",terms:["esfera","sphere"]},
  {kind:"cylinder",terms:["cilindro","cylinder"]},
  {kind:"cone",terms:["cone"]},
  {kind:"plane",terms:["plano","plane"]},
  {kind:"cube",terms:["cubo","cube"]},
 ];
 const selected=choices.find(choice=>choice.terms.some(term=>text.includes(term)));
 return selected ? engine.addPrimitive(selected.kind) : null;
}
