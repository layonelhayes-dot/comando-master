export type Mesh=Readonly<{vertices:readonly (readonly [number,number,number])[];faces:readonly (readonly [number,number,number])[]}>;
const MAX_VERTICES=100_000,MAX_FACES=200_000;
export function createBoxMesh(width:number,height:number,depth:number):Mesh {
  for(const [name,value] of Object.entries({width,height,depth})) if(!Number.isFinite(value)||value<=0||value>10_000) throw new Error(`${name} must be finite and between 0 and 10000.`);
  const x=width/2,y=height/2,z=depth/2;
  return {vertices:[[-x,-y,-z],[x,-y,-z],[x,y,-z],[-x,y,-z],[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z]],faces:[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[3,7,6],[3,6,2],[0,4,7],[0,7,3],[1,2,6],[1,6,5]]};
}
export function validateMesh(mesh:Mesh):string[] {
  const errors:string[]=[];
  if(mesh.vertices.length<3||mesh.vertices.length>MAX_VERTICES) errors.push("Mesh vertex count is outside supported limits.");
  if(mesh.faces.length<1||mesh.faces.length>MAX_FACES) errors.push("Mesh face count is outside supported limits.");
  for(const vertex of mesh.vertices) if(vertex.length!==3||vertex.some(n=>!Number.isFinite(n))) {errors.push("Vertex coordinates must be finite numbers.");break;}
  for(const face of mesh.faces){if(face.length!==3||face.some(i=>!Number.isInteger(i)||i<0||i>=mesh.vertices.length)){errors.push("Face index is outside the vertex array.");break;}
    const [a,b,c]=face.map(i=>mesh.vertices[i]);if(a&&b&&c){const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;if(nx*nx+ny*ny+nz*nz<1e-20){errors.push("Mesh contains a degenerate triangle.");break;}}
  }
  return [...new Set(errors)];
}
function assertMesh(mesh:Mesh){const errors=validateMesh(mesh);if(errors.length) throw new Error(errors.join(" "));}
export function exportMeshToObj(mesh:Mesh):string {assertMesh(mesh);return [...mesh.vertices.map(v=>`v ${v[0]} ${v[1]} ${v[2]}`),...mesh.faces.map(f=>`f ${f[0]+1} ${f[1]+1} ${f[2]+1}`)].join("\n")+"\n";}
export function exportMeshToAsciiStl(mesh:Mesh):string {
  assertMesh(mesh);const lines=["solid ksi"];
  for(const face of mesh.faces){const a=mesh.vertices[face[0]]!,b=mesh.vertices[face[1]]!,c=mesh.vertices[face[2]]!;const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const length=Math.hypot(nx,ny,nz);nx/=length;ny/=length;nz/=length;lines.push(` facet normal ${nx} ${ny} ${nz}`,"  outer loop",`   vertex ${a.join(" ")}`,`   vertex ${b.join(" ")}`,`   vertex ${c.join(" ")}`,"  endloop"," endfacet");}
  lines.push("endsolid ksi");return lines.join("\n")+"\n";
}