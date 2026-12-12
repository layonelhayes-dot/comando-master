import { useEffect, useRef, useState } from "react";
import { KS3DEngine, type PrimitiveKind } from "@/lib/ks3d/engine";

type Props={engineRef?:{current:KS3DEngine|null};className?:string};
export function KS3DViewport({engineRef:externalEngineRef,className}:Props){
 const canvasRef=useRef<HTMLCanvasElement>(null),engineRef=useRef<KS3DEngine|null>(null);
 const [error,setError]=useState("");
 useEffect(()=>{const canvas=canvasRef.current;if(!canvas)return;
  try{const engine=new KS3DEngine(canvas);engineRef.current=engine;if(externalEngineRef)externalEngineRef.current=engine;}
  catch(e){const message=e instanceof Error?e.message:"Falha ao iniciar o motor KS-3D.";setError(message);}
  return()=>{engineRef.current?.dispose();engineRef.current=null;if(externalEngineRef)externalEngineRef.current=null;};
 },[]);
 return <div className={className||"ks3d-render-surface"}><canvas ref={canvasRef} aria-label="Viewport 3D da KS-3D"/>{error&&<div className="ks3d-render-error">{error}</div>}</div>;
}
export function createPrimitiveFromPrompt(engine:KS3DEngine,prompt:string){
 const text=prompt.toLowerCase();
 const choices:PrimitiveKind[]=["sphere","cylinder","cone","plane","cube"];
 const kind=choices.find(item=>text.includes(item==="sphere"?"esfera":item==="cylinder"?"cilindro":item==="cone"?"cone":item==="plane"?"plano":"cubo")||text.includes(item))||"cube";
 return engine.addPrimitive(kind);
}
