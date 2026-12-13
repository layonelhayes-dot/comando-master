export type ImportedMesh = { geometry: number[]; triangleCount: number };
const MAX_TRIANGLES=1_000_000,MAX_COORDINATE=1e7;
function validateGeometry(geometry:number[]):ImportedMesh {
  if(geometry.length<9||geometry.length%9!==0||geometry.length/9>MAX_TRIANGLES||!geometry.every(value=>Number.isFinite(value)&&Math.abs(value)<=MAX_COORDINATE))throw new Error("A malha importada é inválida ou excede os limites.");
  return {geometry,triangleCount:geometry.length/9};
}
export function parseOBJ(text:string):ImportedMesh {
  if(text.length>100_000_000)throw new Error("O arquivo OBJ excede 100 MB.");
  const vertices:Array<[number,number,number]>=[];
  const geometry:number[]=[];
  for(const rawLine of text.split(/\r?\n/)){
    const line=rawLine.split("#",1)[0]!.trim();
    if(!line||line.startsWith("#"))continue;
    const parts=line.split(/\s+/);
    if(parts[0]==="v"){
      const values=parts.slice(1,4).map(Number);
      if(values.length!==3||!values.every(value=>Number.isFinite(value)&&Math.abs(value)<=MAX_COORDINATE))throw new Error("O OBJ contém um vértice inválido.");
      vertices.push([values[0]!,values[1]!,values[2]!]);
      if(vertices.length>3_000_000)throw new Error("O OBJ excede o limite de vértices.");
    }else if(parts[0]==="f"){
      const face=parts.slice(1).map(token=>{
        const indexToken=token.split("/")[0]??"";
        if(!/^-?\\d+$/.test(indexToken))throw new Error("O OBJ contém índice de face inválido.");
        const raw=Number.parseInt(indexToken,10);
        const index=raw<0?vertices.length+raw:raw-1;
        if(!Number.isInteger(raw)||raw===0||index<0||index>=vertices.length)throw new Error("O OBJ contém índice de face inválido.");
        return index;
      });
      if(face.length<3)throw new Error("O OBJ contém uma face sem triângulo.");
      for(let i=1;i<face.length-1;i++){
        for(const index of [face[0]!,face[i]!,face[i+1]!])geometry.push(...vertices[index]!);
        if(geometry.length/9>MAX_TRIANGLES)throw new Error("O OBJ excede o limite de triângulos.");
      }
    }
  }
  return validateGeometry(geometry);
}
export function parseSTL(data:ArrayBuffer):ImportedMesh {
  if(data.byteLength>150_000_000)throw new Error("O arquivo STL excede 150 MB.");
  if(data.byteLength>=84){
    const view=new DataView(data),count=view.getUint32(80,true);
    if(count<=MAX_TRIANGLES&&84+count*50===data.byteLength){
      const geometry:number[]=[];
      for(let triangle=0;triangle<count;triangle++){
        const offset=84+triangle*50+12;
        for(let vertex=0;vertex<3;vertex++){
          const start=offset+vertex*12;
          geometry.push(view.getFloat32(start,true),view.getFloat32(start+4,true),view.getFloat32(start+8,true));
        }
      }
      return validateGeometry(geometry);
    }
  }
  const text=new TextDecoder().decode(data);
  const geometry:number[]=[];
  for(const line of text.split(/\r?\n/)){
    const match=line.trim().match(/^vertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/i);
    if(match)geometry.push(Number(match[1]),Number(match[2]),Number(match[3]));
  }
  return validateGeometry(geometry);
}
