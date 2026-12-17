export type PrimitiveKind = "cube" | "sphere" | "cylinder" | "cone" | "plane" | "mesh";
export type Vec3 = { x: number; y: number; z: number };
export type KS3DMaterial = { metallic: number; roughness: number };
export type KS3DObject = { id: string; name: string; kind: PrimitiveKind; position: Vec3; rotation: Vec3; scale: Vec3; color: [number, number, number]; material: KS3DMaterial; geometry?: number[]; uv?: number[] };

const vertexShader = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
uniform mat4 uMvp;
uniform mat4 uModel;
out vec3 vNormal;
void main(){ vNormal = normalize(transpose(inverse(mat3(uModel))) * aNormal); gl_Position = uMvp * vec4(aPosition, 1.0); }`;
const fragmentShader = `#version 300 es
precision highp float;
in vec3 vNormal;
uniform vec4 uColor;
uniform float uLighting;
uniform float uMetallic;
uniform float uRoughness;
uniform float uLightIntensity;
out vec4 outColor;
void main(){
 vec3 base=uColor.rgb;
 if(uLighting>0.5){
  vec3 n=normalize(vNormal); vec3 lightDir=normalize(vec3(-0.45,0.82,0.36));
  float diffuse=max(dot(n,lightDir),0.0);
  vec3 viewDir=vec3(0.0,0.0,1.0); vec3 halfDir=normalize(lightDir+viewDir);
  float exponent=mix(96.0,4.0,clamp(uRoughness,0.04,1.0));
  float specular=pow(max(dot(n,halfDir),0.0),exponent)*mix(0.08,0.85,uMetallic);
  vec3 ambient=base*0.22;
  vec3 lit=base*(0.22+diffuse*uLightIntensity*(1.0-uMetallic*0.35))+vec3(specular);
  base=mix(ambient,lit,0.92);
 }
 outColor=vec4(base,uColor.a);
}`;

const identity = (): number[] => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function multiply(a: number[], b: number[]) {
  const out = new Array<number>(16).fill(0);
  for (let c=0;c<4;c++) for (let r=0;r<4;r++) for (let k=0;k<4;k++) out[c*4+r] += a[k*4+r]! * b[c*4+k]!;
  return out;
}
function perspective(fov: number, aspect: number, near: number, far: number) {
  const f=1/Math.tan(fov/2), nf=1/(near-far);
  return [f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0];
}
function lookAt(eye: Vec3, target: Vec3) {
  const norm=(v: Vec3): Vec3 => { const l=Math.hypot(v.x,v.y,v.z)||1; return {x:v.x/l,y:v.y/l,z:v.z/l}; };
  const cross=(a: Vec3,b: Vec3): Vec3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
  const sub=(a: Vec3,b: Vec3): Vec3=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
  const z=norm(sub(eye,target)), x=norm(cross({x:0,y:1,z:0},z)), y=cross(z,x);
  return [x.x,y.x,z.x,0, x.y,y.y,z.y,0, x.z,y.z,z.z,0, -(x.x*eye.x+x.y*eye.y+x.z*eye.z),-(y.x*eye.x+y.y*eye.y+y.z*eye.z),-(z.x*eye.x+z.y*eye.y+z.z*eye.z),1];
}
function modelMatrix(o: KS3DObject) {
  const t=identity(), rx=identity(), ry=identity(), rz=identity(), s=identity();
  t[12]=o.position.x;t[13]=o.position.y;t[14]=o.position.z;
  const cx=Math.cos(o.rotation.x),sx=Math.sin(o.rotation.x),cy=Math.cos(o.rotation.y),sy=Math.sin(o.rotation.y),cz=Math.cos(o.rotation.z),sz=Math.sin(o.rotation.z);
  rx[5]=cx;rx[6]=sx;rx[9]=-sx;rx[10]=cx;
  ry[0]=cy;ry[2]=-sy;ry[8]=sy;ry[10]=cy;
  rz[0]=cz;rz[1]=sz;rz[4]=-sz;rz[5]=cz;
  s[0]=o.scale.x;s[5]=o.scale.y;s[10]=o.scale.z;
  return multiply(t,multiply(ry,multiply(rx,multiply(rz,s))));
}
export function buildPrimitiveGeometry(kind: PrimitiveKind): Float32Array {
  if (kind==="cube") return new Float32Array([
    -1,-1,1, 1,-1,1, 1,1,1, -1,-1,1, 1,1,1, -1,1,1,
    1,-1,-1, -1,-1,-1, -1,1,-1, 1,-1,-1, -1,1,-1, 1,1,-1,
    -1,-1,-1, -1,-1,1, -1,1,1, -1,-1,-1, -1,1,1, -1,1,-1,
    1,-1,1, 1,-1,-1, 1,1,-1, 1,-1,1, 1,1,-1, 1,1,1,
    -1,1,1, 1,1,1, 1,1,-1, -1,1,1, 1,1,-1, -1,1,-1,
    -1,-1,-1, 1,-1,-1, 1,-1,1, -1,-1,-1, 1,-1,1, -1,-1,1
  ]);
  if (kind==="plane") return new Float32Array([-1,0,-1,1,0,1,1,0,-1,-1,0,-1,-1,0,1,1,0,1]);
  if (kind==="mesh") throw new Error("Uma malha personalizada precisa fornecer seus próprios vértices.");
  const out:number[]=[];
  const segments=32;
  if (kind==="sphere") {
    for(let lat=0;lat<segments;lat++){const a=Math.PI*(-.5+lat/segments),b=Math.PI*(-.5+(lat+1)/segments);
      for(let lon=0;lon<segments;lon++){const c=lon*2*Math.PI/segments,d=(lon+1)*2*Math.PI/segments;
        const p=(v:number,w:number):number[]=>[Math.cos(v)*Math.cos(w),Math.sin(v),Math.cos(v)*Math.sin(w)];
        const p1=p(a,c),p2=p(b,c),p3=p(b,d),p4=p(a,d);out.push(...p1,...p2,...p3,...p1,...p3,...p4);
      }}
  } else {
    for(let i=0;i<segments;i++){const a=i*2*Math.PI/segments,b=(i+1)*2*Math.PI/segments;
      const p1=[Math.cos(a),-1,Math.sin(a)],p2=[Math.cos(b),-1,Math.sin(b)];
      const top=[0,1,0], q1=kind==="cone"?top:[Math.cos(a),1,Math.sin(a)],q2=kind==="cone"?top:[Math.cos(b),1,Math.sin(b)];
      if(kind==="cone") {
        out.push(...p1,...top,...p2, 0,-1,0,...p1,...p2);
      } else {
        out.push(...p1,...q2,...p2, ...p1,...q1,...q2);
        out.push(0,-1,0,...p1,...p2, ...top,...q2,...q1);
      }
    }
  }
  return new Float32Array(out);
}

export function getObjectGeometry(object: KS3DObject): Float32Array { return object.geometry ? new Float32Array(object.geometry) : buildPrimitiveGeometry(object.kind); }

export function buildPrimitiveNormals(positions: Float32Array): Float32Array {
  if (positions.length % 9 !== 0) throw new Error("A geometria precisa conter triângulos completos.");
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 9) {
    const ax=positions[i+3]!-positions[i]!, ay=positions[i+4]!-positions[i+1]!, az=positions[i+5]!-positions[i+2]!;
    const bx=positions[i+6]!-positions[i]!, by=positions[i+7]!-positions[i+1]!, bz=positions[i+8]!-positions[i+2]!;
    let nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx;
    const length=Math.hypot(nx,ny,nz)||1; nx/=length; ny/=length; nz/=length;
    for(let vertex=0;vertex<3;vertex++){const offset=i+vertex*3;normals[offset]=nx;normals[offset+1]=ny;normals[offset+2]=nz;}
  }
  return normals;
}

export class KS3DEngine {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private objects: KS3DObject[]=[];
  private selectedId: string | null = null;
  private undoStack: KS3DObject[][]=[];
  private redoStack: KS3DObject[][]=[];
  private cloneObjects(objects:KS3DObject[]){return objects.map(o=>({...o,position:{...o.position},rotation:{...o.rotation},scale:{...o.scale},color:[...o.color] as [number,number,number],material:{...o.material},...(o.geometry?{geometry:[...o.geometry]}:{}),...(o.uv?{uv:[...o.uv]}:{})}));}
  private recordHistory(){const stack=this.undoStack??(this.undoStack=[]);stack.push(this.cloneObjects(this.objects??[]));if(stack.length>100)stack.shift();this.redoStack=[];}
  private clearBuffers(){if(!this.buffers)return;for(const item of this.buffers.values()){if(this.gl){this.gl.deleteBuffer(item.buffer);this.gl.deleteBuffer(item.normalBuffer);}}this.buffers.clear();}
  canUndo(){return (this.undoStack?.length??0)>0;}
  canRedo(){return (this.redoStack?.length??0)>0;}
  undo(){if(!this.canUndo())return false;this.redoStack.push(this.cloneObjects(this.objects));this.objects=this.undoStack.pop()!;this.selectedId=null;this.clearBuffers();return true;}
  redo(){if(!this.canRedo())return false;this.undoStack.push(this.cloneObjects(this.objects));this.objects=this.redoStack.pop()!;this.selectedId=null;this.clearBuffers();return true;}
  private buffers = new Map<string, {buffer:WebGLBuffer;normalBuffer:WebGLBuffer;count:number}>();
  private gridBuffer: WebGLBuffer;
  private positionLocation: number;
  private mvpLocation: WebGLUniformLocation | null;
  private colorLocation: WebGLUniformLocation | null;
  private modelLocation: WebGLUniformLocation | null;
  private lightingLocation: WebGLUniformLocation | null;
  private metallicLocation: WebGLUniformLocation | null;
  private roughnessLocation: WebGLUniformLocation | null;
  private lightIntensityLocation: WebGLUniformLocation | null;
  private normalLocation: number;
  private lightIntensity=1;
  private frame=0;
  private yaw=0.7; private pitch=0.45; private distance=8;
  private target:Vec3={x:0,y:0,z:0};
  private resizeObserver:ResizeObserver;
  constructor(private canvas:HTMLCanvasElement) {
    const gl=canvas.getContext("webgl2",{antialias:true,alpha:false});
    if(!gl) throw new Error("WebGL 2 não está disponível neste dispositivo.");
    this.gl=gl;
    const compile=(type:number,source:string)=>{const s=gl.createShader(type);if(!s)throw new Error("Falha ao criar shader.");gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s)||"Falha no shader.");return s;};
    const p=gl.createProgram();if(!p)throw new Error("Falha ao criar programa gráfico.");
    gl.attachShader(p,compile(gl.VERTEX_SHADER,vertexShader));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,fragmentShader));gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p)||"Falha ao iniciar o renderizador.");
    this.program=p;gl.useProgram(p);gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);
    this.positionLocation=gl.getAttribLocation(p,"aPosition");
    this.mvpLocation=gl.getUniformLocation(p,"uMvp");
    this.colorLocation=gl.getUniformLocation(p,"uColor");
    this.modelLocation=gl.getUniformLocation(p,"uModel");
    this.lightingLocation=gl.getUniformLocation(p,"uLighting");
    this.metallicLocation=gl.getUniformLocation(p,"uMetallic");
    this.roughnessLocation=gl.getUniformLocation(p,"uRoughness");
    this.lightIntensityLocation=gl.getUniformLocation(p,"uLightIntensity");
    this.normalLocation=gl.getAttribLocation(p,"aNormal");
    const grid:number[]=[];for(let i=-20;i<=20;i++)grid.push(-20,0,i,20,0,i,i,0,-20,i,0,20);
    const gridBuffer=gl.createBuffer();if(!gridBuffer)throw new Error("Falha ao criar a grade da cena.");
    this.gridBuffer=gridBuffer;gl.bindBuffer(gl.ARRAY_BUFFER,gridBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(grid),gl.STATIC_DRAW);
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(canvas);
    this.resize();this.frame=requestAnimationFrame(this.render);
  }
  addMesh(name:string,geometry:number[]):KS3DObject {
    if(!name.trim()||name.length>160)throw new Error("Nome de malha inválido.");
    if(geometry.length<9||geometry.length%9!==0||geometry.length>3000000||!geometry.every(value=>Number.isFinite(value)&&Math.abs(value)<=1e7))throw new Error("Geometria importada inválida ou acima do limite.");
    const object:KS3DObject={id:crypto.randomUUID(),name,kind:"mesh",position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},color:[0.72,0.53,0.34],material:{metallic:0.15,roughness:0.62},geometry:[...geometry]};
    this.recordHistory();this.objects.push(object);this.selectedId=object.id;return {...object,geometry:[...geometry]};
  }
  addPrimitive(kind:Exclude<PrimitiveKind,"mesh">,name?:string):KS3DObject {
    const object:KS3DObject={id:crypto.randomUUID(),name:name||kind[0]!.toUpperCase()+kind.slice(1),kind,position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},color:[0.72,0.53,0.34],material:{metallic:0.15,roughness:0.62}};
    this.recordHistory();this.objects.push(object);return object;
  }
  listObjects(){return this.objects.map(o=>({...o,position:{...o.position},rotation:{...o.rotation},scale:{...o.scale},color:[...o.color] as [number,number,number],material:{...o.material},...(o.geometry?{geometry:[...o.geometry]}:{}),...(o.uv?{uv:[...o.uv]}:{})}));}
  updateObject(id:string,patch:Partial<Pick<KS3DObject,"name"|"position"|"rotation"|"scale"|"color"|"material">>){
    const object=this.objects.find(item=>item.id===id);if(!object)return false;
    if(patch.name!==undefined&&(!patch.name.trim()||patch.name.length>160))throw new Error("Nome de objeto inválido.");
    for(const key of ["position","rotation","scale"] as const){const value=patch[key];if(value&&![value.x,value.y,value.z].every(Number.isFinite))throw new Error("Transformação de objeto inválida.");}
    if(patch.scale&&[patch.scale.x,patch.scale.y,patch.scale.z].some(value=>value<=0||value>10000))throw new Error("Escala de objeto fora do limite permitido.");
    if(patch.color&&(!Array.isArray(patch.color)||patch.color.length!==3||!patch.color.every(value=>Number.isFinite(value)&&value>=0&&value<=1)))throw new Error("Cor de objeto inválida.");
    if(patch.material&&(!Number.isFinite(patch.material.metallic)||patch.material.metallic<0||patch.material.metallic>1||!Number.isFinite(patch.material.roughness)||patch.material.roughness<0.04||patch.material.roughness>1))throw new Error("Material inválido.");
    this.recordHistory();Object.assign(object,patch);return true;
  }
  updateVertex(id:string,index:number,position:Vec3){
    const object=this.objects.find(item=>item.id===id);if(!object)return false;
    if(!Number.isInteger(index)||index<0)throw new Error("Índice de vértice inválido.");
    if(![position.x,position.y,position.z].every(value=>Number.isFinite(value)&&Math.abs(value)<=1e7))throw new Error("Posição de vértice inválida ou fora do limite.");
    const geometry=object.geometry?[...object.geometry]:Array.from(buildPrimitiveGeometry(object.kind));
    if(index>=geometry.length/3)throw new Error("Índice de vértice fora da malha.");
    this.recordHistory();geometry[index*3]=position.x;geometry[index*3+1]=position.y;geometry[index*3+2]=position.z;object.geometry=geometry;
    const cached=this.buffers?.get(id);if(cached){this.gl.deleteBuffer(cached.buffer);this.gl.deleteBuffer(cached.normalBuffer);this.buffers.delete(id);}
    return true;
  }
  extrudeFace(id:string,faceIndex:number,distance:number){
    const object=this.objects.find(item=>item.id===id);if(!object)return false;
    if(!Number.isInteger(faceIndex)||faceIndex<0)throw new Error("Índice de face inválido.");
    if(!Number.isFinite(distance)||distance===0||Math.abs(distance)>1e4)throw new Error("Distância de extrusão inválida.");
    const geometry=object.geometry?[...object.geometry]:Array.from(buildPrimitiveGeometry(object.kind));
    const offset=faceIndex*9;if(offset+8>=geometry.length)throw new Error("Índice de face fora da malha.");
    const a={x:geometry[offset]!,y:geometry[offset+1]!,z:geometry[offset+2]!};
    const b={x:geometry[offset+3]!,y:geometry[offset+4]!,z:geometry[offset+5]!};
    const c={x:geometry[offset+6]!,y:geometry[offset+7]!,z:geometry[offset+8]!};
    const n=buildPrimitiveNormals(new Float32Array(geometry.slice(offset,offset+9)));
    const move=(p:Vec3):Vec3=>({x:p.x+n[0]!*distance,y:p.y+n[1]!*distance,z:p.z+n[2]!*distance});
    const a2=move(a),b2=move(b),c2=move(c);
    const next=[...geometry.slice(0,offset),...geometry.slice(offset+9)];
    const tri=(p:Vec3,q:Vec3,r:Vec3)=>next.push(p.x,p.y,p.z,q.x,q.y,q.z,r.x,r.y,r.z);
    tri(a2,b2,c2);tri(a,b,b2);tri(a,b2,a2);tri(b,c,c2);tri(b,c2,b2);tri(c,a,a2);tri(c,a2,c2);
    if(next.length>3000000||!next.every(value=>Number.isFinite(value)&&Math.abs(value)<=1e7))throw new Error("A extrusão excede os limites da malha.");
    this.recordHistory();object.geometry=next;
    const cached=this.buffers?.get(id);if(cached){this.gl.deleteBuffer(cached.buffer);this.gl.deleteBuffer(cached.normalBuffer);this.buffers.delete(id);}
    return true;
  }
  generateUVs(id:string,projection:"planar"|"box"|"sphere"|"cylinder"){
    const object=this.objects.find(item=>item.id===id);if(!object)return false;
    const geometry=object.geometry?[...object.geometry]:Array.from(buildPrimitiveGeometry(object.kind));
    const count=geometry.length/3;if(!count||count>450000)throw new Error("Malha fora do limite para geração de UV.");
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<geometry.length;i+=3)for(let axis=0;axis<3;axis++){const value=geometry[i+axis]!;min[axis]=Math.min(min[axis]!,value);max[axis]=Math.max(max[axis]!,value);}
    const span=max.map((value,axis)=>Math.max(value-min[axis]!,1e-8));
    const uv:number[]=[];
    for(let i=0;i<count;i+=3){
      const points=[0,1,2].map(vertex=>({x:geometry[(i+vertex)*3]!,y:geometry[(i+vertex)*3+1]!,z:geometry[(i+vertex)*3+2]!}));
      const ab={x:points[1]!.x-points[0]!.x,y:points[1]!.y-points[0]!.y,z:points[1]!.z-points[0]!.z};
      const ac={x:points[2]!.x-points[0]!.x,y:points[2]!.y-points[0]!.y,z:points[2]!.z-points[0]!.z};
      const normal={x:ab.y*ac.z-ab.z*ac.y,y:ab.z*ac.x-ab.x*ac.z,z:ab.x*ac.y-ab.y*ac.x};
      const dominant=Math.abs(normal.x)>Math.abs(normal.y)?(Math.abs(normal.x)>Math.abs(normal.z)?0:2):(Math.abs(normal.y)>Math.abs(normal.z)?1:2);
      for(const point of points){
        let u=0,v=0;
        if(projection==="sphere"){
          const length=Math.hypot(point.x,point.y,point.z)||1;
          u=Math.atan2(point.z,point.x)/(2*Math.PI)+0.5;v=Math.asin(Math.max(-1,Math.min(1,point.y/length)))/Math.PI+0.5;
        }else if(projection==="cylinder"){
          u=Math.atan2(point.z,point.x)/(2*Math.PI)+0.5;v=(point.y-min[1]!)/span[1]!;
        }else if(projection==="box"){
          if(dominant===0){u=(point.z-min[2]!)/span[2]!;v=(point.y-min[1]!)/span[1]!;}
          else if(dominant===1){u=(point.x-min[0]!)/span[0]!;v=(point.z-min[2]!)/span[2]!;}
          else{u=(point.x-min[0]!)/span[0]!;v=(point.y-min[1]!)/span[1]!;}
        }else{u=(point.x-min[0]!)/span[0]!;v=(point.y-min[1]!)/span[1]!;}
        uv.push(Math.max(0,Math.min(1,u)),Math.max(0,Math.min(1,v)));
      }
    }
    this.recordHistory();object.geometry=geometry;object.uv=uv;return true;
  }
  sculptBrush(id:string,centerIndex:number,radius:number,strength:number,mode:"inflate"|"deflate"|"smooth"){
    const object=this.objects.find(item=>item.id===id);if(!object)return false;
    if(!Number.isInteger(centerIndex)||centerIndex<0)throw new Error("Índice central de escultura inválido.");
    if(!Number.isFinite(radius)||radius<=0||radius>1000)throw new Error("Raio do pincel inválido.");
    if(!Number.isFinite(strength)||strength<=0||strength>1)throw new Error("Intensidade do pincel inválida.");
    const geometry=object.geometry?[...object.geometry]:Array.from(buildPrimitiveGeometry(object.kind));
    const vertexCount=geometry.length/3;
    if(centerIndex>=vertexCount)throw new Error("Vértice central fora da malha.");
    if(vertexCount>150000)throw new Error("Malha muito densa para escultura interativa; reduza a geometria primeiro.");
    const center={x:geometry[centerIndex*3]!,y:geometry[centerIndex*3+1]!,z:geometry[centerIndex*3+2]!};
    const next=[...geometry];
    const neighbors:Array<Set<number>>=Array.from({length:vertexCount},()=>new Set<number>());
    const normals:Array<Vec3>=Array.from({length:vertexCount},()=>({x:0,y:0,z:0}));
    const coincident=new Map<string,number[]>();
    for(let i=0;i<vertexCount;i++){
      const key=[geometry[i*3]!,geometry[i*3+1]!,geometry[i*3+2]!].map(value=>value.toFixed(6)).join(":");
      const group=coincident.get(key)??[];group.push(i);coincident.set(key,group);
    }
    for(let i=0;i<vertexCount;i+=3){
      const ids=[i,i+1,i+2],p=ids.map(index=>({x:geometry[index*3]!,y:geometry[index*3+1]!,z:geometry[index*3+2]!}));
      const ab={x:p[1]!.x-p[0]!.x,y:p[1]!.y-p[0]!.y,z:p[1]!.z-p[0]!.z},ac={x:p[2]!.x-p[0]!.x,y:p[2]!.y-p[0]!.y,z:p[2]!.z-p[0]!.z};
      const n={x:ab.y*ac.z-ab.z*ac.y,y:ab.z*ac.x-ab.x*ac.z,z:ab.x*ac.y-ab.y*ac.x};
      const length=Math.hypot(n.x,n.y,n.z)||1;const unit={x:n.x/length,y:n.y/length,z:n.z/length};
      ids.forEach(index=>{normals[index]=unit;ids.forEach(other=>{if(other!==index)neighbors[index]!.add(other);});});
    }
    for(const group of coincident.values()){
      if(group.length<2)continue;
      const groupSet=new Set(group),shared=new Set<number>();
      const normalSum=group.reduce((sum,index)=>({x:sum.x+normals[index]!.x,y:sum.y+normals[index]!.y,z:sum.z+normals[index]!.z}),{x:0,y:0,z:0});
      const normalLength=Math.hypot(normalSum.x,normalSum.y,normalSum.z)||1;
      const averagedNormal={x:normalSum.x/normalLength,y:normalSum.y/normalLength,z:normalSum.z/normalLength};
      for(const index of group){normals[index]=averagedNormal;for(const neighbor of neighbors[index]!)shared.add(neighbor);}
      for(const index of group)for(const neighbor of shared)if(!groupSet.has(neighbor))neighbors[index]!.add(neighbor);
    }
    let changed=false;
    for(let i=0;i<vertexCount;i++){
      const offset=i*3,x=geometry[offset]!,y=geometry[offset+1]!,z=geometry[offset+2]!;
      const distance=Math.hypot(x-center.x,y-center.y,z-center.z);
      if(distance>radius)continue;
      const falloff=(1-distance/radius)**2;
      if(mode==="smooth"){
        const adjacent=[...neighbors[i]!];
        if(!adjacent.length)continue;
        const average=adjacent.reduce((sum,index)=>({x:sum.x+geometry[index*3]!,y:sum.y+geometry[index*3+1]!,z:sum.z+geometry[index*3+2]!}),{x:0,y:0,z:0});
        const factor=strength*falloff*0.5;
        next[offset]=x+(average.x/adjacent.length-x)*factor;
        next[offset+1]=y+(average.y/adjacent.length-y)*factor;
        next[offset+2]=z+(average.z/adjacent.length-z)*factor;
      }else{
        const direction=mode==="inflate"?1:-1,normal=normals[i]!;
        const amount=direction*strength*falloff;
        next[offset]=x+normal.x*amount;next[offset+1]=y+normal.y*amount;next[offset+2]=z+normal.z*amount;
      }
      changed=true;
    }
    if(!changed)return false;
    if(!next.every(value=>Number.isFinite(value)&&Math.abs(value)<=1e7))throw new Error("A escultura excede os limites da malha.");
    this.recordHistory();object.geometry=next;
    const cached=this.buffers?.get(id);if(cached){this.gl.deleteBuffer(cached.buffer);this.gl.deleteBuffer(cached.normalBuffer);this.buffers.delete(id);}
    return true;
  }
  subdivideMesh(id:string,iterations=1){
    const object=this.objects.find(item=>item.id===id);if(!object)return false;
    if(!Number.isInteger(iterations)||iterations<1||iterations>3)throw new Error("A subdivisão aceita de 1 a 3 níveis por operação.");
    let geometry=object.geometry?[...object.geometry]:Array.from(buildPrimitiveGeometry(object.kind));
    let uv=object.uv?[...object.uv]:undefined;
    for(let level=0;level<iterations;level++){
      const triangleCount=geometry.length/9;
      if(!Number.isInteger(triangleCount)||triangleCount===0||triangleCount*36>3000000)throw new Error("A subdivisão excederia o limite de 3 milhões de coordenadas da malha.");
      const next:number[]=[];const nextUV:number[]=[];
      const midpoint=(a:number[],b:number[])=>a.map((value,index)=>(value+b[index]!)/2);
      for(let i=0;i<geometry.length;i+=9){
        const p0=geometry.slice(i,i+3),p1=geometry.slice(i+3,i+6),p2=geometry.slice(i+6,i+9);
        const ab=midpoint(p0,p1),bc=midpoint(p1,p2),ca=midpoint(p2,p0);
        next.push(...p0,...ab,...ca, ...ab,...p1,...bc, ...ca,...bc,...p2, ...ab,...bc,...ca);
        if(uv){
          const offset=i/3*2;
          const t0=uv.slice(offset,offset+2),t1=uv.slice(offset+2,offset+4),t2=uv.slice(offset+4,offset+6);
          const tab=midpoint(t0,t1),tbc=midpoint(t1,t2),tca=midpoint(t2,t0);
          nextUV.push(...t0,...tab,...tca, ...tab,...t1,...tbc, ...tca,...tbc,...t2, ...tab,...tbc,...tca);
        }
      }
      geometry=next;if(uv)uv=nextUV;
    }
    this.recordHistory();object.geometry=geometry;if(uv)object.uv=uv;
    const cached=this.buffers?.get(id);if(cached){this.gl.deleteBuffer(cached.buffer);this.gl.deleteBuffer(cached.normalBuffer);this.buffers.delete(id);}
    return true;
  }
  duplicateObject(id:string):KS3DObject|null{
    const source=this.objects.find(object=>object.id===id);if(!source)return null;
    const copy:KS3DObject={...source,id:crypto.randomUUID(),name:`${source.name} (cópia)`,position:{...source.position,x:source.position.x+1.5},rotation:{...source.rotation},scale:{...source.scale},color:[...source.color] as [number,number,number],material:{...source.material},...(source.geometry?{geometry:[...source.geometry]}:{}),...(source.uv?{uv:[...source.uv]}:{})};
    this.recordHistory();this.objects.push(copy);this.selectedId=copy.id;return {...copy,position:{...copy.position},rotation:{...copy.rotation},scale:{...copy.scale},color:[...copy.color],material:{...copy.material},...(copy.geometry?{geometry:[...copy.geometry]}:{}),...(copy.uv?{uv:[...copy.uv]}:{})};
  }
  removeObject(id:string){if(!this.objects.some(o=>o.id===id))return;this.recordHistory();this.objects=this.objects.filter(o=>o.id!==id);const cached=this.buffers?.get(id);if(cached){this.gl.deleteBuffer(cached.buffer);this.gl.deleteBuffer(cached.normalBuffer);this.buffers.delete(id);}if(this.selectedId===id)this.selectedId=null;}
  setSelectedObject(id:string|null){this.selectedId=id&&this.objects.some(o=>o.id===id)?id:null;}
  getSelectedObject(){const object=this.objects.find(o=>o.id===this.selectedId);return object?{...object,position:{...object.position},rotation:{...object.rotation},scale:{...object.scale},color:[...object.color],material:{...object.material},...(object.geometry?{geometry:[...object.geometry]}:{}),...(object.uv?{uv:[...object.uv]}:{})}:null;}
  pickObject(clientX:number,clientY:number):string|null{
    const rect=this.canvas.getBoundingClientRect();if(!rect.width||!rect.height)return null;
    const forwardRaw={x:this.target.x-(this.target.x+Math.cos(this.pitch)*Math.sin(this.yaw)*this.distance),y:this.target.y-(this.target.y+Math.sin(this.pitch)*this.distance),z:this.target.z-(this.target.z+Math.cos(this.pitch)*Math.cos(this.yaw)*this.distance)};
    const normalize=(v:Vec3):Vec3=>{const length=Math.hypot(v.x,v.y,v.z)||1;return{x:v.x/length,y:v.y/length,z:v.z/length};};
    const cross=(a:Vec3,b:Vec3):Vec3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
    const forward=normalize(forwardRaw),right=normalize(cross(forward,{x:0,y:1,z:0})),up=normalize(cross(right,forward));
    const ndcX=((clientX-rect.left)/rect.width)*2-1,ndcY=1-((clientY-rect.top)/rect.height)*2;
    const tangent=Math.tan(Math.PI/8),aspect=rect.width/rect.height;
    const direction=normalize({x:forward.x+right.x*ndcX*tangent*aspect+up.x*ndcY*tangent,y:forward.y+right.y*ndcX*tangent*aspect+up.y*ndcY*tangent,z:forward.z+right.z*ndcX*tangent*aspect+up.z*ndcY*tangent});
    const origin={x:this.target.x-forward.x*this.distance,y:this.target.y-forward.y*this.distance,z:this.target.z-forward.z*this.distance};
    const intersect=(a:Vec3,b:Vec3,c:Vec3):number|null=>{
      const e1={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},e2={x:c.x-a.x,y:c.y-a.y,z:c.z-a.z};
      const h=cross(direction,e2),det=e1.x*h.x+e1.y*h.y+e1.z*h.z;
      if(Math.abs(det)<1e-8)return null;
      const inv=1/det,s={x:origin.x-a.x,y:origin.y-a.y,z:origin.z-a.z};
      const u=inv*(s.x*h.x+s.y*h.y+s.z*h.z);if(u<0||u>1)return null;
      const q=cross(s,e1),v=inv*(direction.x*q.x+direction.y*q.y+direction.z*q.z);
      if(v<0||u+v>1)return null;
      const distance=inv*(e2.x*q.x+e2.y*q.y+e2.z*q.z);
      return distance>1e-6?distance:null;
    };
    let picked:string|null=null,best=Infinity;
    for(const object of this.objects){
      const vertices=getObjectGeometry(object),model=modelMatrix(object);
      const transform=(index:number):Vec3=>{const x=vertices[index]!,y=vertices[index+1]!,z=vertices[index+2]!;return{x:model[0]!*x+model[4]!*y+model[8]!*z+model[12]!,y:model[1]!*x+model[5]!*y+model[9]!*z+model[13]!,z:model[2]!*x+model[6]!*y+model[10]!*z+model[14]!};};
      for(let i=0;i<vertices.length;i+=9){const distance=intersect(transform(i),transform(i+3),transform(i+6));if(distance!==null&&distance<best){best=distance;picked=object.id;}}
    }
    this.setSelectedObject(picked);return picked;
  }
  pickVertex(clientX:number,clientY:number,objectId:string):number|null {
    const object=this.objects.find(item=>item.id===objectId);
    if(!object)return null;
    const rect=this.canvas.getBoundingClientRect();
    if(!rect.width||!rect.height)return null;
    const forwardRaw={x:-Math.cos(this.pitch)*Math.sin(this.yaw),y:-Math.sin(this.pitch),z:-Math.cos(this.pitch)*Math.cos(this.yaw)};
    const normalize=(v:Vec3):Vec3=>{const length=Math.hypot(v.x,v.y,v.z)||1;return{x:v.x/length,y:v.y/length,z:v.z/length};};
    const cross=(a:Vec3,b:Vec3):Vec3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
    const forward=normalize(forwardRaw),right=normalize(cross(forward,{x:0,y:1,z:0})),up=normalize(cross(right,forward));
    const ndcX=((clientX-rect.left)/rect.width)*2-1,ndcY=1-((clientY-rect.top)/rect.height)*2;
    const tangent=Math.tan(Math.PI/8),aspect=rect.width/rect.height;
    const direction=normalize({x:forward.x+right.x*ndcX*tangent*aspect+up.x*ndcY*tangent,y:forward.y+right.y*ndcX*tangent*aspect+up.y*ndcY*tangent,z:forward.z+right.z*ndcX*tangent*aspect+up.z*ndcY*tangent});
    const origin={x:this.target.x-forward.x*this.distance,y:this.target.y-forward.y*this.distance,z:this.target.z-forward.z*this.distance};
    const model=modelMatrix(object),vertices=getObjectGeometry(object);
    const threshold=Math.max(0.08,this.distance*0.018);
    let selected:number|null=null,best=threshold;
    for(let i=0;i<vertices.length;i+=3){
      const x=vertices[i]!,y=vertices[i+1]!,z=vertices[i+2]!;
      const point={x:model[0]!*x+model[4]!*y+model[8]!*z+model[12]!,y:model[1]!*x+model[5]!*y+model[9]!*z+model[13]!,z:model[2]!*x+model[6]!*y+model[10]!*z+model[14]!};
      const delta={x:point.x-origin.x,y:point.y-origin.y,z:point.z-origin.z};
      const along=delta.x*direction.x+delta.y*direction.y+delta.z*direction.z;
      if(along<=0)continue;
      const distance=Math.hypot(delta.x-direction.x*along,delta.y-direction.y*along,delta.z-direction.z*along);
      if(distance<best){best=distance;selected=i/3;}
    }
    return selected;
  }
  applyAnimationTransform(id:string,transform:Pick<KS3DObject,"position"|"rotation"|"scale">){
    const object=this.objects.find(item=>item.id===id);if(!object)return false;
    for(const key of ["position","rotation","scale"] as const){
      const value=transform[key];
      if(!value||![value.x,value.y,value.z].every(Number.isFinite))throw new Error("Quadro de animação contém transformação inválida.");
      if(key==="scale"&&[value.x,value.y,value.z].some(axis=>axis<=0||axis>10000))throw new Error("Quadro de animação contém escala inválida.");
    }
    object.position={...transform.position};object.rotation={...transform.rotation};object.scale={...transform.scale};
    return true;
  }
  setLighting(intensity:number){this.lightIntensity=Math.max(0,Math.min(2,intensity));}
  setCamera(deltaYaw:number,deltaPitch:number){this.yaw+=deltaYaw;this.pitch=Math.max(-1.45,Math.min(1.45,this.pitch+deltaPitch));}
  zoom(factor:number){this.distance=Math.max(2,Math.min(40,this.distance*factor));}
  pan(x:number,y:number){this.target={...this.target,x:this.target.x+x,y:this.target.y+y};}
  focusObject(id:string){const object=this.objects.find(item=>item.id===id);if(!object)return false;this.target={...object.position};this.distance=Math.max(2.5,Math.min(40,Math.max(object.scale.x,object.scale.y,object.scale.z)*4+2));return true;}
  resetCamera(){this.yaw=.7;this.pitch=.45;this.distance=8;this.target={x:0,y:0,z:0};}
  exportScene(){return JSON.stringify({format:"ksi-3d-scene",version:1,objects:this.objects},null,2);}
  importScene(serialized:string){
    const parsed:unknown=JSON.parse(serialized);
    if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("Arquivo de cena inválido.");
    const data=parsed as Record<string,unknown>;
    if(data.format!=="ksi-3d-scene"||data.version!==1||!Array.isArray(data.objects))throw new Error("Formato de cena KS-3D não reconhecido.");
    if(data.objects.length>5000)throw new Error("A cena excede o limite de 5.000 objetos.");
    const ids=new Set<string>();
    const next:KS3DObject[]=[];
    for(const raw of data.objects){
      if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("Objeto inválido na cena.");
      const item=raw as Record<string,unknown>;
      const vector=(value:unknown):value is Vec3=>!!value&&typeof value==="object"&&!Array.isArray(value)
        &&["x","y","z"].every(axis=>typeof (value as Record<string,unknown>)[axis]==="number"&&Number.isFinite((value as Record<string,number>)[axis]));
      if(typeof item.id!=="string"||!item.id||item.id.length>128||ids.has(item.id))throw new Error("Identificador de objeto inválido ou duplicado.");
      if(typeof item.name!=="string"||!item.name.trim()||item.name.length>160)throw new Error("Nome de objeto inválido.");
      if(!["cube","sphere","cylinder","cone","plane","mesh"].includes(String(item.kind)))throw new Error("Tipo de geometria não suportado.");
      let geometry:number[]|undefined;
      if(item.geometry!==undefined){if(!Array.isArray(item.geometry)||item.geometry.length<9||item.geometry.length%9!==0||item.geometry.length>3000000||!item.geometry.every(value=>typeof value==="number"&&Number.isFinite(value)&&Math.abs(value)<=1e7))throw new Error("Malha de vértices inválida ou acima do limite.");geometry=[...item.geometry] as number[];}
      if(item.kind==="mesh"&&!geometry)throw new Error("Uma malha personalizada precisa conter vértices.");
      let uv:number[]|undefined;
      if(item.uv!==undefined){if(!Array.isArray(item.uv)||!geometry||item.uv.length!==geometry.length/3*2||!item.uv.every(value=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=1))throw new Error("Coordenadas UV inválidas.");uv=[...item.uv] as number[];}
      if(!vector(item.position)||!vector(item.rotation)||!vector(item.scale))throw new Error("Transformação de objeto inválida.");
      if([item.scale.x,item.scale.y,item.scale.z].some(value=>value<=0||value>10000))throw new Error("Escala de objeto fora do limite permitido.");
      if(!Array.isArray(item.color)||item.color.length!==3||!item.color.every(value=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=1))throw new Error("Cor de objeto inválida.");
      const rawMaterial=item.material&&typeof item.material==="object"?item.material as Record<string,unknown>:{metallic:0.15,roughness:0.62};
      if(typeof rawMaterial.metallic!=="number"||!Number.isFinite(rawMaterial.metallic)||rawMaterial.metallic<0||rawMaterial.metallic>1||typeof rawMaterial.roughness!=="number"||!Number.isFinite(rawMaterial.roughness)||rawMaterial.roughness<0.04||rawMaterial.roughness>1)throw new Error("Material inválido.");
      ids.add(item.id);
      next.push({id:item.id,name:item.name,kind:item.kind as PrimitiveKind,position:{...item.position},rotation:{...item.rotation},scale:{...item.scale},color:[item.color[0],item.color[1],item.color[2]],material:{metallic:rawMaterial.metallic,roughness:rawMaterial.roughness},...(geometry?{geometry}:{}),...(uv?{uv}:{})});
    }
    this.recordHistory();
    this.objects=next;
    this.selectedId=null;
    this.clearBuffers();
    return this.objects.length;
  }
  dispose(){cancelAnimationFrame(this.frame);this.resizeObserver.disconnect();for(const item of this.buffers.values()){this.gl.deleteBuffer(item.buffer);this.gl.deleteBuffer(item.normalBuffer);}this.buffers.clear();this.gl.deleteBuffer(this.gridBuffer);this.gl.deleteProgram(this.program);this.gl.getExtension("WEBGL_lose_context")?.loseContext();}
  private resize=()=>{const r=this.canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);this.canvas.width=Math.max(1,Math.floor(r.width*d));this.canvas.height=Math.max(1,Math.floor(r.height*d));this.gl.viewport(0,0,this.canvas.width,this.canvas.height);};
  private render=()=>{const gl=this.gl;this.frame=requestAnimationFrame(this.render);gl.clearColor(.043,.055,.065,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);const aspect=this.canvas.width/Math.max(1,this.canvas.height);
    const eye={x:this.target.x+Math.cos(this.pitch)*Math.sin(this.yaw)*this.distance,y:this.target.y+Math.sin(this.pitch)*this.distance,z:this.target.z+Math.cos(this.pitch)*Math.cos(this.yaw)*this.distance};
    const vp=multiply(perspective(Math.PI/4,aspect,.1,1000),lookAt(eye,this.target));
    const pos=this.positionLocation,mvp=this.mvpLocation,color=this.colorLocation;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.gridBuffer);gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,0,0);
    gl.uniformMatrix4fv(mvp,false,new Float32Array(vp));gl.uniformMatrix4fv(this.modelLocation,false,new Float32Array(identity()));gl.uniform1f(this.lightingLocation,0);gl.uniform4fv(color,[.22,.25,.27,.8]);
    gl.disable(gl.CULL_FACE);gl.drawArrays(gl.LINES,0,164);gl.enable(gl.CULL_FACE);
    for(const o of this.objects){const bufferKey=o.geometry?o.id:o.kind;let g=this.buffers.get(bufferKey);if(!g){const data=getObjectGeometry(o),b=gl.createBuffer(),nb=gl.createBuffer();if(!b||!nb)continue;gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,nb);gl.bufferData(gl.ARRAY_BUFFER,buildPrimitiveNormals(data),gl.STATIC_DRAW);g={buffer:b,normalBuffer:nb,count:data.length/3};this.buffers.set(bufferKey,g);}
      gl.bindBuffer(gl.ARRAY_BUFFER,g.buffer);gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,g.normalBuffer);gl.enableVertexAttribArray(this.normalLocation);gl.vertexAttribPointer(this.normalLocation,3,gl.FLOAT,false,0,0);const model=modelMatrix(o);gl.uniformMatrix4fv(mvp,false,new Float32Array(multiply(vp,model)));gl.uniformMatrix4fv(this.modelLocation,false,new Float32Array(model));gl.uniform1f(this.lightingLocation,1);gl.uniform1f(this.metallicLocation,o.material.metallic);gl.uniform1f(this.roughnessLocation,o.material.roughness);gl.uniform1f(this.lightIntensityLocation,this.lightIntensity);gl.uniform4fv(color,o.id===this.selectedId?[0.95,0.68,0.32,1]:[...o.color,1]);gl.drawArrays(gl.TRIANGLES,0,g.count);
    }
  };
}
