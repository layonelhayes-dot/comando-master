import { getObjectGeometry, type KS3DObject, type Vec3 } from "./engine";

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
  let vertexOffset=1,uvOffset=1;
  for(const object of objects){
    const vertices=getObjectGeometry(object);
    lines.push(`o ${object.name.replace(/[\r\n]/g, " ").replace(/\s+/g, "_")}`);
    for(let i=0;i<vertices.length;i+=3){
      const p=transformPoint(object,{x:vertices[i]!,y:vertices[i+1]!,z:vertices[i+2]!});
      lines.push(`v ${p.x.toFixed(7)} ${p.y.toFixed(7)} ${p.z.toFixed(7)}`);
    }
    if(object.uv){for(let i=0;i<object.uv.length;i+=2)lines.push(`vt ${object.uv[i]!.toFixed(7)} ${object.uv[i+1]!.toFixed(7)}`);}
    for(let i=0;i<vertices.length/3;i+=3){
      lines.push(object.uv?`f ${vertexOffset+i}/${uvOffset+i} ${vertexOffset+i+1}/${uvOffset+i+1} ${vertexOffset+i+2}/${uvOffset+i+2}`:`f ${vertexOffset+i} ${vertexOffset+i+1} ${vertexOffset+i+2}`);
    }
    vertexOffset+=vertices.length/3;uvOffset+=object.uv?object.uv.length/2:0;
  }
  return lines.join("\n")+"\n";
}
export function exportSceneSTL(objects:KS3DObject[]):string {
  const lines=["solid ksi_ks3d"];
  for(const object of objects){
    const vertices=getObjectGeometry(object);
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

function encodeBase64(bytes:Uint8Array):string {
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output="";
  for(let i=0;i<bytes.length;i+=3){
    const a=bytes[i]!,hasB=i+1<bytes.length,hasC=i+2<bytes.length;
    const b=hasB?bytes[i+1]!:0,d=hasC?bytes[i+2]!:0;
    output+=alphabet[a>>2]+alphabet[((a&3)<<4)|(b>>4)]+(hasB?alphabet[((b&15)<<2)|(d>>6)]:"=")+(hasC?alphabet[d&63]:"=");
  }
  return output;
}
export function exportSceneGLTF(objects:KS3DObject[]):string {
  const binary:number[]=[],bufferViews:Record<string,unknown>[]=[],accessors:Record<string,unknown>[]=[],meshes:Record<string,unknown>[]=[],nodes:Record<string,unknown>[]=[],materials:Record<string,unknown>[]=[];
  const align=()=>{while(binary.length%4)binary.push(0);};
  const append=(values:number[],componentBytes:number,write:(view:DataView,offset:number,value:number)=>void)=>{
    align();const byteOffset=binary.length,bytes=values.length*componentBytes;
    const buffer=new ArrayBuffer(bytes),view=new DataView(buffer);
    values.forEach((value,index)=>write(view,index*componentBytes,value));
    for(const byte of new Uint8Array(buffer))binary.push(byte);
    const viewIndex=bufferViews.push({buffer:0,byteOffset,byteLength:bytes})-1;
    return viewIndex;
  };
  for(const object of objects){
    const source=getObjectGeometry(object),positions:number[]=[],normals:number[]=[],indices:number[]=[];
    for(let i=0;i<source.length;i+=9){
      const a=transformPoint(object,{x:source[i]!,y:source[i+1]!,z:source[i+2]!});
      const b=transformPoint(object,{x:source[i+3]!,y:source[i+4]!,z:source[i+5]!});
      const c=transformPoint(object,{x:source[i+6]!,y:source[i+7]!,z:source[i+8]!});
      const n=normal(a,b,c),base=positions.length/3;
      for(const p of [a,b,c])positions.push(p.x,p.y,p.z);
      for(let vertex=0;vertex<3;vertex++)normals.push(n.x,n.y,n.z);
      indices.push(base,base+1,base+2);
    }
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<positions.length;i+=3)for(let axis=0;axis<3;axis++){const value=positions[i+axis]!;min[axis]=Math.min(min[axis]!,value);max[axis]=Math.max(max[axis]!,value);}
    const posView=append(positions,4,(v,o,n)=>v.setFloat32(o,n,true));
    const normView=append(normals,4,(v,o,n)=>v.setFloat32(o,n,true));
    const indexView=append(indices,4,(v,o,n)=>v.setUint32(o,n,true));
    const posAccessor=accessors.push({bufferView:posView,componentType:5126,count:positions.length/3,type:"VEC3",min,max})-1;
    const normAccessor=accessors.push({bufferView:normView,componentType:5126,count:normals.length/3,type:"VEC3"})-1;
    const indexAccessor=accessors.push({bufferView:indexView,componentType:5125,count:indices.length,type:"SCALAR",min:[0],max:[indices.length-1]})-1;
    const uvView=object.uv?append(object.uv,4,(v,o,n)=>v.setFloat32(o,n,true)):null;
    const uvAccessor=uvView!==null?accessors.push({bufferView:uvView,componentType:5126,count:object.uv!.length/2,type:"VEC2"})-1:null;
    const material=materials.push({name:object.name, pbrMetallicRoughness:{baseColorFactor:[...object.color,1],metallicFactor:object.material.metallic,roughnessFactor:object.material.roughness}})-1;
    const mesh=meshes.push({name:object.name,primitives:[{attributes:{POSITION:posAccessor,NORMAL:normAccessor,...(uvAccessor!==null?{TEXCOORD_0:uvAccessor}:{})},indices:indexAccessor,material,mode:4}]})-1;
    nodes.push({name:object.name,mesh});
  }
  const bytes=new Uint8Array(binary);
  const gltf={asset:{version:"2.0",generator:"KSI KS-3D"},scene:0,scenes:[{nodes:nodes.map((_,index)=>index)}],nodes,meshes,materials,buffers:[{byteLength:bytes.length,uri:"data:application/octet-stream;base64,"+encodeBase64(bytes)}],bufferViews,accessors};
  return JSON.stringify(gltf,null,2);
}
