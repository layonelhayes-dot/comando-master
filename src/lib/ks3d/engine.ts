export type PrimitiveKind = "cube" | "sphere" | "cylinder" | "cone" | "plane";
export type Vec3 = { x: number; y: number; z: number };
export type KS3DMaterial = { metallic: number; roughness: number };
export type KS3DObject = { id: string; name: string; kind: PrimitiveKind; position: Vec3; rotation: Vec3; scale: Vec3; color: [number, number, number]; material: KS3DMaterial };

const vertexShader = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
uniform mat4 uMvp;
uniform mat4 uModel;
out vec3 vNormal;
void main(){ vNormal = normalize(mat3(uModel) * aNormal); gl_Position = uMvp * vec4(aPosition, 1.0); }`;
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
        out.push(...p1,...p2,...top, 0,-1,0,...p1,...p2);
      } else {
        out.push(...p1,...p2,...q2, ...p1,...q2,...q1);
        out.push(0,-1,0,...p1,...p2, ...top,...q2,...q1);
      }
    }
  }
  return new Float32Array(out);
}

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
  private buffers = new Map<PrimitiveKind, {buffer:WebGLBuffer;normalBuffer:WebGLBuffer;count:number}>();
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
  addPrimitive(kind:PrimitiveKind,name?:string):KS3DObject {
    const object:KS3DObject={id:crypto.randomUUID(),name:name||kind[0]!.toUpperCase()+kind.slice(1),kind,position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},color:[0.72,0.53,0.34],material:{metallic:0.15,roughness:0.62}};
    this.objects.push(object);return object;
  }
  listObjects(){return this.objects.map(o=>({...o,position:{...o.position},rotation:{...o.rotation},scale:{...o.scale},color:[...o.color] as [number,number,number],material:{...o.material}}));}
  updateObject(id:string,patch:Partial<Pick<KS3DObject,"name"|"position"|"rotation"|"scale"|"color"|"material">>){const object=this.objects.find(item=>item.id===id);if(!object)return false;Object.assign(object,patch);return true;}
  removeObject(id:string){this.objects=this.objects.filter(o=>o.id!==id);if(this.selectedId===id)this.selectedId=null;}
  setSelectedObject(id:string|null){this.selectedId=id&&this.objects.some(o=>o.id===id)?id:null;}
  getSelectedObject(){const object=this.objects.find(o=>o.id===this.selectedId);return object?{...object,position:{...object.position},rotation:{...object.rotation},scale:{...object.scale},color:[...object.color],material:{...object.material}}:null;}
  pickObject(clientX:number,clientY:number):string|null{
    const rect=this.canvas.getBoundingClientRect();if(!rect.width||!rect.height)return null;
    const eye={x:this.target.x+Math.cos(this.pitch)*Math.sin(this.yaw)*this.distance,y:this.target.y+Math.sin(this.pitch)*this.distance,z:this.target.z+Math.cos(this.pitch)*Math.cos(this.yaw)*this.distance};
    const vp=multiply(perspective(Math.PI/4,rect.width/rect.height,.1,1000),lookAt(eye,this.target));
    let picked:string|null=null,best=Infinity;
    for(const object of this.objects){
      const {x,y,z}=object.position;
      const cx=vp[0]!*x+vp[4]!*y+vp[8]!*z+vp[12]!,cy=vp[1]!*x+vp[5]!*y+vp[9]!*z+vp[13]!,cw=vp[3]!*x+vp[7]!*y+vp[11]!*z+vp[15]!;
      if(cw<=0)continue;
      const sx=rect.left+(cx/cw*.5+.5)*rect.width,sy=rect.top+(-cy/cw*.5+.5)*rect.height;
      const radius=Math.max(14,Math.min(64,Math.max(object.scale.x,object.scale.y,object.scale.z)*rect.height/(this.distance*2)));
      const distance=Math.hypot(clientX-sx,clientY-sy);
      if(distance<=radius&&distance<best){best=distance;picked=object.id;}
    }
    this.setSelectedObject(picked);return picked;
  }
  setLighting(intensity:number){this.lightIntensity=Math.max(0,Math.min(2,intensity));}
  setCamera(deltaYaw:number,deltaPitch:number){this.yaw+=deltaYaw;this.pitch=Math.max(-1.45,Math.min(1.45,this.pitch+deltaPitch));}
  zoom(factor:number){this.distance=Math.max(2,Math.min(40,this.distance*factor));}
  pan(x:number,y:number){this.target={...this.target,x:this.target.x+x,y:this.target.y+y};}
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
      if(!["cube","sphere","cylinder","cone","plane"].includes(String(item.kind)))throw new Error("Tipo de geometria não suportado.");
      if(!vector(item.position)||!vector(item.rotation)||!vector(item.scale))throw new Error("Transformação de objeto inválida.");
      if([item.scale.x,item.scale.y,item.scale.z].some(value=>value<=0||value>10000))throw new Error("Escala de objeto fora do limite permitido.");
      if(!Array.isArray(item.color)||item.color.length!==3||!item.color.every(value=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=1))throw new Error("Cor de objeto inválida.");
      const rawMaterial=item.material&&typeof item.material==="object"?item.material as Record<string,unknown>:{metallic:0.15,roughness:0.62};
      if(typeof rawMaterial.metallic!=="number"||!Number.isFinite(rawMaterial.metallic)||rawMaterial.metallic<0||rawMaterial.metallic>1||typeof rawMaterial.roughness!=="number"||!Number.isFinite(rawMaterial.roughness)||rawMaterial.roughness<0.04||rawMaterial.roughness>1)throw new Error("Material inválido.");
      ids.add(item.id);
      next.push({id:item.id,name:item.name,kind:item.kind as PrimitiveKind,position:{...item.position},rotation:{...item.rotation},scale:{...item.scale},color:[item.color[0],item.color[1],item.color[2]],material:{metallic:rawMaterial.metallic,roughness:rawMaterial.roughness}});
    }
    this.objects=next;
    this.selectedId=null;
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
    for(const o of this.objects){let g=this.buffers.get(o.kind);if(!g){const data=buildPrimitiveGeometry(o.kind),b=gl.createBuffer(),nb=gl.createBuffer();if(!b||!nb)continue;gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,nb);gl.bufferData(gl.ARRAY_BUFFER,buildPrimitiveNormals(data),gl.STATIC_DRAW);g={buffer:b,normalBuffer:nb,count:data.length/3};this.buffers.set(o.kind,g);}
      gl.bindBuffer(gl.ARRAY_BUFFER,g.buffer);gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,g.normalBuffer);gl.enableVertexAttribArray(this.normalLocation);gl.vertexAttribPointer(this.normalLocation,3,gl.FLOAT,false,0,0);const model=modelMatrix(o);gl.uniformMatrix4fv(mvp,false,new Float32Array(multiply(vp,model)));gl.uniformMatrix4fv(this.modelLocation,false,new Float32Array(model));gl.uniform1f(this.lightingLocation,1);gl.uniform1f(this.metallicLocation,o.material.metallic);gl.uniform1f(this.roughnessLocation,o.material.roughness);gl.uniform1f(this.lightIntensityLocation,this.lightIntensity);gl.uniform4fv(color,o.id===this.selectedId?[0.95,0.68,0.32,1]:[...o.color,1]);gl.drawArrays(gl.TRIANGLES,0,g.count);
    }
  };
}
