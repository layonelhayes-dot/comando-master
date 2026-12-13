import type { Vec3 } from "./engine";

export type KS3DTransform = { position: Vec3; rotation: Vec3; scale: Vec3 };
export type KS3DKeyframe = KS3DTransform & { time: number };

const lerp = (a:number,b:number,t:number) => a+(b-a)*t;
const interpolateAngle = (a:number,b:number,t:number) => {
  const fullTurn = Math.PI * 2;
  const delta = ((b - a + Math.PI) % fullTurn + fullTurn) % fullTurn - Math.PI;
  return a + delta * t;
};
const interpolateVec3 = (a:Vec3,b:Vec3,t:number):Vec3 => ({
  x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t),z:lerp(a.z,b.z,t),
});
const interpolateRotation = (a:Vec3,b:Vec3,t:number):Vec3 => ({
  x:interpolateAngle(a.x,b.x,t),y:interpolateAngle(a.y,b.y,t),z:interpolateAngle(a.z,b.z,t),
});

export function sampleTransformKeyframes(frames:KS3DKeyframe[],time:number):KS3DTransform|null {
  if(!Number.isFinite(time)||!frames.length)return null;
  const sorted=[...frames].sort((a,b)=>a.time-b.time);
  if(sorted.some(frame=>!Number.isFinite(frame.time)||frame.time<0))throw new Error("A linha do tempo contém um quadro inválido.");
  if(time<=sorted[0]!.time){
    const {position,rotation,scale}=sorted[0]!;
    return {position:{...position},rotation:{...rotation},scale:{...scale}};
  }
  const last=sorted[sorted.length-1]!;
  if(time>=last.time)return {position:{...last.position},rotation:{...last.rotation},scale:{...last.scale}};
  for(let index=0;index<sorted.length-1;index++){
    const from=sorted[index]!,to=sorted[index+1]!;
    if(time<from.time||time>to.time)continue;
    const span=to.time-from.time;
    const amount=span<=0?0:(time-from.time)/span;
    return {
      position:interpolateVec3(from.position,to.position,amount),
      rotation:interpolateRotation(from.rotation,to.rotation,amount),
      scale:interpolateVec3(from.scale,to.scale,amount),
    };
  }
  return null;
}

export function insertTransformKeyframe(frames:KS3DKeyframe[],frame:KS3DKeyframe):KS3DKeyframe[] {
  if(!Number.isFinite(frame.time)||frame.time<0)throw new Error("Tempo do quadro-chave inválido.");
  const copy=frames.filter(item=>Math.abs(item.time-frame.time)>0.001).map(item=>({
    time:item.time,position:{...item.position},rotation:{...item.rotation},scale:{...item.scale},
  }));
  copy.push({time:frame.time,position:{...frame.position},rotation:{...frame.rotation},scale:{...frame.scale}});
  return copy.sort((a,b)=>a.time-b.time);
}

export function parseAnimationStore(serialized:string|null):Record<string,KS3DKeyframe[]> {
  if(!serialized)return {};
  const parsed:unknown=JSON.parse(serialized);
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return {};
  const result:Record<string,KS3DKeyframe[]>={};
  const isVec3=(value:unknown):value is Vec3=>!!value&&typeof value==="object"&&!Array.isArray(value)
    &&["x","y","z"].every(axis=>typeof (value as Record<string,unknown>)[axis]==="number"&&Number.isFinite((value as Record<string,number>)[axis]));
  for(const [objectId,value] of Object.entries(parsed as Record<string,unknown>)){
    if(!objectId||["__proto__","constructor","prototype"].includes(objectId)||!Array.isArray(value))continue;
    const frames=value.slice(0,10000).filter((frame):frame is KS3DKeyframe=>{
      if(!frame||typeof frame!=="object")return false;
      const item=frame as Record<string,unknown>;
      return typeof item.time==="number"&&Number.isFinite(item.time)&&item.time>=0&&item.time<=3600
        &&isVec3(item.position)&&isVec3(item.rotation)&&isVec3(item.scale)
        &&item.scale.x>0&&item.scale.y>0&&item.scale.z>0;
    }).map(frame=>({time:frame.time,position:{...frame.position},rotation:{...frame.rotation},scale:{...frame.scale}}));
    if(frames.length)result[objectId]=frames.sort((a,b)=>a.time-b.time);
  }
  return result;
}
