import { buildPrimitiveGeometry, type KS3DObject, type Vec3 } from "./engine";

function transformPoint(object: KS3DObject, point: Vec3): Vec3 {
  const cx=Math.cos(object.rotation.x),sx=Math.sin(object.rotation.x);
  const cy=Math.cos(object.rotation.y),sy=Math.sin(object.rotation.y);
  const cz=Math.cos(object.rotation.z),sz=Math.sin(object.rotation.z);
  const x=point.x*object.scale.x,y=point.y*object.scale.y,z=point.z*object.scale.z;
  const x1=x*cz-y*sz,y1=x*sz+y*cz;
  const y2=y1*cx-z*sx,z2=y1*sx+z*cx;
  return {
    x:object.position.x+x1*cy+z2*sy,
    y:object.position.y+y2,
    z:object.position.z-x1*sy+z2*cy,
  };
}
function normal(a:Vec3,b:Vec3,c:Vec3):Vec3 {
  const ab={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},ac={x:c.x-a.x,y:c.y-a.y,z:c.z-a.z};
  const n={x:ab.y*ac.z-ab.z*ac.y,y:ab.z*ac.x-ab.x*ac.z,z:ab.x*ac.y-ab.y*ac.x};
  const length=Math.hypot(n.x,n.y,n.z)||1;
  return {x:n.x/length,y:n.y/length,z:n.z/length};
}
export function exportSceneOBJ(objects:KS3DObject[]):string {
  const lines=["# KSI KS-3D Wavefront OBJ export"];
  let vertexOffset=1;
  for(const object of objects){
    const vertices=buildPrimitiveGeometry(object.kind);
    lines.push(`o ${object.name.replace(/[\\r\\n]/g," ").replace(/\\s+/g,"_")}`);
    for(let i=0;i<vertices.length;i+=3){
      const p=transformPoint(object,{x:vertices[i]!,y:vertices[i+1]!,z:vertices[i+2]!});
      lines.push(`v ${p.x.toFixed(7)} ${p.y.toFixed(7)} ${p.z.toFixed(7)}`);
    }
    for(let i=0;i<vertices.length/3;i+=3){
      lines.push(`f ${vertexOffset+i} ${vertexOffset+i+1} ${vertexOffset+i+2}`);
    }
    vertexOffset+=vertices.length/3;
  }
  return lines.join("\n")+"\n";
}
export function exportSceneSTL(objects:KS3DObject[]):string {
  const lines=["solid ksi_ks3d"];
  for(const object of objects){
    const vertices=buildPrimitiveGeometry(object.kind);
    for(let i=0;i<vertices.length;i+=9){
      const a=transformPoint(object,{x:vertices[i]!,y:vertices[i+1]!,z:vertices[i+2]!});
      const b=transformPoint(object,{x:vertices[i+3]!,y:vertices[i+4]!,z:vertices[i+5]!});
      const c=transformPoint(object,{x:vertices[i+6]!,y:vertices[i+7]!,z:vertices[i+8]!});
      const n=normal(a,b,c);
      lines.push(` facet normal ${n.x.toFixed(7)} ${n.y.toFixed(7)} ${n.z.toFixed(7)}`,"  outer loop",
        `   vertex ${a.x.toFixed(7)} ${a.y.toFixed(7)} ${a.z.toFixed(7)}`,
        `   vertex ${b.x.toFixed(7)} ${b.y.toFixed(7)} ${b.z.toFixed(7)}`,
        `   vertex ${c.x.toFixed(7)} ${c.y.toFixed(7)} ${c.z.toFixed(7)}`,
        "  endloop"," endfacet");
    }
  }
  lines.push("endsolid ksi_ks3d");
  return lines.join("\n")+"\n";
}
